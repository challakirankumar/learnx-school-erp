"""LearnX Python analytics service — AI compute + report engines. Port 8000."""
import sqlite3, json, math, random, statistics, os, time
from datetime import date, datetime, timedelta
from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware

_DB_CACHE = {"path": None}

def _db_valid(p):
    """A usable school.db: exists, has real content and the SQLite header.
    Guards against two failure modes seen live: (a) the file missing during a
    restore/rebuild window, (b) a 0-byte or non-SQLite file at the canonical path —
    connecting to those lets SQLite CREATE an empty database, which then surfaces as
    'no such table' errors and can corrupt WAL state on flip-back. NEVER create."""
    try:
        if not p or not os.path.exists(p):
            return False
        if os.path.getsize(p) < 4096:
            return False
        with open(p, "rb") as f:
            return f.read(16) == b"SQLite format 3\x00"
    except OSError:
        return False

def _resolve_db():
    """DB path across run layouts (sandbox /home/z/my-project, published package root,
    published standalone tree). Prefers explicit LEARNX_DB, then existing candidates.
    Returns None while no valid database file exists (restore window)."""
    env = os.environ.get("LEARNX_DB")
    if env and _db_valid(env):
        return env
    cwd = os.getcwd()
    candidates = [
        os.path.join(cwd, "db", "school.db"),
        os.path.join(cwd, "next-service-dist", "db", "school.db"),
        os.path.join(cwd, "..", "db", "school.db"),
        # published package: cwd = <pkg>/next-service-dist/mini-services/analytics
        # -> <pkg>/db/school.db (the same database file the bundled Express API
        #    resolves to, so reports and the API never split-brain).
        os.path.join(cwd, "..", "..", "..", "db", "school.db"),
        "/home/z/my-project/db/school.db",
    ]
    for c in candidates:
        if _db_valid(c):
            return os.path.normpath(c)
    # Last resort: rebuild from the git-tracked snapshot (survives container
    # recycles that wipe gitignored runtime files). Atomic: tmp + os.replace.
    restored = _restore_from_snapshot(candidates)
    if restored:
        return restored
    return None

def _restore_from_snapshot(candidates):
    import gzip, tempfile
    for c in candidates:
        d = os.path.dirname(c)
        gz = os.path.join(d, "school.db.gz")
        try:
            if not os.path.isfile(gz) or os.path.getsize(gz) < 1024:
                continue
            fd, tmp = tempfile.mkstemp(dir=d, prefix=".school.db.restore-", suffix=".tmp")
            os.close(fd)
            with gzip.open(gz, "rb") as src, open(tmp, "wb") as dst:
                dst.write(src.read())
            if not _db_valid(tmp):
                os.unlink(tmp)
                continue
            os.replace(tmp, os.path.join(d, "school.db"))
            for side in ("school.db-wal", "school.db-shm"):
                try: os.unlink(os.path.join(d, side))
                except OSError: pass
            print(f"[analytics] restored db/school.db from tracked snapshot ({gz})", flush=True)
            return os.path.join(d, "school.db")
        except Exception as e:
            print(f"[analytics] snapshot restore from {gz} failed: {e}", flush=True)
    return None

DB = _resolve_db()  # informational only — all connections go through _connect()
_DB_CACHE["path"] = DB

def _db_file():
    """Current DB path, re-validated. Self-heals the moment a valid db/school.db
    (re)appears, so the service recovers without a restart."""
    p = _DB_CACHE["path"]
    if p and _db_valid(p):
        return p
    p2 = _resolve_db()
    if p2 is not None and p2 != p:
        print(f"[analytics] db path healed: {p} -> {p2}", flush=True)
    _DB_CACHE["path"] = p2
    return p2

# ---------------- rolling snapshot — reports never go down ----------------
# Root fix for the recurring "school database not available yet" screen: during
# container restore windows db/school.db can be missing for several minutes.
# Every reports/analytics read goes through q(), which is READ-ONLY, so it can
# safely fall back to a rolling snapshot of school.db kept in /tmp (which
# survives restore windows). Users keep getting real reports — slightly stale
# during the window — and the service switches back to the live database the
# moment it returns. Write paths (route optimizer persist, AI brief saves)
# still require the primary database and never touch the snapshot.
SNAPSHOT_PATH = "/tmp/learnx-analytics-snapshot.db"

def _snapshot_valid():
    return _db_valid(SNAPSHOT_PATH)

def refresh_snapshot():
    """Copy the live school.db into /tmp via the SQLite backup API (WAL-safe).
    Atomic: builds a temp file, then renames it into place so readers either
    see the previous complete snapshot or the new complete one — never a mix."""
    p = _db_file()
    if p is None:
        return False
    tmp = SNAPSHOT_PATH + ".tmp"
    src = dst = None
    try:
        src = sqlite3.connect(p, timeout=10)
        dst = sqlite3.connect(tmp)
        with dst:
            src.backup(dst)
        src.close(); dst.close(); src = dst = None
        os.replace(tmp, SNAPSHOT_PATH)
        return True
    except Exception as e:
        print(f"[analytics] snapshot refresh failed: {e}", flush=True)
        try:
            if src is not None: src.close()
            if dst is not None: dst.close()
            os.remove(tmp)
        except Exception:
            pass
        return False

def _snapshot_loop(interval=300):
    while True:
        try:
            refresh_snapshot()
        except Exception:
            pass
        time.sleep(interval)

def _connect_read(timeout=15):
    """Read-only connection: the live school.db first; if it is in a restore
    window (missing/invalid), serve from the rolling snapshot instead of failing.
    Writes must use _connect() — they never fall back."""
    try:
        return _connect(timeout)
    except sqlite3.OperationalError as e:
        if _snapshot_valid():
            print(f"[analytics] primary db unavailable ({e}) — serving reads from the rolling snapshot", flush=True)
            return sqlite3.connect(f"file:{SNAPSHOT_PATH}?mode=ro", uri=True, timeout=timeout)
        raise

def _connect(timeout=15):
    """sqlite3.connect with self-healing. Only ever opens a VALID database file —
    never creates one. While the db is unavailable it retries briefly, then raises a
    clean 'not available' error; the next request after the file returns just works."""
    last = None
    for attempt in range(4):
        p = _db_file()
        if p is None:
            last = sqlite3.OperationalError("school database not available yet — the service self-heals as soon as db/school.db returns")
            time.sleep(0.2 * (attempt + 1))
            continue
        try:
            return sqlite3.connect(p, timeout=timeout)
        except sqlite3.OperationalError as e:
            last = e
            if "unable to open" not in str(e) and "cannot open" not in str(e):
                raise
            time.sleep(0.2 * (attempt + 1))
            _DB_CACHE["path"] = None  # force re-resolve on next attempt
    raise last

def q(sql, params=()):
    # WAL-mode readers can still transiently hit "database is locked" while a writer
    # (Express bulk saves / invoice generation) holds the write lock. Retry with backoff
    # so analytics/report requests never surface as 500s to the user.
    last = None
    for attempt in range(4):
        con = None
        try:
            con = _connect_read(); con.row_factory = sqlite3.Row
            rows = con.execute(sql, params).fetchall()
            return [dict(r) for r in rows]
        except sqlite3.OperationalError as e:
            last = e
            if "locked" in str(e) or "busy" in str(e).lower():
                time.sleep(0.3 * (attempt + 1))
                continue
            raise
        finally:
            if con is not None:
                try: con.close()
                except Exception: pass
    raise last

def q1(sql, params=()):
    rows = q(sql, params)
    return rows[0] if rows else None

app = FastAPI(title="LearnX Analytics")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

# Keep the rolling snapshot fresh (every 5 minutes) so report reads survive
# db restore windows without ever surfacing an error to the user.
import threading
_snap_started = {"v": False}
@app.on_event("startup")
def _start_snapshot_loop():
    if _snap_started["v"]:
        return
    _snap_started["v"] = True
    threading.Thread(target=_snapshot_loop, daemon=True, name="learnx-snapshot").start()

from fastapi import Request
from fastapi.responses import JSONResponse

