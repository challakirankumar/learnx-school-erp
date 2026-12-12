"""
LearnX — Module B API (Transcript Generator, Kuwait MOE-aligned) — FastAPI router.
Wizard data, validation, calculation, preview, approvals workflow, issue with serial+QR+PDF,
share/send (email via SMTP config, portal, download), Ministry attestation, re-issue (Duplicate),
issue register, templates CRUD, public verification.
"""
import base64
import json
import os
import re
import smtplib
import tempfile
from datetime import date
from email.mime.multipart import MIMEMultipart
from email.mime.application import MIMEApplication
from email.mime.text import MIMEText
from typing import Optional

from fastapi import APIRouter, Request, HTTPException, Query
from fastapi.responses import HTMLResponse, Response

from engines.transcript_engine import (compute_transcript, render_transcript_html, render_transcript_pdf,
                                       acceptance_test, letter_grade, r2)
from engines.py_permissions import is_academic_admin, can_manage_transcripts, student_scope_where, audit

router = APIRouter()
DB = "/home/z/my-project/db/school.db"
# Runtime output lives OUTSIDE the project tree (mirrors the Node services):
# mini-services/analytics/** is file-traced into every deploy build, and a
# traced path that mutates mid-build makes Turbopack panic. The dir is wiped on
# sandbox recycle either way, so /tmp changes no persistence semantics.
PDF_DIR = os.path.join(tempfile.gettempdir(), "lx-runtime", "issued_pdfs")
os.makedirs(PDF_DIR, exist_ok=True)


def db():
    import sqlite3
    conn = sqlite3.connect(DB)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=10000")
    return conn


def user_of(request):
    return getattr(request.state, "user", None)


def settings_get(conn, key, fallback=""):
    r = conn.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return r["value"] if r else fallback


def serial_prefix(conn):
    return settings_get(conn, "transcript_serial_prefix", "SOHS/TR")


def next_serial(conn, ay_name):
    prefix = serial_prefix(conn)
    like = f"{prefix}/{ay_name}/%"
    n = conn.execute("SELECT COUNT(*) AS n FROM transcript_issues WHERE serial_no LIKE ?", (like,)).fetchone()["n"] + 1
    while True:
        serial = f"{prefix}/{ay_name}/{n:05d}"
        if not conn.execute("SELECT 1 FROM transcript_issues WHERE serial_no=?", (serial,)).fetchone():
            return serial
        n += 1


def current_ay(conn):
    return conn.execute("SELECT * FROM academic_years WHERE is_current=1").fetchone()


def student_full(conn, sid):
    return conn.execute("""SELECT st.*, s.name AS section, g.name AS grade, g.level,
        (SELECT full_name FROM teachers WHERE id=s.class_teacher_id) AS class_teacher
        FROM students st LEFT JOIN sections s ON s.id=st.section_id LEFT JOIN grades g ON g.id=s.grade_id
        WHERE st.id=?""", (sid,)).fetchone()


# ================================ WIZARD STEP 1: student search ================================
@router.get("/api/transcripts/wizard/students")
def wizard_students(request: Request, q: str = "", limit: int = 20):
    conn = db()
    user = user_of(request)
    where, params = student_scope_where(conn, user)
    like = f"%{q}%"
    rows = conn.execute(f"""
        SELECT st.id, st.full_name, st.admission_no, st.civil_id, st.seat_no, st.status,
               s.name AS section, g.name AS grade, st.academic_track, st.nationality
        FROM students st LEFT JOIN sections s ON s.id=st.section_id LEFT JOIN grades g ON g.id=s.grade_id
        WHERE ({where}) AND (st.full_name LIKE ? OR st.admission_no LIKE ? OR st.civil_id LIKE ? OR st.seat_no LIKE ?)
        ORDER BY st.status='ACTIVE' DESC, g.level, s.name, st.full_name LIMIT ?""",
        params + [like, like, like, like, min(50, limit)]).fetchall()
    conn.close()
    return {"rows": [dict(r) for r in rows]}


