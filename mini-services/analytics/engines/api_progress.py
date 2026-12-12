"""
LearnX — Module C API (Student Longitudinal Progress + Leaving Transcript Conversion) — FastAPI router.
Analysis runs, flag reviews (confirm/dismiss), report builder (Parent/Teacher/Principal versions),
approval gates, shares (email / portal / secure visitor link), history, exit workflow and
conversion to an official leaving transcript via Module B's template engine (factual records only).
"""
import json
import os
import secrets
from datetime import date, datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Request, HTTPException
from fastapi.responses import HTMLResponse, Response

from engines.progress_engine import analyse, narrative, render_progress_report_html, render_progress_pdf
from engines.py_permissions import (is_academic_admin, can_manage_transcripts, student_scope_where, audit)
from engines.api_transcripts import db, user_of, settings_get, student_full, send_mail, render_issue, next_serial, current_ay, PDF_DIR

router = APIRouter()


# ---------------------------------- scoped student search ----------------------------------
@router.get("/api/progress/students")
def progress_students(request: Request, q: str = "", limit: int = 20):
    conn = db()
    user = user_of(request)
    where, params = student_scope_where(conn, user)
    like = f"%{q}%"
    rows = conn.execute(f"""
        SELECT st.id, st.full_name, st.admission_no, st.civil_id, st.status, s.name AS section, g.name AS grade, g.level
        FROM students st LEFT JOIN sections s ON s.id=st.section_id LEFT JOIN grades g ON g.id=s.grade_id
        WHERE ({where}) AND (st.full_name LIKE ? OR st.admission_no LIKE ? OR st.civil_id LIKE ?)
        ORDER BY g.level, s.name, st.full_name LIMIT ?""", params + [like, like, like, min(50, limit)]).fetchall()
    conn.close()
    return {"rows": [dict(r) for r in rows]}


@router.get("/api/progress/students/{sid}/years")
def progress_years(request: Request, sid: int):
    """Available grade-years for the student + data completeness, for the range picker."""
    conn = db()
    user = user_of(request)
    where, params = student_scope_where(conn, user)
    ok = conn.execute(f"SELECT 1 FROM students st WHERE st.id=? AND ({where})", [sid] + params).fetchone()
    if not ok:
        conn.close()
        raise HTTPException(403, "No access to this student")
    st = student_full(conn, sid)
    if not st:
        conn.close()
        raise HTTPException(404, "Student not found")
    cur = current_ay(conn)
    if st["scholastic_year"] and st["scholastic_year"] != cur["name"]:
        anchored = conn.execute("SELECT * FROM academic_years WHERE name=?", (st["scholastic_year"],)).fetchone()
        if anchored:
            cur = anchored
    cur_idx = conn.execute("SELECT COUNT(*) AS n FROM academic_years WHERE start_date <= ?", (cur["start_date"],)).fetchone()["n"] - 1
    level = st["level"] or 10
    years = []
    for back in range(0, level):
        lv = level - back
        ay = conn.execute("SELECT * FROM academic_years ORDER BY start_date LIMIT 1 OFFSET ?", (cur_idx - back,)).fetchone()
        if not ay:
            break
        n = conn.execute("""SELECT COUNT(*) AS n FROM marks m JOIN exams e ON e.id=m.exam_id
            WHERE m.student_id=? AND e.academic_year_id=?""", (sid, ay["id"])).fetchone()["n"]
        pub = conn.execute("""SELECT COUNT(*) AS n FROM report_card_publish rcp
            WHERE rcp.student_id=? AND rcp.academic_year_id=? AND rcp.status IN ('PUBLISHED','FINALIZED')""", (sid, ay["id"])).fetchone()["n"]
        years.append({"level": lv, "year": ay["name"], "academic_year_id": ay["id"],
                      "marks": n, "published": pub, "has_data": n > 0})
    years.reverse()
    conn.close()
    return {"student": dict(st), "years": years}