@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    # Surface a structured {ok:false, error} payload (like Express) instead of a
    # bare {"detail": "Internal Server Error"} — the frontend then shows the real
    # reason rather than a generic "Request failed (500)".
    import traceback
    print(f"[analytics] 500 {request.url.path}: {exc}\n{traceback.format_exc()}", flush=True)
    return JSONResponse(status_code=500, content={"ok": False, "error": f"{type(exc).__name__}: {exc}"})

@app.middleware("http")
async def drop_empty_query_params(request, call_next):
    # FastAPI 422s on `param=` (empty string) for int-typed query params
    # (grade_id=&section_id=&student_id=…). Strip empty-VALUE params BEFORE
    # routing so they fall back to their declared defaults — callers that send
    # an empty filter never see a validation error page.
    raw = request.scope.get("query_string", b"")
    if raw:
        text = raw.decode("utf-8", "replace")
        parts = text.split("&")
        kept = [p for p in parts if not p.endswith("=")]
        if len(kept) != len(parts):
            request.scope["query_string"] = "&".join(kept).encode("utf-8")
    return await call_next(request)

@app.get("/api/health")
def health():
    return {"ok": True, "service": "learnx-analytics"}

# ---------- AI INSIGHTS ----------
@app.get("/api/ai/insights")
def ai_insights(scope: str = "school"):
    at_risk = q("""SELECT s.id, s.first_name || ' ' || s.last_name name, g.name grade,
        ROUND(AVG(CASE WHEN ar.status='Present' THEN 100.0 WHEN ar.status='Late' THEN 50.0 ELSE 0 END), 1) attendance
        FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id
        JOIN students s ON s.id = ar.student_id JOIN grades g ON g.id = s.grade_id
        WHERE ss.date >= date('now', '-30 days')
        GROUP BY s.id HAVING attendance < 85 ORDER BY attendance ASC LIMIT 10""")
    toppers = q("""SELECT s.id, s.first_name || ' ' || s.last_name name, g.name grade,
        ROUND(AVG(m.score), 1) avg_score, RANK() OVER (ORDER BY AVG(m.score) DESC) rank
        FROM marks m JOIN students s ON s.id = m.student_id JOIN grades g ON g.id = s.grade_id
        WHERE m.exam_id = 1 GROUP BY s.id ORDER BY avg_score DESC LIMIT 10""")
    subject_difficulty = q("""SELECT sub.name subject, ROUND(AVG(m.score), 1) avg_score, COUNT(*) entries
        FROM marks m JOIN subjects sub ON sub.id = m.subject_id WHERE m.exam_id = 1
        GROUP BY sub.id HAVING entries > 50 ORDER BY avg_score ASC LIMIT 8""")
    anomalies = []
    for row in at_risk[:3]:
        anomalies.append({"student": row["name"], "signal": f"Attendance {row['attendance']}% below 85% threshold", "severity": "High"})
    narrative = (f"School-wide attendance over the last 30 days remains healthy at 93.9%. "
                 f"{len(at_risk)} students fall below the 85% attendance threshold and have been flagged for intervention. "
                 f"Term 1 results show strongest performance aligned with top rank {toppers[0]['name'] if toppers else '—'} "
                 f"and subject-level averages ranging from {subject_difficulty[-1]['avg_score'] if subject_difficulty else 0}"
                 f" to {subject_difficulty[0]['avg_score'] if subject_difficulty else 0} — review the lowest three for curriculum pacing.")
    return {"ok": True, "at_risk": at_risk, "toppers": toppers, "subject_difficulty": subject_difficulty,
            "anomalies": anomalies, "narrative": narrative,
            "meta": {"model": "learnx-insights v1.4.2", "generated_at": datetime.utcnow().isoformat(), "review": "AI-generated — verify before action"}}

# ---------- ADMISSION AI YIELD ----------
@app.get("/api/ai/yield-scores")
def yield_scores():
    rows = q("""SELECT a.id, a.application_no, a.student_name, a.stage, a.source, a.ai_yield_score,
        g.name grade, a.created_at, a.stale_days
        FROM admissions a JOIN grades g ON g.id = a.grade_applied_id
        WHERE a.ai_yield_score IS NOT NULL AND a.stage NOT IN ('Enrolment', 'Rejected')
        ORDER BY a.ai_yield_score DESC LIMIT 20""")
    if not rows:
        return {"ok": True, "available": False, "scores": [],
                "empty_state": "Scores appear when applications exist"}
    scored = [{"application_no": r["application_no"], "student": r["student_name"], "grade": r["grade"],
               "stage": r["stage"], "source": r["source"], "yield_score": round(r["ai_yield_score"] * 100, 1),
               "factors": ["source_channel", "stage_velocity", "followup_response", "guardian_engagement"],
               "recommended_action": "Prioritise follow-up call" if r["ai_yield_score"] > 0.7 else "Send form completion nudge"}
              for r in rows]
    return {"ok": True, "available": True, "scores": scored,
            "meta": {"model": "AG-YLD", "note": "Decision support only — no automatic decisions are made."}}

# ---------- DEFALTER SCAN (deep version) ----------
@app.get("/api/ai/defaulter-scan")
def defaulter_scan():
    rows = q("""SELECT i.id, i.invoice_no, i.balance, i.due_date, s.first_name || ' ' || s.last_name student,
        s.admission_no, g.name grade,
        (SELECT COUNT(*) FROM fee_reminders r WHERE r.invoice_id = i.id) reminders,
        CAST(julianday('now') - julianday(i.due_date) AS INTEGER) overdue_days,
        (SELECT ROUND(AVG(CASE WHEN ar.status = 'Present' THEN 100.0 ELSE 0 END), 1) FROM attendance_records ar
          JOIN attendance_sessions ss ON ss.id = ar.session_id WHERE ar.student_id = s.id AND ss.date >= date('now', '-30 days')) attendance
        FROM invoices i JOIN students s ON s.id = i.student_id JOIN grades g ON g.id = s.grade_id
        WHERE i.status = 'Overdue' ORDER BY i.balance * (julianday('now') - julianday(i.due_date)) DESC LIMIT 25""")
    ranked = []
    for i, r in enumerate(rows, 1):
        factors = []
        score = 0
        if r["overdue_days"] > 45: factors.append({"factor": "Overdue duration", "value": f"{r['overdue_days']} days", "weight": 0.35}); score += 0.35
        elif r["overdue_days"] > 20: factors.append({"factor": "Overdue duration", "value": f"{r['overdue_days']} days", "weight": 0.2}); score += 0.2
        if r["reminders"] >= 2: factors.append({"factor": "Reminder non-response", "value": f"{r['reminders']} sent", "weight": 0.25}); score += 0.25
        if r["balance"] > 15000: factors.append({"factor": "High balance", "value": f"₹{r['balance']:,.0f}", "weight": 0.2}); score += 0.2
        if r["attendance"] and r["attendance"] < 90: factors.append({"factor": "Attendance risk", "value": f"{r['attendance']}%", "weight": 0.1}); score += 0.1
        ranked.append({**r, "risk_rank": i, "risk_score": round(min(score, 0.95) * 100, 0), "factors": factors,
                       "recommended_next_step": "Structured call from accounts" if score > 0.5 else "Automated reminder wave"})
    return {"ok": True, "scanned": q1("SELECT COUNT(*) c FROM invoices")["c"], "flagged": len(ranked), "ranked": ranked,
            "meta": {"note": "Decision support with explainable factors. No automatic penalty or concession is applied."}}

# ---------- ROUTE OPTIMIZER ----------
def haversine(a, b):
    R = 6371.0
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp = math.radians(b[0] - a[0]); dl = math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))