# ================================ WIZARD STEP 2: available grades ================================
@router.get("/api/transcripts/wizard/students/{sid}/grades")
def wizard_grades(request: Request, sid: int, template_id: Optional[int] = None):
    conn = db()
    user = user_of(request)
    where, params = student_scope_where(conn, user)
    ok = conn.execute(f"SELECT 1 FROM students st WHERE st.id=? AND ({where})", [sid] + params).fetchone()
    if not ok:
        conn.close()
        raise HTTPException(403, "No access to this student")
    student = student_full(conn, sid)
    if not student:
        conn.close()
        raise HTTPException(404, "Student not found")
    cur = current_ay(conn)
    if student["scholastic_year"] and student["scholastic_year"] != cur["name"]:
        anchored = conn.execute("SELECT * FROM academic_years WHERE name=?", (student["scholastic_year"],)).fetchone()
        if anchored:
            cur = anchored
    cur_idx = conn.execute("SELECT COUNT(*) AS n FROM academic_years WHERE start_date <= ?", (cur["start_date"],)).fetchone()["n"] - 1
    # grades the student could have studied (current level back to 1)
    level = student["level"] or 12
    grades = []
    for back in range(0, level):
        lv = level - back
        ay = conn.execute("SELECT * FROM academic_years ORDER BY start_date LIMIT 1 OFFSET ?", (cur_idx - back,)).fetchone()
        if not ay:
            break
        # find the Final exam of that year + published status
        exam = conn.execute("""SELECT * FROM exams WHERE academic_year_id=? AND name='Final Exam' ORDER BY id DESC LIMIT 1""", (ay["id"],)).fetchone()
        marks = 0
        pub = None
        if exam:
            marks = conn.execute("SELECT COUNT(*) AS n FROM marks WHERE student_id=? AND exam_id=?", (sid, exam["id"])).fetchone()["n"]
            pub = conn.execute("SELECT * FROM report_card_publish WHERE student_id=? AND exam_id=?", (sid, exam["id"])).fetchone()
        # template grade filter (secondary template → 10-12; band template → 1-9)
        in_template = True
        if template_id:
            tmpl = conn.execute("SELECT * FROM transcript_templates WHERE id=?", (template_id,)).fetchone()
            if tmpl and tmpl["code"] == "KW-MOE-BAND" and lv > 9:
                in_template = False
            if tmpl and tmpl["code"] in ("KW-MOE-SEC", "KW-MOE-SEC-AR") and lv < 10:
                in_template = False
        selectable = bool(exam and marks > 0 and pub and pub["status"] == "FINALIZED" and in_template)
        reason = None
        if not in_template:
            reason = "Grade not covered by this template"
        elif not exam:
            reason = "No Final Exam on record for this year"
        elif marks == 0:
            reason = "No marks recorded"
        elif not pub:
            reason = "Report card not published"
        elif pub["status"] != "FINALIZED":
            reason = f"Report card {pub['status'].lower()} — only finalized report cards can be included"
        grades.append({
            "grade_id": conn.execute("SELECT id FROM grades WHERE level=?", (lv,)).fetchone()["id"],
            "level": lv, "academic_year": ay["name"], "academic_year_id": ay["id"],
            "exam_id": exam["id"] if exam else None, "exam_name": exam["name"] if exam else None,
            "selectable": selectable, "lock_reason": reason, "marks": marks,
            "publish_status": pub["status"] if pub else None,
        })
    grades.reverse()
    conn.close()
    return {"student": dict(student), "grades": grades}


# ================================ WIZARD STEP 3: validation ================================
@router.post("/api/transcripts/validate")
async def transcripts_validate(request: Request):
    body = await request.json()
    sid = body.get("student_id")
    selected = body.get("selected", [])
    conn = db()
    student = student_full(conn, sid)
    blocking, warnings = [], []
    if not student:
        conn.close()
        raise HTTPException(404, "Student not found")
    # student data completeness
    for f, label in (("full_name", "name"), ("dob", "date of birth"), ("civil_id", "Civil ID"),
                     ("seat_no", "Seat No."), ("nationality", "nationality"), ("place_of_birth", "place of birth")):
        if not student[f]:
            blocking.append(f"Missing student {label}")
    # per selected grade: marks + published finalized + subject map
    levels = []
    for g in selected:
        lv, ay_id, exam_id = g["level"], g["academic_year_id"], g["exam_id"]
        levels.append(lv)
        marks = conn.execute("""SELECT m.*, s.name AS subject, s.id AS subject_id FROM marks m
            JOIN subjects s ON s.id=m.subject_id WHERE m.student_id=? AND m.exam_id=?""", (sid, exam_id)).fetchall()
        if not marks:
            blocking.append(f"Grade {lv}: no marks found for the selected exam")
            continue
        pub = conn.execute("SELECT * FROM report_card_publish WHERE student_id=? AND exam_id=?", (sid, exam_id)).fetchone()
        if not pub or pub["status"] != "FINALIZED":
            blocking.append(f"Grade {lv}: report card is not FINALIZED (only final, locked marks are pulled)")
        for m in marks:
            cmap = conn.execute("""SELECT * FROM curriculum_subject_map WHERE academic_year_id=? AND grade_id=(SELECT id FROM grades WHERE level=?) AND subject_id=?""",
                                 (ay_id, lv, m["subject_id"])).fetchone()
            if not cmap:
                blocking.append(f"Grade {lv}: subject '{m['subject']}' is not mapped in the curriculum map (unmapped subjects block generation)")
            else:
                if not cmap["max_mark"]:
                    blocking.append(f"Grade {lv}: missing max mark for {m['subject']}")
                if cmap["min_mark"] is None:
                    blocking.append(f"Grade {lv}: missing min mark for {m['subject']}")
                if m["marks_obtained"] is None:
                    blocking.append(f"Grade {lv}: missing mark entry for {m['subject']}")
                elif m["marks_obtained"] < (cmap["min_mark"] or 0):
                    warnings.append(f"Grade {lv}: failed subject {m['subject']} ({m['marks_obtained']}/{cmap['max_mark']}, min {cmap['min_mark']})")
                if cmap["is_elective"] and not (cmap["label_en"] or cmap["name"] if "name" in cmap.keys() else cmap["label_en"]):
                    blocking.append(f"Grade {lv}: missing elective name for {cmap['elective_slot']}")
    # weights total 100
    if body.get("template_id"):
        ws = conn.execute("SELECT SUM(weight_pct) AS t FROM grade_weight_config WHERE template_id=?", (body["template_id"],)).fetchone()
        if ws["t"] and abs(ws["t"] - 100.0) > 0.01:
            blocking.append(f"Grade weights do not total 100% (currently {ws['t']:g}%)")
    # year gaps / repeated year / transferred-in
    if len(levels) >= 2:
        slev = sorted(levels)
        for a, b in zip(slev, slev[1:]):
            if b - a > 1:
                warnings.append(f"Year gap between Grade {a} and Grade {b}")
        dup = [l for l in set(slev) if slev.count(l) > 1]
        for l in dup:
            warnings.append(f"Repeated year: Grade {l} appears more than once — both attempts will be shown, final attempt flagged")
    first_ay = conn.execute("SELECT MIN(start_date) AS d FROM academic_years WHERE id IN (SELECT academic_year_id FROM exams WHERE id IN (%s))" % ",".join(str(g["exam_id"]) for g in selected)).fetchone()
    adm = student["admission_date"]
    if first_ay and adm and first_ay["d"] and first_ay["d"] > adm:
        warnings.append("Earliest included year starts after admission — earlier years labelled 'Previous school record'")
    conn.close()
    return {"blocking": blocking, "warnings": warnings, "can_generate": not blocking}