# ---------------------------------- analysis ----------------------------------
@router.post("/api/progress/analyze")
async def progress_analyze(request: Request):
    body = await request.json()
    sid = body.get("student_id")
    frm, to = int(body.get("from_level", 5)), int(body.get("to_level", 10))
    conn = db()
    user = user_of(request)
    where, params = student_scope_where(conn, user)
    ok = conn.execute(f"SELECT 1 FROM students st WHERE st.id=? AND ({where})", [sid] + params).fetchone()
    if not ok:
        conn.close()
        raise HTTPException(403, "No access to this student")
    result = analyse(conn, sid, frm, to)
    if "error" in result:
        conn.close()
        raise HTTPException(400, result["error"])
    # persist run + results
    conn.execute("""INSERT INTO progress_analysis_runs(school_id,student_id,from_grade,to_grade,params_version,config_json,computed_by)
        VALUES(1,?,?,?,1,?,?)""",
        (sid, frm, to, json.dumps(result.get("thresholds", {})), user["id"]))
    run_id = conn.execute("SELECT MAX(id) AS id FROM progress_analysis_runs").fetchone()["id"]
    result_ids = {}
    for s in result["subject_results"]:
        conn.execute("""INSERT INTO subject_trend_results(run_id,subject_family,subject_label,slope,start_pct,latest_pct,change,
            volatility,cohort_delta,classification,transition_year,evidence) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
            (run_id, s["family"], s.get("subject_name", s["family"]), s["slope"], s["start_pct"], s["latest_pct"],
             s["change"], s["volatility"], s["cohort_delta"], s["classification"], s["transition_year"],
             json.dumps(s["evidence"])))
        result_ids[s["family"]] = conn.execute("SELECT MAX(id) AS id FROM subject_trend_results").fetchone()["id"]
    result["run_id"] = run_id
    result["result_ids"] = result_ids
    # existing flag reviews for this run's student (so dismissed flags stay dismissed across re-runs)
    reviews = conn.execute("""SELECT fr.*, str.subject_family FROM flag_reviews fr
        LEFT JOIN subject_trend_results str ON str.id=fr.result_id
        WHERE fr.run_id IN (SELECT id FROM progress_analysis_runs WHERE student_id=?) ORDER BY fr.id DESC""", (sid,)).fetchall()
    result["reviews"] = [dict(r) for r in reviews]
    # behaviour notes (policy: counselling notes only for permitted viewers)
    show_sensitive = user and (is_academic_admin(user) or user.get("role") in ("TEACHER",))
    notes = conn.execute("""SELECT bn.*, t.full_name AS noted_by_name FROM behaviour_notes bn
        LEFT JOIN teachers t ON t.id=bn.noted_by WHERE bn.student_id=? ORDER BY bn.noted_at DESC""", (sid,)).fetchall()
    result["behaviour_notes"] = [dict(n) for n in notes if show_sensitive or n["visible_to_parent"]]
    coc = conn.execute("""SELECT * FROM cocurricular_records WHERE student_id=? ORDER BY conducted_at DESC, id DESC LIMIT 20""", (sid,)).fetchall()
    result["cocurricular"] = [dict(c) for c in coc]
    conn.commit()
    conn.close()
    return result


@router.post("/api/progress/flags/review")
async def flag_review(request: Request):
    body = await request.json()
    user = user_of(request)
    if not (is_academic_admin(user) or user.get("role") in ("TEACHER",)):
        raise HTTPException(403, "Only the class teacher, Principal or Admin can review flags")
    conn = db()
    conn.execute("""INSERT INTO flag_reviews(run_id,result_id,flag_type,reviewed_by,action,reason)
        VALUES(?,?,?,?,?,?)""",
        (body.get("run_id"), body.get("result_id"), body.get("flag_type", "SUBJECT"), user["id"],
         body.get("action"), body.get("reason", "")))
    audit(conn, user, body.get("action", "REVIEW"), "progress",
          f"{'Confirmed' if body.get('action') == 'CONFIRM' else 'Dismissed'} flag (result #{body.get('result_id')}): {body.get('reason', '')}")
    conn.commit()
    conn.close()
    return {"ok": True}


# ---------------------------------- reports ----------------------------------
@router.post("/api/progress/reports")
async def build_report(request: Request):
    body = await request.json()
    user = user_of(request)
    if not (is_academic_admin(user) or user.get("role") in ("TEACHER", "REGISTRAR", "HOD")):
        raise HTTPException(403, "Only teachers, HODs, Registrar, Principal or Admin can build reports")
    run_id = body.get("run_id")
    version_type = body.get("version_type", "TEACHER")
    if version_type == "PRINCIPAL" and not is_academic_admin(user):
        raise HTTPException(403, "The Principal-Confidential version is restricted")
    conn = db()
    run = conn.execute("SELECT * FROM progress_analysis_runs WHERE id=?", (run_id,)).fetchone()
    if not run:
        conn.close()
        raise HTTPException(404, "Analysis run not found")
    sid = run["student_id"]
    result = analyse(conn, sid, run["from_grade"], run["to_grade"])
    st = student_full(conn, sid)
    prefix = settings_get(conn, "progress_serial_prefix", "SOHS/PR")
    ay = current_ay(conn)
    n = conn.execute("SELECT COUNT(*) AS n FROM progress_reports").fetchone()["n"] + 1
    serial = f"{prefix}/{ay['name']}/{n:05d}"
    narrative_text = body.get("narrative") or narrative(result)
    conn.execute("""INSERT INTO progress_reports(school_id,run_id,student_id,version_type,language,sections_json,
        narrative_text,narrative_status,status,serial_no,created_by) VALUES(1,?,?,?,?,?,?,?,?,?,?)""",
        (run_id, sid, version_type, body.get("language", "en"), json.dumps(body.get("sections", [])),
         narrative_text, "DRAFT", "Draft", serial, user["id"]))
    rid = conn.execute("SELECT MAX(id) AS id FROM progress_reports").fetchone()["id"]
    audit(conn, user, "CREATE", "progress", f"Built {version_type} progress report {serial} for student #{sid}")
    conn.commit()
    conn.close()
    return {"id": rid, "serial_no": serial, "status": "Draft"}


def report_payload(conn, report):
    run = conn.execute("SELECT * FROM progress_analysis_runs WHERE id=?", (report["run_id"],)).fetchone()
    result = analyse(conn, report["student_id"], run["from_grade"], run["to_grade"])
    st = student_full(conn, report["student_id"])
    return result, (dict(st) if st else {})


@router.get("/api/progress/reports/{rid}")
def get_report(request: Request, rid: int):
    conn = db()
    user = user_of(request)
    report = conn.execute("SELECT * FROM progress_reports WHERE id=?", (rid,)).fetchone()
    if not report:
        conn.close()
        raise HTTPException(404, "Report not found")
    where, params = student_scope_where(conn, user)
    ok = conn.execute(f"SELECT 1 FROM students st WHERE st.id=? AND ({where})", [report["student_id"]] + params).fetchone()
    parent_ok = user and user.get("role") == "PARENT" and report["version_type"] == "PARENT" and report["status"] == "Published"
    if not ok and not parent_ok and not is_academic_admin(user):
        conn.close()
        raise HTTPException(403, "No access to this report")
    result, st = report_payload(conn, report)
    shares = conn.execute("SELECT * FROM report_shares WHERE entity_type='PROGRESS_REPORT' AND entity_id=? ORDER BY id DESC", (rid,)).fetchall()
    reviews = conn.execute("""SELECT fr.*, u.name AS reviewer FROM flag_reviews fr
        LEFT JOIN subject_trend_results str ON str.id=fr.result_id
        LEFT JOIN users u ON u.id=fr.reviewed_by WHERE fr.run_id=?""", (report["run_id"],)).fetchall()
    conn.close()
    return {"report": dict(report), "analysis": result, "student": st,
            "shares": [dict(s) for s in shares], "reviews": [dict(r) for r in reviews]}


@router.get("/api/progress/reports/{rid}/preview.html")
def report_preview(request: Request, rid: int):
    conn = db()
    report = conn.execute("SELECT * FROM progress_reports WHERE id=?", (rid,)).fetchone()
    if not report:
        conn.close()
        raise HTTPException(404, "Report not found")
    result, st = report_payload(conn, report)
    html = render_progress_report_html(result, st, {}, {
        "version_type": report["version_type"], "language": report["language"],
        "serial_no": report["serial_no"], "report_date": (report["created_at"] or "")[:10],
        "narrative": report["narrative_text"]}, for_web=True)
    conn.close()
    return HTMLResponse(html)


@router.get("/api/progress/reports/{rid}/pdf")
def report_pdf(request: Request, rid: int):
    conn = db()
    report = conn.execute("SELECT * FROM progress_reports WHERE id=?", (rid,)).fetchone()
    if not report:
        conn.close()
        raise HTTPException(404, "Report not found")
    result, st = report_payload(conn, report)
    html = render_progress_report_html(result, st, {}, {
        "version_type": report["version_type"], "language": report["language"],
        "serial_no": report["serial_no"], "report_date": (report["created_at"] or "")[:10],
        "narrative": report["narrative_text"]})
    pdf = render_progress_pdf(html)
    conn.close()
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="progress-report-{rid}.pdf"'})


@router.post("/api/progress/reports/{rid}/review")
async def report_review(request: Request, rid: int):
    """Teacher edits narrative, adds observations, confirms/dismisses flags and approves the report."""
    body = await request.json()
    user = user_of(request)
    if not (is_academic_admin(user) or user.get("role") in ("TEACHER",)):
        raise HTTPException(403, "Only the class teacher, Principal or Admin can review")
    conn = db()
    report = conn.execute("SELECT * FROM progress_reports WHERE id=?", (rid,)).fetchone()
    if not report:
        conn.close()
        raise HTTPException(404, "Report not found")
    conn.execute("""UPDATE progress_reports SET narrative_text=?, narrative_status='TEACHER_APPROVED',
        sections_json=?, status='Pending Approval' WHERE id=?""",
        (body.get("narrative", report["narrative_text"]),
         json.dumps(body.get("sections", json.loads(report["sections_json"] or "[]"))), rid))
    audit(conn, user, "REVIEW", "progress", f"Teacher review completed for report {report['serial_no']}")
    conn.commit()
    conn.close()
    return {"ok": True, "status": "Pending Approval"}


@router.post("/api/progress/reports/{rid}/publish")
async def report_publish(request: Request, rid: int):
    body = await request.json()
    user = user_of(request)
    conn = db()
    report = conn.execute("SELECT * FROM progress_reports WHERE id=?", (rid,)).fetchone()
    if not report:
        conn.close()
        raise HTTPException(404, "Report not found")
    if report["version_type"] == "PARENT" and report["narrative_status"] != "TEACHER_APPROVED":
        conn.close()
        raise HTTPException(400, "Parent version is blocked until the teacher review is complete")
    if report["version_type"] == "PRINCIPAL" and not is_academic_admin(user):
        conn.close()
        raise HTTPException(403, "The Principal-Confidential version requires the Principal to publish")
    if not (is_academic_admin(user) or user.get("role") in ("TEACHER", "REGISTRAR")):
        conn.close()
        raise HTTPException(403, "Not allowed to publish")
    conn.execute("UPDATE progress_reports SET status='Published', published_at=datetime('now','localtime'), approved_by=?, approved_at=datetime('now','localtime') WHERE id=?",
                 (user["id"], rid))
    audit(conn, user, "PUBLISH", "progress", f"Published progress report {report['serial_no']} ({report['version_type']})")
    conn.commit()
    conn.close()
    return {"ok": True, "status": "Published"}


@router.post("/api/progress/reports/{rid}/share")
async def report_share(request: Request, rid: int):
    body = await request.json()
    user = user_of(request)
    conn = db()
    report = conn.execute("SELECT * FROM progress_reports WHERE id=?", (rid,)).fetchone()
    if not report:
        conn.close()
        raise HTTPException(404, "Report not found")
    if report["status"] != "Published":
        conn.close()
        raise HTTPException(400, "Only published reports can be shared (approval gate)")
    student = student_full(conn, report["student_id"])
    channel = body.get("channel", "EMAIL")
    recipients = body.get("recipients", [])
    if body.get("to_class_teacher") and student["class_teacher_id"]:
        t = conn.execute("SELECT * FROM teachers WHERE id=?", (student["class_teacher_id"],)).fetchone()
        if t:
            recipients.append({"role": "Class Teacher", "email": t["email"], "name": t["full_name"]})
    if body.get("to_principal"):
        p = conn.execute("SELECT * FROM users WHERE role='PRINCIPAL' LIMIT 1").fetchone()
        if p:
            recipients.append({"role": "Principal", "email": p["email"], "name": p["name"]})
    if body.get("to_parent") and student["guardian_email"]:
        recipients.append({"role": "Parent", "email": student["guardian_email"], "name": student["guardian_name"]})
    if body.get("to_email"):
        recipients.append({"role": "External", "email": body["to_email"], "name": body.get("to_name", "")})

    results = []
    if channel == "EMAIL":
        if not recipients:
            conn.close()
            raise HTTPException(400, "No recipients selected")
        result, st = report_payload(conn, report)
        pdf = render_progress_pdf(render_progress_report_html(result, st, {}, {
            "version_type": report["version_type"], "language": report["language"],
            "serial_no": report["serial_no"], "report_date": (report["created_at"] or "")[:10],
            "narrative": report["narrative_text"]}))
        subject_line = body.get("subject") or f"Academic Journey Report {report['serial_no']} — {student['full_name']}"
        for rcpt in recipients:
            html_body = f"""<div style="font-family:sans-serif;max-width:560px">
              <p>Dear {rcpt.get('name') or rcpt['email']},</p>
              <p>Please find attached the {report['version_type'].lower()} version of the Student Academic Journey Report
              for <b>{student['full_name']}</b> ({report['serial_no']}).</p>
              <p>{body.get('message', '')}</p>
              <p style="color:#777">Confidential — indicators support conversation and are not a final judgement of the student.</p>
              <p>— Silver Oak High School</p></div>"""
            status, msg = send_mail(conn, rcpt["email"], rcpt.get("name", ""), subject_line, html_body,
                                    f"progress-{report['serial_no'].replace('/', '-')}.pdf", pdf)
            conn.execute("""INSERT INTO report_shares(school_id,entity_type,entity_id,channel,recipient_role,recipient,subject_line,body,status,sent_by)
                VALUES(1,'PROGRESS_REPORT',?,?,?,?,?,?,?,?)""",
                (rid, "EMAIL", rcpt.get("role", ""), rcpt["email"], subject_line, body.get("message", ""), status, user["id"]))
            results.append({"to": rcpt["email"], "status": status, "message": msg})
    elif channel == "PORTAL":
        conn.execute("""INSERT INTO report_shares(school_id,entity_type,entity_id,channel,recipient_role,recipient,status,sent_by)
            VALUES(1,'PROGRESS_REPORT',?, 'PORTAL','Parent','Parent portal', 'SENT', ?)""", (rid, user["id"]))
        results.append({"to": "Parent portal", "status": "SENT", "message": "Published to the parent portal"})
    audit(conn, user, "SHARE", "progress", f"Shared progress report {report['serial_no']} via {channel}")
    conn.commit()
    conn.close()
    return {"ok": True, "results": results}


@router.get("/api/progress/history/{sid}")
def progress_history(request: Request, sid: int):
    conn = db()
    user = user_of(request)
    where, params = student_scope_where(conn, user)
    ok = conn.execute(f"SELECT 1 FROM students st WHERE st.id=? AND ({where})", [sid] + params).fetchone()
    if not ok:
        conn.close()
        raise HTTPException(403, "No access")
    reports = conn.execute("""SELECT pr.*, u.name AS created_by_name FROM progress_reports pr
        LEFT JOIN users u ON u.id=pr.created_by WHERE pr.student_id=? ORDER BY pr.id DESC""", (sid,)).fetchall()
    shares = conn.execute("""SELECT rs.* FROM report_shares rs WHERE rs.entity_type='PROGRESS_REPORT'
        AND rs.entity_id IN (SELECT id FROM progress_reports WHERE student_id=?) ORDER BY rs.id DESC""", (sid,)).fetchall()
    runs = conn.execute("""SELECT par.*, u.name AS computed_by_name FROM progress_analysis_runs par
        LEFT JOIN users u ON u.id=par.computed_by WHERE par.student_id=? ORDER BY par.id DESC LIMIT 10""", (sid,)).fetchall()
    links = conn.execute("SELECT * FROM visitor_links WHERE student_id=? ORDER BY id DESC", (sid,)).fetchall()
    conn.close()
    return {"reports": [dict(r) for r in reports], "shares": [dict(s) for s in shares],
            "runs": [dict(r) for r in runs], "visitor_links": [dict(l) for l in links]}


# ---------------------------------- visitor links ----------------------------------
@router.post("/api/progress/visitor-links")
async def create_visitor_link(request: Request):
    body = await request.json()
    user = user_of(request)
    if not (is_academic_admin(user) or user.get("role") in ("TEACHER", "REGISTRAR")):
        raise HTTPException(403, "Only Admin, Registrar or the class teacher can create visitor links")
    reason = body.get("reason")
    if not reason:
        raise HTTPException(400, "A recorded reason is required for visitor access")
    days = int(body.get("expiry_days", 7) or 7)
    otp_required = 1 if body.get("require_otp") else 0
    token = secrets.token_urlsafe(16)
    otp = f"{secrets.randbelow(900000) + 100000}" if otp_required else None
    conn = db()
    conn.execute("""INSERT INTO visitor_links(school_id,token,student_id,entity_type,entity_id,reason,expires_at,otp_required,otp_code,created_by)
        VALUES(1,?,?,?,?,?,datetime('now', '+' || ? || ' days'),?,?,?)""",
        (token, body.get("student_id"), body.get("entity_type", "PROGRESS_REPORT"), body.get("entity_id"),
         reason, days, otp_required, otp, user["id"]))
    audit(conn, user, "CREATE", "progress", f"Visitor link created for student #{body.get('student_id')} (expiry {days}d, reason: {reason})")
    conn.commit()
    conn.close()
    return {"token": token, "expires_at": (datetime.now() + timedelta(days=days)).isoformat(),
            "otp": otp, "url": f"/?v={token}"}


@router.get("/api/visitor/{token}")
def visitor_resolve(token: str, otp: str = ""):
    """PUBLIC: resolve a visitor link (view-only, watermarked, audit-logged, expiry-checked)."""
    conn = db()
    link = conn.execute("SELECT * FROM visitor_links WHERE token=? AND revoked=0", (token,)).fetchone()
    if not link:
        conn.close()
        raise HTTPException(404, "Link not found")
    if link["expires_at"] < datetime.now().strftime("%Y-%m-%d %H:%M:%S"):
        conn.close()
        raise HTTPException(410, "This link has expired")
    if link["otp_required"] and otp != link["otp_code"]:
        conn.close()
        return {"otp_required": True, "student_name": None}
    if not link["opened_at"]:
        conn.execute("UPDATE visitor_links SET opened_at=datetime('now','localtime') WHERE id=?", (link["id"],))
    conn.execute("""INSERT INTO report_shares(school_id,entity_type,entity_id,channel,recipient_role,recipient,status,opened_at,sent_by)
        VALUES(1,?,?, 'LINK','Visitor', 'Secure visitor link', 'OPENED', datetime('now','localtime'), ?)""",
        (link["entity_type"], link["entity_id"], link["created_by"]))
    audit(conn, {"name": "Visitor", "role": "VISITOR"}, "VIEW", "progress", f"Visitor opened secure link for student #{link['student_id']}")
    conn.commit()
    student = student_full(conn, link["student_id"])
    payload = {"otp_required": False, "student": {"full_name": student["full_name"], "grade": student["grade"], "section": student["section"]},
               "entity_type": link["entity_type"], "entity_id": link["entity_id"], "watermark": "VISITOR COPY — time-limited view"}
    if link["entity_type"] == "PROGRESS_REPORT":
        report = conn.execute("SELECT * FROM progress_reports WHERE id=?", (link["entity_id"],)).fetchone()
        if report:
            payload["report"] = {"serial_no": report["serial_no"], "version_type": report["version_type"],
                                 "created_at": report["created_at"], "status": report["status"]}
    conn.close()
    return payload


# ---------------------------------- exits + convert to leaving transcript ----------------------------------
@router.post("/api/progress/exits")
async def start_exit(request: Request):
    body = await request.json()
    user = user_of(request)
    if not (is_academic_admin(user) or user.get("role") in ("REGISTRAR", "TEACHER")):
        raise HTTPException(403, "Only Admin, Registrar or the class teacher can start an exit")
    conn = db()
    sid = body.get("student_id")
    existing = conn.execute("SELECT * FROM exit_records WHERE student_id=? AND status != 'Completed'", (sid,)).fetchone()
    if existing:
        conn.close()
        raise HTTPException(409, "An exit workflow is already in progress for this student")
    conn.execute("""INSERT INTO exit_records(school_id,student_id,last_day,reason,destination_school,clearance_json,tc_no,status,initiated_by)
        VALUES(1,?,?,?,?,?,?, 'Initiated', ?)""",
        (sid, body.get("last_day"), body.get("reason"), body.get("destination_school"),
         json.dumps(body.get("clearance", {"fees": False, "library": False, "lab": False, "books": False, "devices": False})),
         body.get("tc_no"), user["id"]))
    eid = conn.execute("SELECT MAX(id) AS id FROM exit_records").fetchone()["id"]
    audit(conn, user, "CREATE", "exit", f"Exit workflow started for student #{sid} (last day {body.get('last_day')})")
    conn.commit()
    conn.close()
    return {"id": eid, "status": "Initiated"}


@router.get("/api/progress/exits/{sid}")
def get_exit(request: Request, sid: int):
    conn = db()
    user = user_of(request)
    where, params = student_scope_where(conn, user)
    ok = conn.execute(f"SELECT 1 FROM students st WHERE st.id=? AND ({where})", [sid] + params).fetchone()
    if not ok and not is_academic_admin(user):
        conn.close()
        raise HTTPException(403, "No access")
    ex = conn.execute("""SELECT er.*, st.full_name, ti.serial_no AS transcript_serial
        FROM exit_records er JOIN students st ON st.id=er.student_id
        LEFT JOIN transcript_issues ti ON ti.id=er.transcript_issue_id
        WHERE er.student_id=? ORDER BY er.id DESC""", (sid,)).fetchall()
    conn.close()
    return {"rows": [dict(r) for r in ex]}


@router.post("/api/progress/exits/{eid}/convert")
async def convert_to_leaving_transcript(request: Request, eid: int):
    """Convert to Leaving Transcript: pulls ONLY final published report-card data into Module B's
    template engine. NEVER includes AI narrative, trend flags or engagement watch."""
    body = await request.json()
    user = user_of(request)
    if not (is_academic_admin(user) or user.get("role") == "REGISTRAR"):
        raise HTTPException(403, "Only Admin, Principal or Registrar can convert to a leaving transcript")
    conn = db()
    ex = conn.execute("SELECT * FROM exit_records WHERE id=?", (eid,)).fetchone()
    if not ex:
        conn.close()
        raise HTTPException(404, "Exit record not found")
    clearance = json.loads(ex["clearance_json"] or "{}")
    if not all(clearance.values()):
        conn.close()
        raise HTTPException(400, "Clearance checklist must be complete before conversion")
    sid = ex["student_id"]
    st = student_full(conn, sid)
    # select finalized final-exam years from G5 onward (band template ≤ G9, secondary template for 10-12)
    level = st["level"] or 10
    cur = current_ay(conn)
    cur_idx = conn.execute("SELECT COUNT(*) AS n FROM academic_years WHERE start_date <= ?", (cur["start_date"],)).fetchone()["n"] - 1
    selected = []
    for back in range(0, level - 4):  # back to G5
        lv = level - back
        ay = conn.execute("SELECT * FROM academic_years ORDER BY start_date LIMIT 1 OFFSET ?", (cur_idx - back,)).fetchone()
        if not ay:
            break
        exam = conn.execute("SELECT * FROM exams WHERE academic_year_id=? AND name='Final Exam' ORDER BY id DESC LIMIT 1", (ay["id"],)).fetchone()
        if not exam:
            continue
        marks = conn.execute("SELECT COUNT(*) AS n FROM marks WHERE student_id=? AND exam_id=?", (sid, exam["id"])).fetchone()["n"]
        pub = conn.execute("SELECT * FROM report_card_publish WHERE student_id=? AND exam_id=?", (sid, exam["id"])).fetchone()
        if marks and pub and pub["status"] == "FINALIZED":
            selected.append({"level": lv, "grade_id": conn.execute("SELECT id FROM grades WHERE level=?", (lv,)).fetchone()["id"],
                             "academic_year_id": ay["id"], "exam_id": exam["id"]})
    if not selected:
        conn.close()
        raise HTTPException(400, "No finalized report cards found — cannot build an official transcript")
    has_secondary = any(s["level"] >= 10 for s in selected)
    tmpl = conn.execute("SELECT id FROM transcript_templates WHERE code=?",
                        ("KW-MOE-SEC" if has_secondary else "KW-MOE-BAND",)).fetchone()
    # build via Module B machinery
    from engines.api_transcripts import build_calc
    options = {"language": body.get("language", "en"), "display_mode": "percentage", "numerals": "western"}
    calc, electives, weights = build_calc(conn, sid, selected, tmpl["id"], options)
    serial = next_serial(conn, cur["name"])
    conn.execute("""INSERT INTO transcript_issues(school_id,serial_no,student_id,template_id,template_version,copy_type,purpose,
        language,display_mode,numerals,status,selected_grades,remarks,print_date,confer_date,signed_by,final_cumulative,calc_json,
        created_by,created_at) VALUES(1,?,?,?,1,?,'Leaving transcript (exit)',?,?,?,?,?,?,?,?,?,?,?,?,datetime('now','localtime'))""",
        (serial, sid, tmpl["id"], body.get("copy_type", "Original"), options["language"], "percentage", "western",
         "Approved", json.dumps(selected), "Official leaving transcript — factual records only.",
         date.today().isoformat(), ex["last_day"], json.dumps([]), calc.get("final_cumulative_average"),
         json.dumps(calc, ensure_ascii=False), user["id"]))
    tid = conn.execute("SELECT MAX(id) AS id FROM transcript_issues").fetchone()["id"]
    # render + store PDF
    issue = conn.execute("SELECT * FROM transcript_issues WHERE id=?", (tid,)).fetchone()
    html, pdf = render_issue(conn, issue)
    fname = f"transcript-{serial.replace('/', '-')}.pdf"
    with open(os.path.join(PDF_DIR, fname), "wb") as f:
        f.write(pdf)
    conn.execute("INSERT INTO issued_files(kind,entity_id,filename) VALUES('transcript',?,?)", (tid, fname))
    conn.execute("UPDATE transcript_issues SET status='Issued', issued_at=datetime('now','localtime') WHERE id=?", (tid,))
    # complete the exit + move student to Exited/Alumni
    conn.execute("""UPDATE exit_records SET status='Completed', transcript_issue_id=?, approved_by=?, approved_at=datetime('now','localtime')
        WHERE id=?""", (tid, user["id"], eid))
    conn.execute("UPDATE students SET status='ALUMNI', exit_status='EXITED', exit_date=? WHERE id=?", (ex["last_day"], sid))
    audit(conn, user, "CONVERT", "exit",
          f"Converted student #{sid} record to leaving transcript {serial} (final marks only, no analytics); student moved to Exited/Alumni")
    conn.commit()
    conn.close()
    return {"transcript_issue_id": tid, "serial_no": serial, "filename": fname}