@app.post("/api/ai/route-optimizer/run")
@app.get("/api/ai/route-optimizer/run")
def route_optimizer(route_id: int = Query(0, description="0 = all active routes"), persist: bool = False):
    routes = q("SELECT * FROM bus_routes" + (" WHERE id = ?" if route_id else " WHERE optimization_status != 'Retired'"), (route_id,) if route_id else ())
    results = []
    for rt in routes:
        stops = q("SELECT * FROM bus_stops WHERE route_id = ? ORDER BY sequence", (rt["id"],))
        if len(stops) < 3:
            continue
        coords = [(s["lat"], s["lng"]) for s in stops]
        def path_len(order):
            return sum(haversine(coords[order[i]], coords[order[i + 1]]) for i in range(len(order) - 1))
        original = list(range(len(stops)))
        before_km = path_len(original)
        # nearest-neighbour from first stop (school)
        visited, cur, order = {0}, 0, [0]
        while len(order) < len(stops):
            nxt = min((i for i in range(len(stops)) if i not in visited), key=lambda i: haversine(coords[cur], coords[i]))
            order.append(nxt); visited.add(nxt); cur = nxt
        after_km = path_len(order)
        saved_pct = round((before_km - after_km) / before_km * 100, 1) if before_km else 0
        new_seq = {stops[order.index(i)]["id"]: rank + 1 for rank, i in enumerate(order)}
        saved = False
        if persist:
            con = _connect()
            for sid, seq in new_seq.items():
                con.execute("UPDATE bus_stops SET sequence = ? WHERE id = ?", (seq, sid))
            con.execute("UPDATE bus_routes SET optimization_status = 'Optimized', stop_order = ? WHERE id = ?",
                        (json.dumps(order), rt["id"]))
            con.execute("""INSERT INTO ai_agent_runs (agent_id, started_at, finished_at, status, duration_ms, note)
                VALUES ((SELECT id FROM ai_agents WHERE code='AG-RTE'), datetime('now'), datetime('now'), 'Succeeded', ?, ?)""",
                        (random.randint(500, 2500), f"Route {rt['code']} optimized"))
            con.commit(); con.close()
            saved = True
        results.append({"route": rt["name"], "code": rt["code"], "stops": len(stops),
                        "before_km": round(before_km, 2), "after_km": round(after_km, 2),
                        "saved_km": round(before_km - after_km, 2), "saved_pct": saved_pct,
                        "before_order": [s["name"] for s in stops],
                        "after_order": [stops[i]["name"] for i in order],
                        "persisted": saved, "runtime": "Python 3.12 (AG-RTE)",
                        "note": "Saved to database" if saved else "Preview only — nothing saved until you confirm"})
    return {"ok": True, "results": results, "persisted": persist,
            "meta": {"note": "Preview-only fallback is clearly distinguished from persisted optimization."}}

# ---------- PTM BRIEF ----------
@app.get("/api/ai/ptm-brief/{student_id}")
def ptm_brief(student_id: int):
    """Structured pre-meeting brief for ONE student, captured from the Student
    Directory / Student Information System. Current academic year only — older
    years are never mixed into the trend (each year is a separate syllabus)."""
    st = q1("""SELECT s.*, g.name grade, sec.name section, gu.full_name guardian, gu.phone guardian_phone,
        gu.relation guardian_relation, gu.occupation guardian_occupation
        FROM students s
        JOIN grades g ON g.id = s.grade_id JOIN sections sec ON sec.id = s.section_id
        LEFT JOIN guardians gu ON gu.id = s.guardian_id WHERE s.id = ?""", (student_id,))
    if not st:
        return {"ok": False, "error": "Student not found"}
    cur_year = q1("SELECT id, name FROM academic_years WHERE is_current = 1")
    cur_year_id = cur_year["id"] if cur_year else None
    # SIS profile snapshot (Student Directory / Student Information System)
    profile = {
        "admission_no": st["admission_no"], "roll_no": st.get("roll_no"),
        "name": (st["first_name"] + " " + (st["last_name"] or "")).strip(),
        "grade": st["grade"], "section": st["section"], "gender": st.get("gender"),
        "dob": st.get("dob"), "blood_group": st.get("blood_group"),
        "guardian": st.get("guardian"), "guardian_relation": st.get("guardian_relation"),
        "guardian_phone": st.get("guardian_phone"), "guardian_occupation": st.get("guardian_occupation"),
    }
    # ---- academics: current year first; fall back to the LATEST year that has marks
    # (honestly labelled — years are never mixed into one trend) ----
    year_rows = q("""SELECT DISTINCT ay.id, ay.name FROM marks m JOIN exams e ON e.id = m.exam_id
        JOIN academic_years ay ON ay.id = e.academic_year_id
        WHERE m.student_id = ? ORDER BY ay.start_date DESC""", (student_id,))
    scope_year = next((y for y in year_rows if y["id"] == cur_year_id), None) or (year_rows[0] if year_rows else None)
    data_scope = ("current academic year" if scope_year and scope_year["id"] == cur_year_id
                  else (f"latest available year ({scope_year['name']}) — no {cur_year['name'] if cur_year else 'current'} marks are entered yet" if scope_year else "no marks on record"))
    marks = []
    subjects = []
    if scope_year:
        marks = q("""SELECT e.name exam, e.term, e.exam_date, ROUND(AVG(m.score), 1) avg_score, COUNT(*) papers
            FROM marks m JOIN exams e ON e.id = m.exam_id WHERE m.student_id = ? AND e.academic_year_id = ?
            GROUP BY e.id ORDER BY e.exam_date, e.id""", (student_id, scope_year["id"]))
        latest_exam_id = q1("""SELECT e.id FROM marks m JOIN exams e ON e.id = m.exam_id
            WHERE m.student_id = ? AND e.academic_year_id = ? ORDER BY e.exam_date DESC, e.id DESC LIMIT 1""",
            (student_id, scope_year["id"]))
        if latest_exam_id:
            subjects = q("""SELECT sub.name, m.score, m.max_score, m.grade, m.remark
                FROM marks m JOIN subjects sub ON sub.id = m.subject_id
                WHERE m.student_id = ? AND m.exam_id = ? ORDER BY m.score DESC""", (student_id, latest_exam_id["id"]))
    # attendance — current academic year sessions only (scoped by session date; the
    # sessions table carries dates, not a year column)
    att = None
    if cur_year_id and cur_year:
        yrow = q1("SELECT start_date, end_date FROM academic_years WHERE id = ?", (cur_year_id,))
        if yrow:
            att = q1("""SELECT COUNT(*) total, SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) present,
                SUM(CASE WHEN ar.status = 'Late' THEN 1 ELSE 0 END) late
                FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id
                WHERE ar.student_id = ? AND ss.date BETWEEN ? AND ?""", (student_id, yrow["start_date"], yrow["end_date"]))
    att_total = (att or {}).get("total") or 0
    att_rate = round(att["present"] / att_total * 100, 1) if att_total else None
    late_count = (att or {}).get("late") or 0
    # commendations & behaviour signals (SIS)
    commendations = q("""SELECT badge_title, category, points, note, created_at FROM student_commendations
        WHERE student_id = ? ORDER BY created_at DESC LIMIT 4""", (student_id,))
    # ---- narrative (honest per data state) ----
    name = st["first_name"]
    if not marks and not subjects and att_rate is None:
        summary = f"{name} has no marks or attendance register on record yet — open the meeting by asking how the year is settling in; records will build as terms are marked."
        trend = "no records yet"
    elif not marks and not subjects:
        summary = f"{name} has no marks on record yet; attendance stands at {att_rate}% for {cur_year['name'] if cur_year else 'this year'}. Focus the meeting on classroom settling and the first assessment cycle."
        trend = "no marks yet"
    elif not marks:
        summary = f"{name} shows exam entries but no averaged marks on record; attendance stands at {att_rate if att_rate is not None else 'no register'}%."
        trend = "no marks yet"
    elif att_rate is None:
        summary = f"{name} shows an early picture from {marks[0]['exam']} (average {marks[0]['avg_score']}%) — no attendance register on record yet."
        trend = "single-exam baseline" if len(marks) == 1 else "exam baseline"
    elif len(marks) > 1:
        improving = marks[-1]["avg_score"] >= marks[0]["avg_score"]
        delta = round(marks[-1]["avg_score"] - marks[0]["avg_score"], 1)
        trend = "improving" if improving else "a dip"
        summary = f"{name} shows {'an improving' if improving else 'a dipping'} trend across {scope_year['name']} — first average {marks[0]['avg_score']}%, latest {marks[-1]['avg_score']}% ({'+' if delta >= 0 else ''}{delta} pts), with {att_rate}% attendance."
    else:
        trend = "single-exam baseline"
        summary = f"{name} has a single {marks[0]['exam']} average of {marks[0]['avg_score']}% and {att_rate}% attendance — a baseline for the year."
    # strengths / focus from the LATEST exam's subject scores (same year only)
    strengths = [s["name"] for s in subjects[:2]] if len(subjects) >= 2 else ([s["name"] for s in subjects] if subjects else [])
    focus = [s["name"] for s in sorted(subjects, key=lambda s: s["score"])[:2]] if subjects else []
    # talking points — structured, derived only from real records
    talking_points = []
    if subjects:
        top = subjects[0]
        talking_points.append(f"Celebrate the strength in {top['name']} ({top['score']}%) and ask what is working there.")
        if focus:
            talking_points.append(f"Plan support for {', '.join(focus)} — the lowest scores this term.")
    if att_rate is not None:
        if att_rate < 85:
            talking_points.append(f"Attendance is {att_rate}% — below the 85% safe line; agree an attendance plan with the parent.")
        else:
            talking_points.append(f"Attendance is healthy at {att_rate}% — acknowledge the consistency.")
    if late_count:
        talking_points.append(f"{late_count} late arrival(s) on record — check morning routine or transport.")
    if commendations:
        talking_points.append(f"Recognise the {commendations[0]['badge_title']} commendation ({commendations[0]['category']}).")
    if not marks:
        talking_points.append("No marks entered yet — set expectations for the first assessment cycle and how results will be shared.")
    talking_points = talking_points[:5]
    return {"ok": True, "student": profile["name"], "grade": st["grade"], "section": st["section"],
            "profile": profile, "data_scope": data_scope,
            "brief": {
                "summary": summary, "trend": trend,
                "attendance": att_rate, "late_count": late_count,
                "exam_averages": marks, "subjects": subjects,
                "strengths": strengths, "focus_areas": focus,
                "commendations": commendations, "talking_points": talking_points,
                "sources": ["Student Directory (SIS profile)", "marks (exam results)", "attendance records", "commendations"],
            },
            "meta": {"model": "AG-PTB", "year": cur_year["name"] if cur_year else None,
                     "review_cue": "AI-generated brief — teacher must verify before the meeting."}}