# ================================ WIZARD STEP 4-5: compute + preview ================================
def build_calc(conn, sid, selected, template_id, options):
    bands = []
    for g in selected:
        lv, ay_id, exam_id = g["level"], g.get("academic_year_id"), g.get("exam_id")
        ay = conn.execute("SELECT name FROM academic_years WHERE id=?", (ay_id,)).fetchone()
        marks = conn.execute("""SELECT m.*, s.name AS subject, s.id AS subject_id FROM marks m
            JOIN subjects s ON s.id=m.subject_id WHERE m.student_id=? AND m.exam_id=? ORDER BY s.id""", (sid, exam_id)).fetchall()
        subs = []
        for m in marks:
            cmap = conn.execute("""SELECT * FROM curriculum_subject_map WHERE academic_year_id=? AND grade_id=(SELECT id FROM grades WHERE level=?) AND subject_id=?""",
                                 (ay_id, lv, m["subject_id"])).fetchone()
            mx = cmap["max_mark"] if cmap else m["max_marks"]
            mn = cmap["min_mark"] if cmap else round((m["max_marks"] or 100) * 0.35)
            subs.append({
                "subject_id": m["subject_id"], "name": m["subject"],
                "label_en": cmap["label_en"] if cmap else m["subject"],
                "label_ar": cmap["label_ar"] if cmap else m["subject"],
                "obtained": m["marks_obtained"], "max": mx, "min": mn,
                "is_elective": cmap["is_elective"] if cmap else 0,
                "elective_slot": cmap["elective_slot"] if cmap else None,
            })
        bands.append({"grade": lv, "academic_year": ay["name"] if ay else "", "subjects": subs})
    weights = {r["level"]: r["weight_pct"] for r in conn.execute(
        """SELECT g.level, gw.weight_pct FROM grade_weight_config gw JOIN grades g ON g.id=gw.grade_id WHERE gw.template_id=?""", (template_id,))}
    # band template (1-9): equal weights across selected grades
    if not weights:
        n = max(1, len(bands))
        weights = {b["grade"]: round(100.0 / n, 2) for b in bands}
    calc = compute_transcript(bands, weights, options)
    # electives legend per grade
    electives = {}
    for b, gres in zip(bands, calc["grades"]):
        names = [s["name"] for s in b["subjects"] if s["is_elective"]]
        if names:
            electives[b["grade"]] = names
    return calc, electives, weights


@router.post("/api/transcripts/compute")
async def transcripts_compute(request: Request):
    body = await request.json()
    sid, selected, template_id = body.get("student_id"), body.get("selected", []), body.get("template_id")
    options = {"language": body.get("language", "en"), "display_mode": body.get("display_mode", "percentage"),
               "numerals": body.get("numerals", "western")}
    if not selected:
        raise HTTPException(400, "No grades selected")
    conn = db()
    student = student_full(conn, sid)
    if not student:
        conn.close()
        raise HTTPException(404, "Student not found")
    tmpl = conn.execute("SELECT * FROM transcript_templates WHERE id=?", (template_id,)).fetchone()
    if not tmpl:
        conn.close()
        raise HTTPException(404, "Template not found")
    calc, electives, weights = build_calc(conn, sid, selected, template_id, options)
    st = dict(student)
    st["school"] = settings_get(conn, "school_name", "Silver Oak High School")
    data = {"student": st, "calc": calc, "serial_no": "PREVIEW", "copy_type": body.get("copy_type", "Draft"),
            "qr_url": f"/?verify=PREVIEW", "print_date": date.today().isoformat(),
            "confer_date": body.get("confer_date", ""), "signed_by": [],
            "electives_by_grade": electives, "remarks": body.get("remarks", "")}
    html = render_transcript_html(data, dict(tmpl), options, for_web=True)
    conn.close()
    return {"calc": calc, "electives": electives, "weights": weights, "preview_html": html}


