"""
LearnX — Module A coverage reports & exports (Excel via openpyxl, PDF via weasyprint).
Reports: Pending Topics, Delay Report, Teacher-wise Progress, Term-end Coverage Certificate.
"""
import io
import json
import sqlite3
from datetime import date

DB = "/home/z/my-project/db/school.db"


def _conn():
    c = sqlite3.connect(DB)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA busy_timeout=8000")
    return c


def today():
    return date.today().isoformat()


def _rollup(c):
    """Per section-subject: planned/used periods, per-topic states."""
    out = []
    rows = c.execute("""
        SELECT cs.section_id, n.plan_id, n.id AS node_id, n.title, n.node_type, n.planned_periods,
               cs.planned_start, cs.planned_end, p.subject_id, g.level, g.name AS grade
        FROM coverage_schedules cs
        JOIN syllabus_nodes n ON n.id = cs.node_id
        JOIN syllabus_plans p ON p.id = n.plan_id
        JOIN grades g ON g.id = p.grade_id
        WHERE n.node_type = 'CHAPTER'
    """).fetchall()
    sec_name = {r["id"]: f'{r["grade"]}-{r["section"]}' for r in c.execute(
        "SELECT s.id, s.name AS section, g.name AS grade FROM sections s JOIN grades g ON g.id=s.grade_id")}
    sub_name = {r["id"]: r["name"] for r in c.execute("SELECT id, name FROM subjects")}
    tch = {(r["section_id"], r["subject_id"]): r["teacher"] for r in c.execute(
        """SELECT cs.section_id, cs.subject_id, t.full_name AS teacher FROM class_subjects cs
           LEFT JOIN teachers t ON t.id=cs.teacher_id""")}
    for r in rows:
        topics = c.execute("SELECT * FROM syllabus_nodes WHERE parent_id=? ORDER BY sequence_no", (r["node_id"],)).fetchall()
        logs = {t["id"]: c.execute(
            "SELECT COALESCE(SUM(periods_used),0) AS used, MAX(status) AS st FROM coverage_logs WHERE node_id=? AND section_id=?",
            (t["id"], r["section_id"])).fetchone() for t in topics}
        for t in topics:
            used = logs[t["id"]]["used"] or 0
            planned = t["planned_periods"] or 1
            status = "Completed" if used >= planned else ("Deferred" if logs[t["id"]]["st"] == "Deferred" else
                        ("Delayed" if r["planned_end"] < today() and used < planned else
                         ("In Progress" if used > 0 else "Not Started")))
            out.append({
                "grade": r["grade"], "level": r["level"], "section": sec_name.get(r["section_id"], ""),
                "section_id": r["section_id"], "subject": sub_name.get(r["subject_id"], ""),
                "chapter": r["title"], "topic": t["title"],
                "planned_start": r["planned_start"], "planned_end": r["planned_end"],
                "planned_periods": planned, "periods_used": used,
                "pct": round(used * 100.0 / planned, 1),
                "status": status,
                "teacher": tch.get((r["section_id"], r["subject_id"]), "—"),
            })
    return out


def report_rows(kind, filters=None):
    c = _conn()
    rows = _rollup(c)
    c.close()
    filters = filters or {}
    if filters.get("grade"):
        rows = [r for r in rows if r["level"] == int(filters["grade"])]
    if filters.get("subject"):
        rows = [r for r in rows if r["subject"] == filters["subject"]]
    if filters.get("status"):
        rows = [r for r in rows if r["status"] == filters["status"]]
    if kind == "pending":
        rows = [r for r in rows if r["status"] in ("Not Started", "In Progress", "Delayed")]
        rows.sort(key=lambda x: (x["planned_end"], x["grade"], x["subject"]))
    elif kind == "delay":
        rows = [r for r in rows if r["status"] in ("Delayed",)]
        rows.sort(key=lambda x: x["planned_end"])
    elif kind == "teacher":
        agg = {}
        for r in rows:
            k = r["teacher"]
            agg.setdefault(k, {"teacher": k, "subjects": set(), "planned": 0, "used": 0, "completed": 0, "total": 0, "delayed": 0})
            a = agg[k]
            a["subjects"].add(f'{r["grade"]}-{r["subject"]}')
            a["planned"] += r["planned_periods"]
            a["used"] += r["periods_used"]
            a["total"] += 1
            if r["status"] == "Completed":
                a["completed"] += 1
            if r["status"] == "Delayed":
                a["delayed"] += 1
        rows = [{"teacher": v["teacher"], "classes": ", ".join(sorted(v["subjects"])[:6]),
                 "topics": v["total"], "completed": v["completed"], "delayed": v["delayed"],
                 "pct": round(v["used"] * 100.0 / max(1, v["planned"]), 1)} for v in agg.values()]
        rows.sort(key=lambda x: -x["pct"])
    elif kind == "certificate":
        # per grade × subject summary (term-end coverage certificate data)
        agg = {}
        for r in rows:
            k = (r["grade"], r["subject"])
            agg.setdefault(k, {"grade": r["grade"], "subject": r["subject"], "planned": 0, "used": 0, "total": 0, "completed": 0, "delayed": 0})
            a = agg[k]
            a["planned"] += r["planned_periods"]
            a["used"] += r["periods_used"]
            a["total"] += 1
            if r["status"] == "Completed":
                a["completed"] += 1
            if r["status"] == "Delayed":
                a["delayed"] += 1
        rows = [{"grade": v["grade"], "subject": v["subject"], "topics": v["total"], "completed": v["completed"], "delayed": v["delayed"],
                 "pct": round(v["used"] * 100.0 / max(1, v["planned"]), 1)} for v in agg.values()]
        rows.sort(key=lambda x: (x["grade"], x["subject"]))
    return rows