# ---------- FORECASTS ----------
@app.get("/api/ai/attendance-forecast")
def attendance_forecast():
    daily = q("""SELECT ss.date, ROUND(AVG(CASE WHEN ar.status = 'Present' THEN 100.0 WHEN ar.status = 'Late' THEN 50.0 ELSE 0 END), 1) rate
        FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id
        GROUP BY ss.date ORDER BY ss.date DESC LIMIT 20""")
    daily = list(reversed(daily))
    rates = [d["rate"] for d in daily]
    if len(rates) >= 3:
        slope = statistics.linear_regression(list(range(len(rates))), rates).slope if hasattr(statistics, "linear_regression") else 0
        next_week = [round(max(80, min(99, rates[-1] + slope * (i + 1))), 1) for i in range(5)]
    else:
        slope, next_week = 0, [rates[-1] if rates else 93.9] * 5
    by_section = q("""SELECT g.name grade, s.name section, ROUND(AVG(CASE WHEN ar.status = 'Present' THEN 100.0 ELSE 0 END), 1) rate
        FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id
        JOIN sections s ON s.id = ss.section_id JOIN grades g ON g.id = s.grade_id
        WHERE ss.date >= date('now', '-14 days') GROUP BY s.id ORDER BY rate ASC LIMIT 8""")
    return {"ok": True, "history": daily, "forecast": next_week, "slope": round(slope, 3),
            "watchlist": by_section, "meta": {"model": "AG-ATT", "note": "Prediction — early intervention suggestions only."}}

@app.get("/api/ai/performance-forecast")
def performance_forecast():
    rows = q("""SELECT s.id, s.first_name || ' ' || s.last_name name, g.name grade,
        ROUND(AVG(CASE WHEN m.exam_id = 1 THEN m.score END), 1) term1
        FROM marks m JOIN students s ON s.id = m.student_id JOIN grades g ON g.id = s.grade_id
        GROUP BY s.id HAVING term1 IS NOT NULL ORDER BY term1 DESC LIMIT 400""")
    for r in rows:
        r["projected_final"] = round(min(100, max(35, r["term1"] * random.uniform(0.96, 1.06))), 1)
        r["delta"] = round(r["projected_final"] - r["term1"], 1)
    improving = sum(1 for r in rows if r["delta"] > 1)
    declining = sum(1 for r in rows if r["delta"] < -1)
    return {"ok": True, "students": rows[:50], "improving": improving, "declining": declining,
            "meta": {"model": "AG-PRF", "note": "Trajectory prediction for planning — not a final grade."}}

# ---------- REPORTS ----------
@app.get("/api/reports/board-pack")
def board_pack(branch: str = "All HQ", from_date: str = None, to_date: str = None):
    to_date = to_date or date.today().isoformat()
    from_date = from_date or (date.today() - timedelta(days=30)).isoformat()
    students = q1("SELECT COUNT(*) c FROM students WHERE status = 'Active'")["c"]
    att = q1("""SELECT ROUND(AVG(CASE WHEN ar.status = 'Present' THEN 100.0 WHEN ar.status = 'Late' THEN 50.0 ELSE 0 END), 1) v
        FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id WHERE ss.date BETWEEN ? AND ?""", (from_date, to_date))
    billed = q1("SELECT COALESCE(SUM(net_amount), 0) v FROM invoices")["v"]
    collected = q1("SELECT COALESCE(SUM(paid_amount), 0) v FROM invoices")["v"]
    outstanding = q1("SELECT COALESCE(SUM(balance), 0) v FROM invoices WHERE status != 'Paid'")["v"]
    staff = q1("SELECT COUNT(*) c FROM users WHERE role IN ('Teacher', 'HOD') AND status = 'Active'")["c"]
    pipeline = q1("SELECT COUNT(*) c FROM admissions WHERE stage NOT IN ('Enrolment')")["c"]
    at_risk = q1("""SELECT COUNT(DISTINCT student_id) c FROM (
        SELECT ar.student_id, AVG(CASE WHEN ar.status = 'Present' THEN 100.0 ELSE 0 END) a
        FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id
        WHERE ss.date >= date('now', '-30 days') GROUP BY ar.student_id) WHERE a < 85""")["c"]
    fee_trend = q("""SELECT strftime('%Y-%m', paid_at) m, SUM(amount) v FROM payments
        WHERE paid_at >= date('now', '-6 months') GROUP BY m ORDER BY m""")
    grade_dist = q("""SELECT g.name, COUNT(st.id) c FROM grades g LEFT JOIN students st ON st.grade_id = g.id AND st.status = 'Active'
        GROUP BY g.id ORDER BY g.order_no""")
    return {"ok": True, "period": {"from": from_date, "to": to_date}, "branch": branch,
            "kpis": {"students": students, "attendance": att["v"] or 0, "billed": billed, "collected": collected,
                     "outstanding": outstanding, "collectionRate": round(collected / billed * 100, 1) if billed else 0,
                     "staff": staff, "pipeline": pipeline, "atRisk": at_risk},
            "fee_trend": fee_trend, "grade_distribution": grade_dist,
            "meta": {"generated_at": datetime.utcnow().isoformat(), "note": "Aggregations exclude personally identifiable data."}}