# ================================ create / workflow / issue ================================
@router.post("/api/transcripts/create")
async def transcripts_create(request: Request):
    body = await request.json()
    user = user_of(request)
    if not can_manage_transcripts(user) and not is_academic_admin(user):
        raise HTTPException(403, "Only Admin, Principal or Registrar can create transcripts")
    conn = db()
    sid, selected, template_id = body.get("student_id"), body.get("selected", []), body.get("template_id")
    options = {"language": body.get("language", "en"), "display_mode": body.get("display_mode", "percentage"),
               "numerals": body.get("numerals", "western")}
    calc, electives, weights = build_calc(conn, sid, selected, template_id, options)
    ay = current_ay(conn)
    serial = next_serial(conn, ay["name"])
    require_approvals = settings_get(conn, "transcript_require_approvals", "1") == "1"
    status = "Pending Approval" if require_approvals else "Draft"
    conn.execute("""INSERT INTO transcript_issues(school_id,serial_no,student_id,template_id,template_version,copy_type,purpose,
        language,display_mode,numerals,status,selected_grades,remarks,print_date,confer_date,signed_by,final_cumulative,calc_json,
        created_by,created_at) VALUES(1,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now','localtime'))""",
        (serial, sid, template_id, 1, body.get("copy_type", "Draft"), body.get("purpose"),
         body.get("language", "en"), body.get("display_mode", "percentage"), body.get("numerals", "western"), status,
         json.dumps(selected), body.get("remarks", ""), date.today().isoformat(), body.get("confer_date", ""),
         json.dumps([]), calc.get("final_cumulative_average"), json.dumps(calc, ensure_ascii=False), user["id"]))
    iid = conn.execute("SELECT MAX(id) AS id FROM transcript_issues").fetchone()["id"]
    chain = [c.strip() for c in settings_get(conn, "approval_chain", "Class Teacher,Registrar,Principal").split(",")]
    for step, role in enumerate(chain, start=1):
        conn.execute("INSERT INTO transcript_approvals(issue_id,step,role,status) VALUES(?,?,?,'PENDING')", (iid, step, role))
    audit(conn, user, "CREATE", "transcripts", f"Created transcript {serial} (draft) for student #{sid}")
    conn.close()
    return {"id": iid, "serial_no": serial, "status": status}


@router.get("/api/transcripts/issues")
def issues_register(request: Request, page: int = 1, limit: int = 25, status: str = "", q: str = "", student_id: Optional[int] = None):
    conn = db()
    user = user_of(request)
    where, params = student_scope_where(conn, user)
    if status:
        flt = " AND ti.status=?" + ""
    else:
        flt = ""
    args = []
    sql = f"""SELECT ti.*, st.full_name, st.admission_no, s.name AS section, g.name AS grade, tt.name AS template_name
        FROM transcript_issues ti
        JOIN students st ON st.id=ti.student_id
        LEFT JOIN sections s ON s.id=st.section_id LEFT JOIN grades g ON g.id=s.grade_id
        LEFT JOIN transcript_templates tt ON tt.id=ti.template_id
        WHERE st.id IN (SELECT st2.id FROM students st2 LEFT JOIN sections s2 ON s2.id=st2.section_id WHERE {where})"""
    args += params
    if status:
        sql += " AND ti.status=?"
        args.append(status)
    if q:
        sql += " AND (ti.serial_no LIKE ? OR st.full_name LIKE ? OR st.admission_no LIKE ?)"
        args += [f"%{q}%"] * 3
    if student_id:
        sql += " AND ti.student_id=?"
        args.append(student_id)
    total = conn.execute(f"SELECT COUNT(*) AS n FROM ({sql})", args).fetchone()["n"]
    sql += " ORDER BY ti.id DESC LIMIT ? OFFSET ?"
    rows = conn.execute(sql, args + [limit, (page - 1) * limit]).fetchall()
    conn.close()
    return {"rows": [dict(r) for r in rows], "total": total, "page": page, "limit": limit}


@router.get("/api/transcripts/issues/{iid}")
def issue_detail(request: Request, iid: int):
    conn = db()
    user = user_of(request)
    issue = conn.execute("""SELECT ti.*, st.full_name, st.admission_no, st.civil_id, st.seat_no, st.nationality,
        st.dob, st.place_of_birth, st.academic_track, st.session, st.scholastic_year, st.status AS student_status,
        tt.name AS template_name, tt.code AS template_code, tt.schema_json
        FROM transcript_issues ti JOIN students st ON st.id=ti.student_id
        LEFT JOIN transcript_templates tt ON tt.id=ti.template_id WHERE ti.id=?""", (iid,)).fetchone()
    if not issue:
        conn.close()
        raise HTTPException(404, "Issue not found")
    where, params = student_scope_where(conn, user)
    ok = conn.execute(f"SELECT 1 FROM students st WHERE st.id=? AND ({where})", [issue["student_id"]] + params).fetchone()
    parent_ok = user and user.get("role") == "PARENT" and issue["status"] in ("Issued", "Attested") and settings_get(conn, "transcript_parent_portal_enabled") == "1"
    if not ok and not parent_ok and not can_manage_transcripts(user):
        conn.close()
        raise HTTPException(403, "No access to this transcript")
    approvals = conn.execute("SELECT * FROM transcript_approvals WHERE issue_id=? ORDER BY step", (iid,)).fetchall()
    shares = conn.execute("""SELECT * FROM report_shares WHERE entity_type='TRANSCRIPT' AND entity_id=? ORDER BY id DESC""", (iid,)).fetchall()
    conn.close()
    return {"issue": dict(issue), "approvals": [dict(a) for a in approvals], "shares": [dict(s) for s in shares]}