TITLES = {
    "pending": "Pending Topics Report",
    "delay": "Coverage Delay Report",
    "teacher": "Teacher-wise Progress Report",
    "certificate": "Term-end Coverage Certificate",
}


def export_xlsx(kind, filters=None):
    import openpyxl
    from openpyxl.styles import Font, PatternFill
    rows = report_rows(kind, filters)
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = TITLES[kind][:31]
    head_fill = PatternFill("solid", fgColor="312E81")
    head_font = Font(color="FFFFFF", bold=True)
    cols = {
        "pending": ["Grade", "Section", "Subject", "Chapter", "Topic", "Planned start", "Planned end", "Periods (used/planned)", "%", "Status", "Teacher"],
        "delay": ["Grade", "Section", "Subject", "Chapter", "Topic", "Planned end", "Periods used", "Periods planned", "Teacher"],
        "teacher": ["Teacher", "Classes", "Topics", "Completed", "Delayed", "Coverage %"],
        "certificate": ["Grade", "Subject", "Topics", "Completed", "Delayed", "Coverage %"],
    }[kind]
    ws.append([TITLES[kind] + f" — generated {today()}"])
    ws["A1"].font = Font(bold=True, size=13)
    ws.append(cols)
    for i in range(1, len(cols) + 1):
        cell = ws.cell(row=2, column=i)
        cell.fill = head_fill
        cell.font = head_font
    for r in rows:
        if kind == "pending":
            ws.append([r["grade"], r["section"], r["subject"], r["chapter"], r["topic"], r["planned_start"], r["planned_end"],
                       f'{r["periods_used"]}/{r["planned_periods"]}', r["pct"], r["status"], r["teacher"]])
        elif kind == "delay":
            ws.append([r["grade"], r["section"], r["subject"], r["chapter"], r["topic"], r["planned_end"], r["periods_used"], r["planned_periods"], r["teacher"]])
        elif kind == "teacher":
            ws.append([r["teacher"], r["classes"], r["topics"], r["completed"], r["delayed"], r["pct"]])
        else:
            ws.append([r["grade"], r["subject"], r["topics"], r["completed"], r["delayed"], r["pct"]])
    for col in ws.columns:
        ws.column_dimensions[col[0].column_letter].width = 16
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue(), f"coverage-{kind}-{today()}.xlsx"


def export_pdf(kind, filters=None):
    rows = report_rows(kind, filters)
    if kind in ("pending", "delay"):
        head = "<tr><th>Grade</th><th>Section</th><th>Subject</th><th>Chapter</th><th>Topic</th><th>Planned end</th><th>Periods</th><th>Status</th><th>Teacher</th></tr>"
        body = "".join(
            f"<tr><td>{r['grade']}</td><td>{r['section']}</td><td>{r['subject']}</td><td>{r['chapter']}</td>"
            f"<td>{r['topic']}</td><td>{r['planned_end']}</td><td>{r['periods_used']}/{r['planned_periods']}</td>"
            f"<td>{r['status']}</td><td>{r['teacher']}</td></tr>" for r in rows)
    elif kind == "teacher":
        head = "<tr><th>Teacher</th><th>Classes</th><th>Topics</th><th>Completed</th><th>Delayed</th><th>Coverage %</th></tr>"
        body = "".join(f"<tr><td>{r['teacher']}</td><td>{r['classes']}</td><td>{r['topics']}</td><td>{r['completed']}</td><td>{r['delayed']}</td><td>{r['pct']}%</td></tr>" for r in rows)
    else:
        head = "<tr><th>Grade</th><th>Subject</th><th>Topics</th><th>Completed</th><th>Delayed</th><th>Coverage %</th></tr>"
        body = "".join(f"<tr><td>{r['grade']}</td><td>{r['subject']}</td><td>{r['topics']}</td><td>{r['completed']}</td><td>{r['delayed']}</td><td>{r['pct']}%</td></tr>" for r in rows)
    html = f"""<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
@page {{ size: A4 landscape; margin: 12mm; @bottom-right {{ content: "Page " counter(page) " of " counter(pages); font-size: 8pt; color:#666; }} }}
body {{ font-family: DejaVu Sans, sans-serif; font-size: 8.5pt; }}
h1 {{ font-size: 14pt; margin: 0 0 2pt 0; }}
.sub {{ color: #555; font-size: 9pt; margin-bottom: 8pt; }}
table {{ width: 100%; border-collapse: collapse; }}
th, td {{ border: 0.5pt solid #999; padding: 2.5pt 4pt; text-align: left; }}
th {{ background: #312E81; color: white; font-size: 8pt; }}
tr:nth-child(even) td {{ background: #f6f6fb; }}
</style></head><body>
<h1>{TITLES[kind]}</h1>
<div class="sub">Silver Oak High School · Academic year 2026-27 · generated {today()}</div>
<table>{head}{body}</table>
</body></html>"""
    from weasyprint import HTML
    return HTML(string=html).write_pdf(), f"coverage-{kind}-{today()}.pdf"