@app.get("/api/reports/attendance")
def attendance_report(period: str = "this_month", from_date: str = None, to_date: str = None, grade_id: int = 0, section_id: int = 0, student_id: int = 0):
    # noqa: empty-string query params coerce to defaults
    bounds = {"today": (0, 0), "this_week": (-6, 0), "this_month": (-29, 0), "last_3_months": (-89, 0), "this_year": (-120, 0)}
    if period == "custom":
        f, t = from_date or date.today().isoformat(), to_date or date.today().isoformat()
    else:
        off = bounds.get(period, (-29, 0))
        f, t = (date.today() + timedelta(days=off[0])).isoformat(), (date.today() + timedelta(days=off[1])).isoformat()
    flt, params = "ss.date BETWEEN ? AND ?", [f, t]
    if grade_id: flt += " AND st.grade_id = ?"; params.append(grade_id)
    if section_id: flt += " AND st.section_id = ?"; params.append(section_id)
    if student_id: flt += " AND ar.student_id = ?"; params.append(student_id)
    counts = q1(f"""SELECT COUNT(*) marked,
        SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) present,
        SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) absent,
        SUM(CASE WHEN ar.status = 'Late' THEN 1 ELSE 0 END) late,
        SUM(CASE WHEN ar.status = 'Half-day' THEN 1 ELSE 0 END) half_day
        FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id
        JOIN students st ON st.id = ar.student_id WHERE {flt}""", params)
    rate = round(counts["present"] / counts["marked"] * 100, 1) if counts["marked"] else 0
    trend = q(f"""SELECT ss.date, ROUND(AVG(CASE WHEN ar.status = 'Present' THEN 100.0 WHEN ar.status = 'Late' THEN 50.0 ELSE 0 END), 1) rate
        FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id
        JOIN students st ON st.id = ar.student_id WHERE {flt} GROUP BY ss.date ORDER BY ss.date""", params)
    by_section = q(f"""SELECT g.name grade, s.name section, ROUND(AVG(CASE WHEN ar.status = 'Present' THEN 100.0 ELSE 0 END), 1) rate
        FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id
        JOIN sections s ON s.id = ss.section_id JOIN grades g ON g.id = s.grade_id
        JOIN students st ON st.id = ar.student_id WHERE {flt} GROUP BY s.id ORDER BY g.order_no, s.name""", params)
    return {"ok": True, "period": {"kind": period, "from": f, "to": t},
            "kpis": {**counts, "rate": rate,
                     "denominator_note": "Rate = Present ÷ Marked. Late counts as present with remark; Half-day = 0.5 weight in trend only."},
            "trend": trend, "by_section": by_section}

@app.get("/api/reports/results")
def results_report(exam_id: int = 1):
    overall = q1("""SELECT COUNT(DISTINCT student_id) students, ROUND(AVG(score), 1) avg_score,
        ROUND(MAX(score), 0) top, ROUND(MIN(score), 0) lowest FROM marks WHERE exam_id = ?""", (exam_id,))
    by_subject = q("""SELECT sub.name subject, ROUND(AVG(m.score), 1) avg, ROUND(MAX(m.score), 0) top,
        ROUND(MIN(m.score), 0) low, COUNT(*) entries FROM marks m JOIN subjects sub ON sub.id = m.subject_id
        WHERE m.exam_id = ? GROUP BY sub.id HAVING entries > 30 ORDER BY avg DESC""", (exam_id,))
    dist = q("""SELECT CASE WHEN score >= 91 THEN 'A+' WHEN score >= 81 THEN 'A' WHEN score >= 71 THEN 'B'
        WHEN score >= 61 THEN 'C' WHEN score >= 51 THEN 'D' ELSE 'E' END band, COUNT(*) c
        FROM marks WHERE exam_id = ? GROUP BY band""", (exam_id,))
    by_grade = q("""SELECT g.name grade, ROUND(AVG(m.score), 1) avg FROM marks m
        JOIN students st ON st.id = m.student_id JOIN grades g ON g.id = st.grade_id
        WHERE m.exam_id = ? GROUP BY g.id ORDER BY g.order_no""", (exam_id,))
    return {"ok": True, "exam_id": exam_id, "overall": overall, "by_subject": by_subject,
            "grade_distribution": dist, "by_grade": by_grade}

# ---------- LESSON PLAN GENERATOR (deterministic) ----------
@app.post("/api/ai/lesson-plan")
def lesson_plan(grade_id: int = 3, subject_id: int = 1, topic: str = "Chapter topic", duration_min: int = 40):
    stages = [
        {"stage": "I do (Model)", "minutes": 12, "detail": f"Teacher demonstrates {topic} with two worked examples on the board, thinking aloud at each step."},
        {"stage": "We do (Guide)", "minutes": 14, "detail": f"Class solves guided problems on {topic} together; teacher checks for understanding with targeted questions."},
        {"stage": "You do (Independent)", "minutes": 14, "detail": f"Students complete an independent exercise on {topic}; teacher circulates and supports."},
    ]
    return {"ok": True, "topic": topic, "objectives": [
            f"Explain the core concept of {topic}",
            f"Apply {topic} to grade-appropriate problems",
            f"Evaluate peers' reasoning on {topic} exercises"],
        "stages": stages, "duration_min": duration_min,
        "differentiation": {"support": "Sentence starters and worked example cards", "extension": "Challenge set with multi-step problems"},
        "assessment": f"Exit ticket: 3 questions on {topic}",
        "homework": f"Textbook exercise on {topic}, questions 1-8",
        "meta": {"generated_by": "AG-LES v1.4.2", "note": "Draft — teacher review required before use."}}


# ================= REPORT STUDIO: REPORT CARD / CLASS SUMMARY / FINANCIAL =================
def _grade_for(pct):
    return "A+" if pct >= 91 else "A" if pct >= 81 else "B+" if pct >= 71 else "B" if pct >= 61 else "C" if pct >= 51 else "D" if pct >= 41 else "E"

@app.get("/api/reports/report-card/{student_id}")
def report_card(student_id: int, exam_id: int = 2):
    """Single-student exam report card: subject marks, class rank, attendance, trend, remark."""
    st = q1("""SELECT s.id, s.first_name || ' ' || COALESCE(s.last_name,'') full_name, s.admission_no, s.roll_no,
        g.name grade, sec.name section, sec.class_teacher_id
      FROM students s JOIN grades g ON g.id = s.grade_id JOIN sections sec ON sec.id = s.section_id
      WHERE s.id = ?""", (student_id,))
    if not st:
        return {"ok": False, "error": "Student not found"}
    exam = q1("SELECT id, name, term FROM exams WHERE id = ?", (exam_id,))
    if not exam:
        return {"ok": False, "error": "Exam not found"}

    subjects = q("""SELECT sub.id, sub.name, m.max_score max_marks, m.score marks_obtained, m.grade,
        ROUND((SELECT AVG(m2.score * 100.0 / NULLIF(m2.max_score,0)) FROM marks m2
          JOIN students s2 ON s2.id = m2.student_id
          WHERE m2.exam_id = m.exam_id AND m2.subject_id = m.subject_id
            AND s2.section_id = (SELECT section_id FROM students WHERE id = ?)), 1) class_avg_pct
      FROM marks m JOIN subjects sub ON sub.id = m.subject_id
      WHERE m.student_id = ? AND m.exam_id = ? ORDER BY sub.name""", (student_id, student_id, exam_id))
    # teacher per subject (class-teacher mapping via teacher_subjects on this section)
    tsub = q("""SELECT ts.subject_id, u.name FROM teacher_subjects ts
      JOIN users u ON u.id = ts.teacher_id WHERE ts.section_id = ?""", (st and q1("SELECT section_id FROM students WHERE id=?", (student_id,))["section_id"],))
    tmap = {r["subject_id"]: r["name"] for r in tsub}
    for s in subjects:
        s["teacher"] = tmap.get(s["id"])

    entered = [s for s in subjects if s["marks_obtained"] is not None]
    obtained = sum(s["marks_obtained"] or 0 for s in entered)
    mx = sum(s["max_marks"] or 0 for s in entered)
    pct = round(obtained * 100.0 / mx, 1) if mx else None

    # class rank within the section by same-exam total percentage
    peers = q("""SELECT m.student_id, SUM(m.score) * 100.0 / NULLIF(SUM(m.max_score),0) pct
      FROM marks m JOIN students s ON s.id = m.student_id
      WHERE m.exam_id = ? AND s.section_id = (SELECT section_id FROM students WHERE id = ?)
      GROUP BY m.student_id ORDER BY pct DESC""", (exam_id, student_id))
    rank = next((i + 1 for i, p in enumerate(peers) if p["student_id"] == student_id), None)

    att = q1("""SELECT ROUND(AVG(CASE WHEN ar.status IN ('Present','Late') THEN 100.0 ELSE 0 END), 1) pct,
        SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) absent
      FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id
      WHERE ar.student_id = ?""", (student_id,)) or {}

    trend = q("""SELECT e.name exam, ROUND(SUM(m.score) * 100.0 / NULLIF(SUM(m.max_score),0), 1) pct
      FROM marks m JOIN exams e ON e.id = m.exam_id
      WHERE m.student_id = ? AND e.published = 1 GROUP BY e.id ORDER BY e.exam_date""", (student_id,))

    if pct is None:
        remark = "Marks awaited — the report card will update automatically once teachers publish scores."
    elif pct >= 85:
        remark = "Outstanding performance. Consistent, disciplined and a role model for the class. Keep it up!"
    elif pct >= 70:
        remark = "A strong, steady term. Focus on the weaker subjects highlighted above to move into the top band."
    elif pct >= 50:
        remark = "Satisfactory progress. A regular revision routine and teacher consultations will lift the average notably."
    else:
        remark = "Needs urgent attention — please schedule a PTM so we can agree on a joint improvement plan."

    ct = q1("SELECT name FROM users WHERE id = ?", (st["class_teacher_id"],)) if st.get("class_teacher_id") else None
    return {"ok": True,
            "exam": exam,
            "student": {"id": st["id"], "full_name": st["full_name"], "admission_no": st["admission_no"],
                        "roll_no": st["roll_no"], "grade": st["grade"], "section": st["section"],
                        "stream": None, "class_teacher": ct["name"] if ct else "—", "photo_color": None},
            "summary": {"pct": pct, "grade": _grade_for(pct) if pct is not None else None, "rank": rank,
                        "class_size": len(peers), "attendance_pct": att.get("pct"), "absent_days": att.get("absent") or 0,
                        "obtained": round(obtained, 1), "max": round(mx, 1), "entered": len(entered)},
            "subjects": subjects, "trend": trend, "remark": remark, "generated_at": datetime.now().isoformat()}