@router.post("/api/transcripts/issues/{iid}/approve")
async def issue_approve(request: Request, iid: int):
    body = await request.json()
    user = user_of(request)
    conn = db()
    issue = conn.execute("SELECT * FROM transcript_issues WHERE id=?", (iid,)).fetchone()
    if not issue:
        conn.close()
        raise HTTPException(404, "Issue not found")
    action = body.get("action", "APPROVED")
    # find pending step matching the user's role
    pending = conn.execute("SELECT * FROM transcript_approvals WHERE issue_id=? AND status='PENDING' ORDER BY step LIMIT 1", (iid,)).fetchone()
    if not pending:
        conn.close()
        raise HTTPException(400, "No pending approval step")
    role_ok = (pending["role"] == "Principal" and user["role"] in ("PRINCIPAL", "SUPER_ADMIN")) or \
              (pending["role"] == "Registrar" and user["role"] in ("REGISTRAR", "SUPER_ADMIN")) or \
              (pending["role"] == "Class Teacher" and user["role"] in ("TEACHER", "SUPER_ADMIN", "PRINCIPAL"))
    if not role_ok:
        conn.close()
        raise HTTPException(403, f"Your role cannot action the '{pending['role']}' approval step")
    conn.execute("UPDATE transcript_approvals SET status=?, approver_id=?, approver_name=?, comment=?, acted_at=datetime('now','localtime') WHERE id=?",
                 (action, user["id"], user["name"], body.get("comment", ""), pending["id"]))
    if action == "REJECTED":
        conn.execute("UPDATE transcript_issues SET status='Revoked' WHERE id=?", (iid,))
    else:
        # last step approved?
        remaining = conn.execute("SELECT COUNT(*) AS n FROM transcript_approvals WHERE issue_id=? AND status='PENDING'", (iid,)).fetchone()["n"]
        if remaining == 0:
            conn.execute("UPDATE transcript_issues SET status='Approved' WHERE id=?", (iid,))
        else:
            conn.execute("UPDATE transcript_issues SET status='Pending Approval' WHERE id=?", (iid,))
    audit(conn, user, action, "transcripts", f"{action} transcript #{iid} at step '{pending['role']}'")
    conn.close()
    return {"ok": True}


@router.post("/api/transcripts/issues/{iid}/issue")
async def issue_generate(request: Request, iid: int):
    user = user_of(request)
    if not can_manage_transcripts(user):
        raise HTTPException(403, "Only Admin, Principal or Registrar can issue")
    conn = db()
    issue = conn.execute("SELECT * FROM transcript_issues WHERE id=?", (iid,)).fetchone()
    if not issue:
        conn.close()
        raise HTTPException(404, "Issue not found")
    if issue["status"] not in ("Approved", "Draft"):
        conn.close()
        raise HTTPException(400, f"Cannot issue from status '{issue['status']}' (needs approvals completed)")
    # generate PDF
    html, pdf = render_issue(conn, issue)
    fname = f"transcript-{issue['serial_no'].replace('/', '-')}.pdf"
    with open(os.path.join(PDF_DIR, fname), "wb") as f:
        f.write(pdf)
    conn.execute("""UPDATE transcript_issues SET status='Issued', issued_at=datetime('now','localtime'),
        print_date=?, signed_by=? WHERE id=?""",
        (date.today().isoformat(), json.dumps([{"role": a["role"], "name": a["approver_name"]} for a in
            conn.execute("SELECT role, approver_name FROM transcript_approvals WHERE issue_id=? AND status='APPROVED'", (iid,)).fetchall()]), iid))
    conn.execute("INSERT INTO issued_files(kind,entity_id,filename) VALUES('transcript',?,?)", (iid, fname))
    audit(conn, user, "ISSUE", "transcripts", f"Issued transcript {issue['serial_no']} (PDF generated, {len(pdf)} bytes)")
    conn.close()
    return {"ok": True, "filename": fname, "pdf_size": len(pdf)}


def render_issue(conn, issue):
    student = student_full(conn, issue["student_id"])
    tmpl = conn.execute("SELECT * FROM transcript_templates WHERE id=?", (issue["template_id"],)).fetchone()
    st = dict(student) if student else {}
    st["school"] = settings_get(conn, "school_name")
    data = {
        "student": st, "calc": json.loads(issue["calc_json"]),
        "serial_no": issue["serial_no"], "copy_type": issue["copy_type"],
        "qr_url": f"/?verify={issue['serial_no']}",
        "print_date": issue["print_date"] or date.today().isoformat(),
        "confer_date": issue["confer_date"] or "", "signed_by": json.loads(issue["signed_by"] or "[]"),
        "electives_by_grade": _electives_from_calc(json.loads(issue["calc_json"])),
        "remarks": issue["remarks"],
    }
    options = {"language": issue["language"], "display_mode": issue["display_mode"], "numerals": issue["numerals"]}
    html = render_transcript_html(data, dict(tmpl), options, for_web=getattr(render_issue, "_for_web", False))
    pdf = render_transcript_pdf(render_transcript_html(data, dict(tmpl), options))
    return html, pdf


def _electives_from_calc(calc):
    out = {}
    for g in calc.get("grades", []):
        names = [s.get("name") or s.get("subject") for s in g["subjects"] if s.get("is_elective")]
        if names:
            out[g["grade"]] = names
    return out


@router.get("/api/transcripts/issues/{iid}/preview.html")
def issue_preview_html(request: Request, iid: int):
    conn = db()
    issue = conn.execute("SELECT * FROM transcript_issues WHERE id=?", (iid,)).fetchone()
    if not issue:
        conn.close()
        raise HTTPException(404, "Issue not found")
    render_issue._for_web = True
    html, _ = render_issue(conn, issue)
    render_issue._for_web = False
    conn.close()
    return HTMLResponse(html)