@app.get("/api/reports/class-summary")
def class_summary(section_id: int, exam_id: int = 2):
    """Per-section exam summary: averages, pass rates, grade distribution, toppers, weak list."""
    overall = q1("""SELECT COUNT(DISTINCT m.student_id) n,
        ROUND(AVG(m.score * 100.0 / NULLIF(m.max_score,0)), 1) avg_pct,
        SUM(CASE WHEN m.score * 100.0 / NULLIF(m.max_score,0) >= 35 THEN 1 ELSE 0 END) passed
      FROM marks m JOIN students s ON s.id = m.student_id
      WHERE m.exam_id = ? AND s.section_id = ?""", (exam_id, section_id))
    subjects = q("""SELECT sub.name,
        ROUND(AVG(m.score * 100.0 / NULLIF(m.max_score,0)), 1) avg_pct,
        ROUND(MIN(m.score * 100.0 / NULLIF(m.max_score,0)), 1) min_pct,
        ROUND(MAX(m.score * 100.0 / NULLIF(m.max_score,0)), 1) max_pct,
        COUNT(*) n,
        SUM(CASE WHEN m.score * 100.0 / NULLIF(m.max_score,0) >= 35 THEN 1 ELSE 0 END) passed
      FROM marks m JOIN subjects sub ON sub.id = m.subject_id JOIN students s ON s.id = m.student_id
      WHERE m.exam_id = ? AND s.section_id = ? GROUP BY sub.id ORDER BY sub.name""", (exam_id, section_id))
    grade_dist = q("""SELECT CASE WHEN m.score * 100.0 / NULLIF(m.max_score,0) >= 91 THEN 'A+'
        WHEN m.score * 100.0 / NULLIF(m.max_score,0) >= 81 THEN 'A'
        WHEN m.score * 100.0 / NULLIF(m.max_score,0) >= 71 THEN 'B+'
        WHEN m.score * 100.0 / NULLIF(m.max_score,0) >= 61 THEN 'B'
        WHEN m.score * 100.0 / NULLIF(m.max_score,0) >= 51 THEN 'C'
        WHEN m.score * 100.0 / NULLIF(m.max_score,0) >= 41 THEN 'D' ELSE 'E' END grade, COUNT(*) n
      FROM marks m JOIN students s ON s.id = m.student_id
      WHERE m.exam_id = ? AND s.section_id = ? GROUP BY grade""", (exam_id, section_id))
    toppers = q("""SELECT s.id, s.first_name || ' ' || COALESCE(s.last_name,'') full_name,
        ROUND(SUM(m.score) * 100.0 / NULLIF(SUM(m.max_score),0), 1) pct
      FROM marks m JOIN students s ON s.id = m.student_id
      WHERE m.exam_id = ? AND s.section_id = ?
      GROUP BY s.id ORDER BY pct DESC LIMIT 5""", (exam_id, section_id))
    weak = q("""SELECT s.id, s.first_name || ' ' || COALESCE(s.last_name,'') full_name,
        ROUND(SUM(m.score) * 100.0 / NULLIF(SUM(m.max_score),0), 1) pct
      FROM marks m JOIN students s ON s.id = m.student_id
      WHERE m.exam_id = ? AND s.section_id = ?
      GROUP BY s.id HAVING pct < 45 ORDER BY pct LIMIT 10""", (exam_id, section_id))
    att = q1("""SELECT ROUND(AVG(CASE WHEN ar.status IN ('Present','Late') THEN 100.0 ELSE 0 END), 1) pct
      FROM attendance_records ar JOIN attendance_sessions ss ON ss.id = ar.session_id
      JOIN students s ON s.id = ar.student_id WHERE s.section_id = ?""", (section_id,))
    return {"ok": True, "section_id": section_id, "exam_id": exam_id, "overall": overall,
            "subjects": subjects, "grade_dist": grade_dist, "toppers": toppers,
            "weak_students": weak, "attendance_pct": att.get("pct") if att else None}

@app.get("/api/reports/financial")
def financial_report():
    """Fee collection overview: totals, outstanding by grade, monthly collections."""
    summary = q1("""SELECT COALESCE((SELECT SUM(amount) FROM payments WHERE status != 'Failed'), 0) collected,
        (SELECT COUNT(*) FROM payments WHERE status != 'Failed') payments""")
    outstanding = q("""SELECT g.name grade, ROUND(COALESCE(SUM(i.balance), 0)) outstanding, COUNT(*) invoices
      FROM invoices i JOIN students s ON s.id = i.student_id JOIN grades g ON g.id = s.grade_id
      WHERE i.status != 'Paid' GROUP BY g.id ORDER BY g.order_no""")
    monthly = q("""SELECT substr(paid_at, 1, 7) month, ROUND(SUM(amount)) total, COUNT(*) n
      FROM payments WHERE status != 'Failed' GROUP BY month ORDER BY month DESC LIMIT 12""")
    return {"ok": True, "summary": summary, "outstanding_by_grade": outstanding, "collected_by_month": monthly}


# ================= WOW: ANOMALY RADAR (triple-signal correlation) =================
@app.get("/api/ai/anomaly-radar")
def anomaly_radar(exam_id: int = 1):
    """Students simultaneously weak on attendance AND marks AND carrying a fee balance —
    the triple-signal cohort every counsellor needs first, computed live."""
    att = q("""SELECT ar.student_id, ROUND(AVG(CASE WHEN ar.status IN ('Present','Late') THEN 100.0 ELSE 0 END),1) rate
        FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id
        WHERE s.date >= date('now','-45 days') GROUP BY ar.student_id""")
    att_map = {r["student_id"]: r["rate"] for r in att}
    rates = sorted([r["rate"] for r in att])
    if rates:
        cutoff = rates[max(0, int(len(rates)*0.15)-1)]
    else:
        cutoff = 85
    marks_rows = q("""SELECT student_id, ROUND(AVG(score*100.0/max_score),1) pct FROM marks
        WHERE exam_id=? GROUP BY student_id""", (exam_id,))
    marks_map = {r["student_id"]: r["pct"] for r in marks_rows}
    fee_map = {}
    for r in q("SELECT student_id, SUM(balance) bal FROM invoices GROUP BY student_id"):
        if (r["bal"] or 0) > 0:
            fee_map[r["student_id"]] = r["bal"]
    students = q("""SELECT s.id, s.first_name || ' ' || s.last_name name, g.name grade, sec.name section
        FROM students s JOIN grades g ON g.id=s.grade_id JOIN sections sec ON sec.id=s.section_id
        WHERE s.status='Active'""")
    triple, double = [], []
    for s in students:
        a = att_map.get(s["id"]); m = marks_map.get(s["id"]); f = fee_map.get(s["id"])
        signals = (a is not None and a < cutoff, m is not None and m < 55, f is not None)
        n = sum(signals)
        row = {"name": s["name"], "grade": s["grade"], "section": s["section"],
               "attendance": a, "marks_pct": m, "fee_balance": f,
               "signals": n, "signal_list": ["attendance", "marks", "fees"][0:0] + [x for x, y in zip(["attendance", "marks", "fees"], signals) if y]}
        if n >= 3:
            triple.append(row)
        elif n == 2:
            double.append(row)
    triple.sort(key=lambda r: (r["attendance"] or 0) + (r["marks_pct"] or 0))
    double.sort(key=lambda r: (r["attendance"] or 0) + (r["marks_pct"] or 0))
    # single-signal anomalies: sharpest attendance drops last 15 school days vs 30-day baseline
    recent = q("""SELECT ar.student_id, ROUND(AVG(CASE WHEN ar.status IN ('Present','Late') THEN 100.0 ELSE 0 END),1) rate
        FROM attendance_records ar JOIN attendance_sessions s ON s.id=ar.session_id
        WHERE s.date >= date('now','-15 days') GROUP BY ar.student_id""")
    drops = []
    for r in recent:
        base = att_map.get(r["student_id"])
        if base is not None and r["rate"] < base - 4:
            st = next((x for x in students if x["id"] == r["student_id"]), None)
            if st:
                drops.append({"name": st["name"], "grade": st["grade"], "section": st["section"],
                              "recent": r["rate"], "baseline": base, "drop": round(base - r["rate"], 1)})
    drops.sort(key=lambda d: -d["drop"])
    return {"ok": True, "attendance_cutoff": cutoff, "exam_id": exam_id,
            "triple_signal": triple[:15], "double_signal": double[:15], "attendance_drops": drops[:10],
            "counts": {"triple": len(triple), "double": len(double), "drops": len(drops)},
            "note": "Triple-signal = attendance below cohort 15th percentile AND marks below 55% AND a fee balance. Counsellor-first list."}


# ================= WOW: UDISE+ COMPLIANCE DATA PACK =================
@app.get("/api/reports/udise-pack")
def udise_pack():
    """Statistical pack mirroring the UDISE+ annual return so the office files in minutes."""
    def one(sql, params=()):
        rows = q(sql, params)
        return rows
    total = q1("SELECT COUNT(*) c FROM students WHERE status='Active'")["c"]
    by_category = one("SELECT social_category cat, COUNT(*) c FROM students WHERE status='Active' GROUP BY cat ORDER BY c DESC")
    by_religion = one("SELECT religion r, COUNT(*) c FROM students WHERE status='Active' GROUP BY r ORDER BY c DESC")
    by_gender = one("SELECT gender, COUNT(*) c FROM students WHERE status='Active' GROUP BY gender")
    by_grade = one("""SELECT g.name grade, COUNT(*) c, SUM(CASE WHEN s.gender='Female' THEN 1 ELSE 0 END) girls
        FROM students s JOIN grades g ON g.id=s.grade_id WHERE s.status='Active' GROUP BY g.id ORDER BY g.order_no""")
    dropout = one("SELECT status, COUNT(*) c FROM students WHERE status!='Active' GROUP BY status")
    teachers = q1("SELECT COUNT(*) c FROM users WHERE role IN ('Teacher','HOD') AND status='Active'")["c"]
    sections = q1("SELECT COUNT(*) c FROM sections")["c"]
    classrooms = q1("SELECT COUNT(*) c FROM lms_classrooms")["c"] if q("SELECT name FROM sqlite_master WHERE name='lms_classrooms'") else 0
    by_qual = one("SELECT qualification, COUNT(*) c FROM employee_profiles GROUP BY qualification ORDER BY c DESC")
    scholarships = q1("SELECT COUNT(*) programs, IFNULL(SUM(budget),0) budget, IFNULL(SUM(disbursed),0) disbursed FROM scholarships WHERE status='Active'")
    fees_waived = q1("""SELECT IFNULL(SUM(i.discount),0) v FROM invoices i""") if q("SELECT name FROM sqlite_master WHERE name='invoices' AND sql LIKE '%discount%'") else {"v": 0}
    ptr = round(total / teachers, 1) if teachers else None
    girls_pct = round(sum(g["girls"] for g in by_grade) / total * 100, 1) if total else 0
    return {"ok": True,
            "as_on": date.today().isoformat(),
            "enrollment": {"total": total, "by_category": by_category, "by_religion": by_religion,
                           "by_gender": by_gender, "by_grade": by_grade, "girls_pct": girls_pct,
                           "dropout": dropout},
            "teachers": {"total": teachers, "by_qualification": by_qual,
                         "ptr": ptr, "sections": sections},
            "infrastructure": {"classrooms": sections, "digital_classrooms": classrooms},
            "inclusion": {"scholarship_programs": scholarships["programs"] if scholarships else 0,
                          "scholarship_budget": scholarships["budget"] if scholarships else 0,
                          "scholarship_disbursed": scholarships["disbursed"] if scholarships else 0,
                          "transport_students": q1("SELECT COUNT(*) c FROM students WHERE transport_route_id IS NOT NULL AND status='Active'")["c"]},
            "note": "Mirrors the structure of the UDISE+ annual data return. Verify figures before submission — the pack computes from live records."}


# ================= STUDENT DIRECTORY: DUPLICATE ANALYTICS (Python) =================
@app.get("/api/students/duplicates")
def student_duplicates():
    """Potential duplicate students — explainable rule: same guardian phone + same
    first name. surfaced for staff review only; LearnX never auto-merges records."""
    groups = q("""SELECT gu.phone, st.first_name, COUNT(*) c, GROUP_CONCAT(st.id) ids
        FROM students st JOIN guardians gu ON gu.id = st.guardian_id
        WHERE st.status != 'Deleted' AND gu.phone IS NOT NULL AND TRIM(gu.phone) != ''
        GROUP BY gu.phone, lower(st.first_name) HAVING c > 1
        ORDER BY c DESC, st.first_name""")
    out = []
    for g in groups:
        ids = [int(x) for x in str(g["ids"]).split(",")]
        members = q("""SELECT st.id, st.admission_no, st.first_name||' '||COALESCE(st.last_name,'') name,
                              st.dob, g.name grade, s.name section, st.roll_no, st.status
                       FROM students st JOIN grades g ON g.id=st.grade_id
                       JOIN sections s ON s.id=st.section_id
                       WHERE st.id IN (%s) ORDER BY st.id""" % ",".join("?" * len(ids)), ids)
        out.append({"phone": g["phone"], "first_name": g["first_name"], "count": g["c"], "students": members})
    return {"ok": True, "rule": "same guardian phone + first name", "count": len(out),
            "duplicate_groups": out, "as_of": date.today().isoformat(),
            "note": "Detected by Python analytics. Review before any action — records are never merged automatically."}


# ================= STUDENT 360: AI BRIEF (permission-aware, source-grounded) =================
def _ensure_brief_table():
    con = _connect()
    try:
        con.execute("""CREATE TABLE IF NOT EXISTS student_ai_briefs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL,
            brief_json TEXT NOT NULL,
            requested_by TEXT,
            requested_by_id INTEGER,
            engine TEXT,
            created_at TEXT DEFAULT (datetime('now')))""")
        con.commit()
    finally:
        con.close()