@router.get("/api/transcripts/issues/{iid}/pdf")
def issue_pdf(request: Request, iid: int):
    conn = db()
    user = user_of(request)
    issue = conn.execute("SELECT * FROM transcript_issues WHERE id=?", (iid,)).fetchone()
    if not issue:
        conn.close()
        raise HTTPException(404, "Issue not found")
    f = conn.execute("SELECT filename FROM issued_files WHERE kind='transcript' AND entity_id=? ORDER BY id DESC LIMIT 1", (iid,)).fetchone()
    conn.close()
    fname = f["filename"] if f else None
    path = os.path.join(PDF_DIR, fname) if fname else None
    if path and os.path.exists(path):
        pdf = open(path, "rb").read()
    else:
        conn = db()
        issue = conn.execute("SELECT * FROM transcript_issues WHERE id=?", (iid,)).fetchone()
        _, pdf = render_issue(conn, issue)
        conn.close()
    audit_share(request, "TRANSCRIPT", iid, "DOWNLOAD")
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="transcript-{iid}.pdf"'})


@router.post("/api/transcripts/issues/{iid}/attest")
async def issue_attest(request: Request, iid: int):
    body = await request.json()
    user = user_of(request)
    if not can_manage_transcripts(user):
        raise HTTPException(403, "Only Admin, Principal or Registrar can record attestation")
    conn = db()
    issue = conn.execute("SELECT * FROM transcript_issues WHERE id=?", (iid,)).fetchone()
    if not issue or issue["status"] not in ("Issued", "Attested"):
        conn.close()
        raise HTTPException(400, "Only issued transcripts can be attested")
    att_no = body.get("attestation_no")
    if not att_no:
        conn.close()
        raise HTTPException(400, "Attestation number is required")
    file_b64 = body.get("file_base64")  # optional scanned stamped copy
    fname = None
    if file_b64:
        fname = f"attestation-{issue['serial_no'].replace('/', '-')}.png"
        with open(os.path.join(PDF_DIR, fname), "wb") as f:
            f.write(base64.b64decode(file_b64.split(",")[-1]))
    conn.execute("""UPDATE transcript_issues SET status='Attested', ministry_attestation_no=?, attested_on=?,
        attestation_file=? WHERE id=?""",
        (att_no, body.get("attested_on") or date.today().isoformat(), fname, iid))
    audit(conn, user, "ATTEST", "transcripts", f"Ministry attestation recorded for {issue['serial_no']}: {att_no}")
    conn.close()
    return {"ok": True}


@router.post("/api/transcripts/issues/{iid}/revoke")
async def issue_revoke(request: Request, iid: int):
    user = user_of(request)
    if not can_manage_transcripts(user):
        raise HTTPException(403, "Only Admin, Principal or Registrar can revoke")
    conn = db()
    issue = conn.execute("SELECT * FROM transcript_issues WHERE id=?", (iid,)).fetchone()
    conn.execute("UPDATE transcript_issues SET status='Revoked' WHERE id=?", (iid,))
    audit(conn, user, "REVOKE", "transcripts", f"Revoked transcript {issue['serial_no'] if issue else iid}")
    conn.close()
    return {"ok": True}


@router.post("/api/transcripts/issues/{iid}/reissue")
async def issue_reissue(request: Request, iid: int):
    body = await request.json()
    user = user_of(request)
    if not can_manage_transcripts(user):
        raise HTTPException(403, "Only Admin, Principal or Registrar can re-issue")
    conn = db()
    old = conn.execute("SELECT * FROM transcript_issues WHERE id=?", (iid,)).fetchone()
    if not old:
        conn.close()
        raise HTTPException(404, "Issue not found")
    if old["status"] not in ("Issued", "Attested"):
        conn.close()
        raise HTTPException(400, "Only issued transcripts can be re-issued")
    ay = current_ay(conn)
    serial = next_serial(conn, ay["name"])
    conn.execute("""INSERT INTO transcript_issues(school_id,serial_no,student_id,template_id,template_version,copy_type,purpose,
        language,display_mode,numerals,status,selected_grades,remarks,print_date,confer_date,ministry_attestation_no,
        signed_by,final_cumulative,calc_json,parent_issue_id,created_by,created_at,issued_at)
        VALUES(1,?,?,?,?,1,'Duplicate',?,?,?,?, 'Issued',?,?,?,?,?,?,?,? ,?,datetime('now','localtime'),datetime('now','localtime'))""",
        (serial, old["student_id"], old["template_id"], old["purpose"], old["language"], old["display_mode"],
         old["numerals"], old["selected_grades"], body.get("remarks", "Duplicate copy"), date.today().isoformat(),
         old["confer_date"], old["ministry_attestation_no"], old["signed_by"], old["final_cumulative"],
         old["calc_json"], old["id"], user["id"]))
    nid = conn.execute("SELECT MAX(id) AS id FROM transcript_issues").fetchone()["id"]
    # generate PDF for the duplicate
    new_issue = conn.execute("SELECT * FROM transcript_issues WHERE id=?", (nid,)).fetchone()
    html, pdf = render_issue(conn, new_issue)
    fname = f"transcript-{serial.replace('/', '-')}.pdf"
    with open(os.path.join(PDF_DIR, fname), "wb") as f:
        f.write(pdf)
    conn.execute("INSERT INTO issued_files(kind,entity_id,filename) VALUES('transcript',?,?)", (nid, fname))
    audit(conn, user, "REISSUE", "transcripts", f"Re-issued {old['serial_no']} as {serial} (Duplicate); original kept")
    conn.close()
    return {"id": nid, "serial_no": serial, "copy_type": "Duplicate"}


# ================================ share / send ================================
def audit_share(request, entity_type, entity_id, channel, recipient=""):
    try:
        conn = db()
        audit(conn, user_of(request), "SHARE", "share",
              f"{channel} {entity_type.lower()} #{entity_id}" + (f" → {recipient}" if recipient else ""))
        conn.close()
    except Exception:
        pass


def send_mail(conn, to_email, to_name, subject, html_body, attachment_name=None, attachment_bytes=None):
    """SMTP send if configured; always recorded in mail_outbox."""
    host = settings_get(conn, "smtp_host")
    port = int(settings_get(conn, "smtp_port", "587") or 587)
    user_ = settings_get(conn, "smtp_user")
    pwd = settings_get(conn, "smtp_pass")
    sender = settings_get(conn, "smtp_from", "transcripts@silveroak.edu.in")
    status, msg = "QUEUED", "SMTP not configured — queued in outbox (configure SMTP in Settings)"
    if host:
        try:
            m = MIMEMultipart()
            m["Subject"] = subject
            m["From"] = sender
            m["To"] = to_email
            m.attach(MIMEText(html_body, "html"))
            if attachment_bytes:
                a = MIMEApplication(attachment_bytes, _subtype="pdf")
                a.add_header("Content-Disposition", "attachment", filename=attachment_name)
                m.attach(a)
            with smtplib.SMTP(host, port, timeout=15) as s:
                s.starttls()
                if user_:
                    s.login(user_, pwd)
                s.sendmail(sender, [to_email], m.as_string())
            status, msg = "SENT", f"Delivered to {to_email}"
        except Exception as e:
            status, msg = "FAILED", str(e)
    return status, msg


@router.post("/api/transcripts/issues/{iid}/share")
async def issue_share(request: Request, iid: int):
    body = await request.json()
    user = user_of(request)
    if not can_manage_transcripts(user) and not is_academic_admin(user):
        raise HTTPException(403, "Not allowed to share transcripts")
    channel = body.get("channel", "EMAIL")
    conn = db()
    issue = conn.execute("SELECT * FROM transcript_issues WHERE id=?", (iid,)).fetchone()
    if not issue:
        conn.close()
        raise HTTPException(404, "Issue not found")
    student = student_full(conn, issue["student_id"])
    # resolve recipients (quick picks)
    recipients = body.get("recipients", [])  # [{role, email, name}]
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
        recipients.append({"role": body.get("to_role") or "External", "email": body.get("to_email"), "name": body.get("to_name", "")})
    if channel == "EMAIL" and not recipients:
        conn.close()
        raise HTTPException(400, "No recipients selected")
    _, pdf = render_issue(conn, issue)
    subject_line = body.get("subject") or f"Transcript {issue['serial_no']} — {student['full_name']}"
    results = []
    for rcpt in recipients:
        html_body = f"""<div style="font-family:sans-serif;max-width:560px">
        <p>Dear {rcpt.get('name') or rcpt['email']},</p>
        <p>Please find attached the official transcript <b>{issue['serial_no']}</b> of <b>{student['full_name']}</b>
        ({student['grade']}-{student['section']}), issued by Silver Oak High School.</p>
        <p>Copy type: {issue['copy_type']} · Purpose: {issue['purpose'] or '—'}</p>
        <p>{body.get('message', '')}</p>
        <p style="color:#777">Verify authenticity by scanning the QR code on the transcript.</p>
        <p>— Office of the Registrar, Silver Oak High School</p></div>"""
        status, msg = ("SENT", "recorded") if channel != "EMAIL" else send_mail(
            conn, rcpt["email"], rcpt.get("name", ""), subject_line, html_body,
            f"transcript-{issue['serial_no'].replace('/', '-')}.pdf", pdf)
        conn.execute("""INSERT INTO mail_outbox(school_id,to_email,to_name,subject,body_html,attachment_name,entity_type,entity_id,status,smtp_message,created_by)
            VALUES(1,?,?,?,?,?,?,?,?,?,?)""",
            (rcpt["email"], rcpt.get("name", ""), subject_line, html_body,
             f"transcript-{issue['serial_no']}.pdf", "TRANSCRIPT", iid, status if channel == "EMAIL" else "SENT",
             msg, user["id"]))
        conn.execute("""INSERT INTO report_shares(school_id,entity_type,entity_id,channel,recipient_role,recipient,subject_line,body,status,sent_by)
            VALUES(1,'TRANSCRIPT',?,?,?,?,?,?,?,?)""",
            (iid, channel, rcpt.get("role", ""), rcpt["email"], subject_line, body.get("message", ""),
             status if channel == "EMAIL" else "SENT", user["id"]))
        results.append({"to": rcpt["email"], "status": status, "message": msg})
        # in-app notification for internal users
        if rcpt.get("email", "").endswith("@silveroak.edu.in"):
            conn.execute("INSERT INTO notifications(user_role,title,body,type,ref_module,ref_id,is_read,created_at) VALUES(?,?,?,?,?,?,0,datetime('now','localtime'))",
                         ("ALL", f"Transcript shared: {issue['serial_no']}", f"{user['name']} shared the transcript of {student['full_name']} with {rcpt.get('role','you')}.", "INFO", "transcripts", iid))
    conn.commit()
    audit(conn, user, "SHARE", "transcripts", f"Shared transcript {issue['serial_no']} via {channel} to {len(results)} recipient(s)")
    conn.close()
    return {"ok": True, "results": results}