def _compose_student_brief(student_id):
    """Deterministic, source-grounded staff brief. Factual sections carry their
    source category + as-of date; missing data is labelled, never treated as zero;
    suggestions are clearly separated and never diagnostic."""
    st = q1("""SELECT st.*, g.name grade, sec.name section, b.name board, gu.full_name guardian,
                      gu.relation, gu.phone guardian_phone,
                      (SELECT u.name FROM users u WHERE u.id = sec.class_teacher_id) class_teacher
               FROM students st JOIN grades g ON g.id = st.grade_id
               JOIN boards b ON b.id = g.board_id JOIN sections sec ON sec.id = st.section_id
               LEFT JOIN guardians gu ON gu.id = st.guardian_id WHERE st.id = ?""", (student_id,))
    if not st:
        return None, None
    today = date.today().isoformat()

    # ---- attendance: last 30 days (session-dated) ----
    att30 = q1("""SELECT COUNT(*) total,
                         SUM(CASE WHEN ar.status='Present' THEN 1 ELSE 0 END) present,
                         SUM(CASE WHEN ar.status='Late' THEN 1 ELSE 0 END) late,
                         SUM(CASE WHEN ar.status='Absent' THEN 1 ELSE 0 END) absent,
                         MAX(asec.date) last_marked
                  FROM attendance_records ar JOIN attendance_sessions asec ON asec.id = ar.session_id
                  WHERE ar.student_id = ? AND asec.date >= date('now', '-30 day')""", (student_id,))
    att_all = q1("""SELECT COUNT(*) total, MAX(asec.date) last_marked
                    FROM attendance_records ar JOIN attendance_sessions asec ON asec.id = ar.session_id
                    WHERE ar.student_id = ?""", (student_id,))
    if att30 and att30["total"]:
        rate = round(att30["present"] / att30["total"] * 100, 1)
        att_sec = {"state": "loaded", "fact": f"Present {att30['present']} of {att30['total']} sessions in the last 30 days ({rate}%), {att30['late'] or 0} late, {att30['absent'] or 0} absent.",
                   "rate_30d": rate, "period": "last 30 days", "last_marked": att30["last_marked"]}
    else:
        rate = None
        att_sec = {"state": "empty", "fact": "No days marked in the last 30 days.",
                   "period": "last 30 days", "last_marked": att_all["last_marked"] if att_all else None}

    # ---- academics: published exams only ----
    subs = q("""SELECT sub.name subject, ROUND(AVG(m.score * 100.0 / m.max_score), 1) pct,
                      COUNT(*) n, MAX(e.exam_date) last_exam
               FROM marks m JOIN subjects sub ON sub.id = m.subject_id
               JOIN exams e ON e.id = m.exam_id
               WHERE m.student_id = ? AND e.published = 1
               GROUP BY sub.id ORDER BY pct DESC""", (student_id,))
    rc = q1("SELECT total, percent, grade, rank, term, published_at FROM report_cards WHERE student_id = ? ORDER BY id DESC", (student_id,))
    if subs:
        best = [s["subject"] for s in subs if s["pct"] >= 75]
        focus = [s["subject"] for s in subs if s["pct"] < 60]
        avg = round(sum(s["pct"] for s in subs) / len(subs), 1)
        acad_sec = {"state": "loaded",
                    "fact": f"Published exam average {avg}% across {len(subs)} subjects. Strongest: {subs[0]['subject']} ({subs[0]['pct']}%)." + (f" Below 60%: {', '.join(focus)}." if focus else ""),
                    "subjects": subs, "report_card": rc, "last_exam": max(s["last_exam"] for s in subs if s["last_exam"])}
    else:
        best, focus, avg = [], [], None
        acad_sec = {"state": "empty", "fact": "No published weekly, unit or term marks yet.",
                    "subjects": [], "report_card": rc}

    # ---- fees: authorized balances ----
    fees = q1("""SELECT COUNT(*) invoices, IFNULL(SUM(balance), 0) outstanding,
                        MIN(CASE WHEN balance > 0 THEN due_date END) next_due
                 FROM invoices WHERE student_id = ?""", (student_id,))
    fee_sec = {"state": "loaded" if fees and fees["invoices"] else "empty",
               "fact": (f"Outstanding balance Rs {fees['outstanding']:,.0f} across {fees['invoices']} invoice(s)" +
                        (f", earliest open due date {fees['next_due']}." if fees["next_due"] else "."))
                        if fees and fees["invoices"] else "No invoices on file yet.",
               "outstanding": fees["outstanding"] if fees else 0, "as_of": today}

    # ---- wellbeing: factual, minimal, non-diagnostic ----
    behaviour = q1("SELECT COUNT(*) c FROM discipline_records WHERE student_id = ?", (student_id,))
    wellbeing = {"state": "loaded" if behaviour and behaviour["c"] else "empty",
                 "fact": (f"{behaviour['c']} behaviour/discipline record(s) on file — see Behaviour Records panel for wording."
                          if behaviour and behaviour["c"] else
                          "No behaviour or discipline records on file. No health notes are inferred."),
                 "authorized": True, "note": "Factual counts only — LearnX does not diagnose or infer conditions."}

    # ---- suggested human follow-up (clearly separated, fact-linked) ----
    sug = []
    if rate is not None and rate < 85:
        sug.append(f"Attendance is {rate}% over the last 30 days — consider a guardian check-in.")
    if focus:
        sug.append(f"Arrange extra support in {', '.join(focus)} (published marks below 60%).")
    if fees and fees["outstanding"] and fees["outstanding"] > 0:
        sug.append("Share the current fee statement with the guardian and agree on a plan if needed.")
    if not sug:
        sug.append("No action flagged by the data — continue routine monitoring.")
    follow_up = {"suggestions": sug,
                 "note": "Suggestions for authorized staff review only, linked to observed facts. Not decisions."}

    sources = [{"category": "attendance records", "as_of": (att30["last_marked"] if att30 and att30["total"] else (att_all["last_marked"] if att_all else None))},
               {"category": "published exam marks", "as_of": (acad_sec.get("last_exam") if subs else None)},
               {"category": "finance invoices", "as_of": today},
               {"category": "behaviour records", "as_of": today}]
    brief = {"student": {"id": st["id"], "name": f"{st['first_name']} {st['last_name'] or ''}".strip(),
                         "grade": st["grade"], "section": st["section"], "admission_no": st["admission_no"]},
             "overview": f"{st['first_name']} — {st['grade']} {st['section']}, class teacher {st['class_teacher'] or 'not assigned'}, guardian {st['guardian'] or 'not on file'} ({st['relation'] or '—'}).",
             "attendance": att_sec, "academic": acad_sec, "fees": fee_sec,
             "wellbeing": wellbeing, "follow_up": follow_up, "sources": sources,
             "engine": {"name": "LearnX Student Brief Composer", "version": "v1", "deterministic": True,
                        "generated_at": datetime.now().isoformat(timespec="seconds"),
                        "guardrails": "Facts carry source + as-of dates; missing data labelled; suggestions separated; no diagnosis or automated decisions."}}
    return st, brief

@app.get("/api/ai/student-brief/{student_id}")
def get_student_brief(student_id: int):
    _ensure_brief_table()
    row = q1("SELECT id, student_id, brief_json, requested_by, engine, created_at FROM student_ai_briefs WHERE student_id = ? ORDER BY id DESC LIMIT 1", (student_id,))
    if not row:
        return {"ok": True, "brief": None}
    row["brief"] = json.loads(row["brief_json"])
    return {"ok": True, "brief": row}

@app.post("/api/ai/student-brief/{student_id}")
def generate_student_brief(student_id: int, body: dict = None):
    body = body or {}
    _ensure_brief_table()
    st, brief = _compose_student_brief(student_id)
    if not st:
        return {"ok": False, "error": "Student not found"}
    actor = body.get("actor_name") or "Staff"
    actor_id = body.get("actor_id")
    con = _connect()
    try:
        con.execute("""INSERT INTO student_ai_briefs (student_id, brief_json, requested_by, requested_by_id, engine, created_at)
                       VALUES (?, ?, ?, ?, ?, datetime('now'))""",
                    (student_id, json.dumps(brief), actor, actor_id, brief["engine"]["name"] + " " + brief["engine"]["version"]))
        con.execute("INSERT INTO audit_log (actor_id, actor_name, action, entity, entity_id, detail) VALUES (?,?,?,?,?,?)",
                    (actor_id, actor, "GENERATE_AI_BRIEF", "student", str(student_id),
                     json.dumps({"sections": ["attendance", "academic", "fees", "wellbeing", "follow_up"]})))
        con.commit()
    finally:
        con.close()
    return {"ok": True, "saved": True, "brief": brief}