# ================================ templates ================================
@router.get("/api/transcripts/templates")
def templates_list(request: Request):
    conn = db()
    user = user_of(request)
    if not (can_manage_transcripts(user) or is_academic_admin(user) or user and user.get("role") in ("TEACHER", "HOD")):
        conn.close()
        raise HTTPException(403, "No access")
    rows = conn.execute("""SELECT t.*, (SELECT COUNT(*) FROM grade_weight_config g WHERE g.template_id=t.id) AS has_weights
        FROM transcript_templates t ORDER BY t.id""").fetchall()
    weights = {}
    for r in conn.execute("""SELECT g.template_id, g.grade_id AS level, g.weight_pct FROM grade_weight_config g"""):
        weights.setdefault(r["template_id"], []).append({"level": r["level"], "weight": r["weight_pct"]})
    conn.close()
    return {"rows": [{**dict(r), "weights": weights.get(r["id"], [])} for r in rows]}


@router.post("/api/transcripts/templates/{tid}/clone")
async def template_clone(request: Request, tid: int):
    user = user_of(request)
    if not (can_manage_transcripts(user) or is_academic_admin(user)):
        raise HTTPException(403, "Not allowed")
    body = await request.json()
    conn = db()
    t = conn.execute("SELECT * FROM transcript_templates WHERE id=?", (tid,)).fetchone()
    if not t:
        conn.close()
        raise HTTPException(404, "Template not found")
    conn.execute("""INSERT INTO transcript_templates(school_id,code,name,description,orientation,schema_json,version,status,verify_notice,created_by)
        VALUES(1,?,?,?,?,?,?, 'DRAFT', ?, ?)""",
        (t["code"] + "-COPY", body.get("name", t["name"] + " (copy)"), t["description"], t["orientation"],
         body.get("schema_json", t["schema_json"]), t["version"] + 1, t["verify_notice"], user["id"]))
    nid = conn.execute("SELECT MAX(id) AS id FROM transcript_templates").fetchone()["id"]
    for w in conn.execute("SELECT grade_id, weight_pct FROM grade_weight_config WHERE template_id=?", (tid,)).fetchall():
        conn.execute("INSERT INTO grade_weight_config(template_id,grade_id,weight_pct) VALUES(?,?,?)", (nid, w["grade_id"], w["weight_pct"]))
    audit(conn, user, "CLONE", "transcripts", f"Cloned template {t['code']} → #{nid}")
    conn.close()
    return {"id": nid}


@router.post("/api/transcripts/templates/{tid}")
async def template_update(request: Request, tid: int):
    user = user_of(request)
    if not (can_manage_transcripts(user) or is_academic_admin(user)):
        raise HTTPException(403, "Not allowed")
    body = await request.json()
    conn = db()
    t = conn.execute("SELECT * FROM transcript_templates WHERE id=?", (tid,)).fetchone()
    if not t:
        conn.close()
        raise HTTPException(404, "Template not found")
    conn.execute("""UPDATE transcript_templates SET name=?, description=?, schema_json=?, status=?, updated_at=datetime('now','localtime'),
        version=version+1 WHERE id=?""",
        (body.get("name", t["name"]), body.get("description", t["description"]),
         body.get("schema_json", t["schema_json"]), body.get("status", t["status"]), tid))
    if "weights" in body:
        conn.execute("DELETE FROM grade_weight_config WHERE template_id=?", (tid,))
        for w in body["weights"]:
            conn.execute("INSERT INTO grade_weight_config(template_id,grade_id,weight_pct) VALUES(?,?,?)",
                         (tid, conn.execute("SELECT id FROM grades WHERE level=?", (w["level"],)).fetchone()["id"], w["weight"]))
    audit(conn, user, "UPDATE", "transcripts", f"Updated template #{tid} ({body.get('name', t['name'])}) → v{t['version'] + 1}")
    conn.close()
    return {"ok": True}


# ================================ public verify + acceptance test ================================
@router.get("/api/transcripts/verify")
def transcript_verify_query(serial: str = ""):
    return _verify_impl(serial)


@router.get("/api/transcripts/verify/{serial:path}")
def transcript_verify_path(serial: str):
    return _verify_impl(serial)


def _verify_impl(serial: str):
    conn = db()
    issue = conn.execute("""SELECT ti.serial_no, ti.status, ti.issued_at, ti.copy_type, st.full_name
        FROM transcript_issues ti JOIN students st ON st.id=ti.student_id WHERE ti.serial_no=?""", (serial,)).fetchone()
    conn.close()
    if not issue:
        return {"valid": False, "serial_no": serial, "message": "No transcript found with this serial number."}
    valid = issue["status"] in ("Issued", "Attested")
    return {"valid": valid, "serial_no": issue["serial_no"], "name": issue["full_name"],
            "issue_date": (issue["issued_at"] or "")[:10], "copy_type": issue["copy_type"],
            "status": issue["status"],
            "message": "This transcript is valid." if valid else f"This transcript is not currently valid (status: {issue['status']})."}


@router.get("/api/transcripts/acceptance-test")
def run_acceptance_test(request: Request):
    return acceptance_test()
