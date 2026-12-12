"""
LearnX — Student Longitudinal Progress Engine (Module C)
Analysis:
  1. Normalize every mark to % of that subject's max for that grade-year (map via curriculum map).
  2. Subject families (renamed/merged subjects mapped via subject_family_map).
  3. Per subject across terms: trend slope (linear regression), start vs latest change,
     volatility, best/worst term.
  4. Cohort context: section/grade average + percentile for the same year-term.
  5. Classification: Improved / Stable / Lacking / Needs Attention (+ Transition Year awareness
     at stage changes G5→G6 and G8→G9).
  6. Engagement Watch: ≥2 signals worsening together over ≥2 terms (attendance, submissions,
     participation, co-curricular, subject trend decline) — indicator, never a diagnosis.
  7. Overall journey: weighted overall % per grade, strongest/weakest 3, consistency score.
  8. Every finding stores its evidence (values + terms).
  9. Guard-railed AI narrative from computed facts (supportive tone, non-labelling).
Missing data → "Not available", never zero.
"""
import json
import math

TRANSITION_YEARS = {6, 9}  # G5→G6 primary→middle; G8→G9 middle→secondary
DEFAULT_THRESHOLDS = {
    "improved_slope_pts": 1.5, "improved_change_pts": 8.0, "stable_band_pts": 4.0,
    "lacking_cohort_delta_pts": 5.0, "lacking_slope_pts": -1.5, "needs_attention_drop_pts": 12.0,
    "engagement_min_terms": 2, "engagement_min_signals": 2, "pass_threshold_pct": 35.0,
}


def load_thresholds(conn, school_id=1):
    th = dict(DEFAULT_THRESHOLDS)
    try:
        for key, value in conn.execute("SELECT key, value FROM analysis_threshold_config WHERE school_id=?", (school_id,)):
            th[key] = value
    except Exception:
        pass
    return th


def subject_families(conn):
    fam = {}
    try:
        for family, variant in conn.execute("SELECT family, name_variant FROM subject_family_map"):
            fam[variant] = family
    except Exception:
        pass
    return fam


def mean(xs):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if xs else None


def slope(ys):
    """Least-squares slope of ys against index 0..n-1."""
    n = len(ys)
    if n < 2:
        return 0.0
    mx = (n - 1) / 2.0
    my = sum(ys) / n
    num = sum((i - mx) * (y - my) for i, y in enumerate(ys))
    den = sum((i - mx) ** 2 for i in range(n))
    return num / den if den else 0.0


def pct_of(obtained, mx):
    if mx is None or mx == 0 or obtained is None:
        return None
    return round(obtained * 100.0 / mx, 1)


def collect_series(conn, student_id, from_level, to_level):
    """All finalized/published marks for the student across the grade range.
    Returns rows: {level, year_name, ay_id, term, exam, subject, family, pct, obtained, max}"""
    fam_map = subject_families(conn)
    rows = []
    q = """
        SELECT g.level, ay.name AS year_name, e.academic_year_id AS ay_id, e.term, e.name AS exam,
               s.name AS subject, m.marks_obtained, m.max_marks, rcp.status AS publish_status
        FROM marks m
        JOIN exams e ON e.id = m.exam_id
        JOIN academic_years ay ON ay.id = e.academic_year_id
        JOIN students st ON st.id = m.student_id
        LEFT JOIN grades g ON g.level BETWEEN ? AND ?
        JOIN subjects s ON s.id = m.subject_id
        LEFT JOIN report_card_publish rcp ON rcp.student_id = m.student_id AND rcp.exam_id = m.exam_id
        WHERE m.student_id = ?
    """
    # grades aren't directly on marks; resolve the level from year offset relative to current grade
    student = conn.execute(
        "SELECT st.id, st.section_id, g.level AS current_level FROM students st JOIN sections s ON s.id=st.section_id JOIN grades g ON g.id=s.grade_id WHERE st.id=?",
        (student_id,)).fetchone()
    if not student:
        return [], None
    cur_level = student["current_level"]
    # anchor year: alumni completed their current grade in their scholastic_year, not the current AY
    anchor_ay_name = None
    st_full = conn.execute("SELECT scholastic_year FROM students WHERE id=?", (student_id,)).fetchone()
    if st_full and st_full["scholastic_year"] and st_full["scholastic_year"] != conn.execute("SELECT name FROM academic_years WHERE is_current=1").fetchone()["name"]:
        anchor_ay_name = st_full["scholastic_year"]
    cur_ay = conn.execute("SELECT id, name FROM academic_years WHERE name=?",
                          (anchor_ay_name,)).fetchone() if anchor_ay_name else conn.execute("SELECT id, name FROM academic_years WHERE is_current=1").fetchone()
    rows_raw = conn.execute("""
        SELECT ay.name AS year_name, e.academic_year_id AS ay_id, e.term, e.name AS exam, e.id AS exam_id,
               s.name AS subject, m.marks_obtained, m.max_marks,
               (SELECT status FROM report_card_publish rcp WHERE rcp.student_id=m.student_id AND rcp.exam_id=m.exam_id) AS pub
        FROM marks m
        JOIN exams e ON e.id = m.exam_id
        JOIN academic_years ay ON ay.id = e.academic_year_id
        JOIN subjects s ON s.id = m.subject_id
        WHERE m.student_id=? ORDER BY ay.start_date, e.start_date
    """, (student_id,)).fetchall()
    # map academic year → level: current year = current_level; earlier years step back.
    ay_rows = conn.execute("SELECT id, name, start_date FROM academic_years ORDER BY start_date").fetchall()
    ay_index = {r["id"]: i for i, r in enumerate(ay_rows)}
    cur_idx = ay_index.get(cur_ay["id"], len(ay_rows) - 1)
    for r in rows_raw:
        if r["pub"] not in ("PUBLISHED", "FINALIZED"):
            continue  # only finalized/published data feeds the analysis
        idx = ay_index.get(r["ay_id"])
        if idx is None:
            continue
        level = cur_level - (cur_idx - idx)
        if level < from_level or level > to_level:
            continue
        fam = fam_map.get(r["subject"], r["subject"])
        rows.append({
            "level": level, "year": r["year_name"], "ay_id": r["ay_id"], "term": r["term"],
            "exam": r["exam"], "subject": r["subject"], "family": fam,
            "pct": pct_of(r["marks_obtained"], r["max_marks"]),
            "obtained": r["marks_obtained"], "max": r["max_marks"],
            "finalized": r["pub"] == "FINALIZED",
        })
    return rows, dict(student)


def cohort_context(conn, rows, student_section_id):
    """For each (level, term, exam, subject) compute the section average % and the student's percentile."""
    ctx = {}
    for r in rows:
        key = (r["level"], r["term"], r["exam"], r["subject"])
        if key in ctx:
            continue
        # section-mates who studied the same subject in the same exam (approximate by same grade level via year)
        peers = conn.execute("""
            SELECT m.marks_obtained * 100.0 / m.max_marks AS pct
            FROM marks m JOIN students st ON st.id = m.student_id
            WHERE m.exam_id = (SELECT id FROM exams WHERE name=? AND academic_year_id=? LIMIT 1)
              AND m.subject_id = (SELECT id FROM subjects WHERE name=?)
              AND st.section_id = ?
        """, (r["exam"], r["ay_id"], r["subject"], student_section_id)).fetchall()
        pcts = sorted([p["pct"] for p in peers if p["pct"] is not None])
        if pcts:
            avg = round(sum(pcts) / len(pcts), 1)
            below = len([p for p in pcts if p <= r["pct"]]) if r["pct"] is not None else 0
            percentile = round(below * 100.0 / len(pcts), 0) if pcts else None
            ctx[key] = {"cohort_avg": avg, "percentile": percentile, "n": len(pcts)}
        else:
            ctx[key] = {"cohort_avg": None, "percentile": None, "n": 0}
    return ctx


def analyse(conn, student_id, from_level, to_level, section_id=None):
    th = load_thresholds(conn)
    rows, student = collect_series(conn, student_id, from_level, to_level)
    if not rows:
        return {"error": "No published report-card data found in this grade range", "student": student}

    if section_id is None:
        section_id = student["section_id"]
    ctx = cohort_context(conn, rows, section_id)

    # attach cohort to rows
    for r in rows:
        c = ctx.get((r["level"], r["term"], r["exam"], r["subject"]), {})
        r["cohort_avg"] = c.get("cohort_avg")
        r["percentile"] = c.get("percentile")

    # ---------------- subject trends ----------------
    families = {}
    for r in rows:
        families.setdefault(r["family"], []).append(r)
    subject_results = []
    for fam, rs in sorted(families.items()):
        rs.sort(key=lambda x: (x["level"], 0 if x["term"] == "Term 1" else 1))
        pcts = [r["pct"] for r in rs if r["pct"] is not None]
        if not pcts:
            continue
        sl = slope(pcts)
        start, latest = pcts[0], pcts[-1]
        change = round(latest - start, 1)
        vol = round(math.sqrt(sum((p - mean(pcts)) ** 2 for p in pcts) / len(pcts)), 1) if len(pcts) > 1 else 0.0
        best_i = max(range(len(pcts)), key=lambda i: pcts[i])
        worst_i = min(range(len(pcts)), key=lambda i: pcts[i])
        cohort_delta = round(latest - (rs[-1]["cohort_avg"] or latest), 1) if rs[-1]["cohort_avg"] is not None else None
        # classification
        levels = [r["level"] for r in rs]
        transition = any(lv in TRANSITION_YEARS for lv in levels)
        classification = "Stable"
        if sl > th["improved_slope_pts"] and latest >= start + th["improved_change_pts"]:
            classification = "Improved"
        elif latest < th["pass_threshold_pct"] or (cohort_delta is not None and cohort_delta < -th["lacking_cohort_delta_pts"]) or (sl < th["lacking_slope_pts"] and len(pcts) >= 3):
            classification = "Lacking"
        # sudden drop check
        drops = [(i, pcts[i - 1] - pcts[i]) for i in range(1, len(pcts)) if pcts[i - 1] - pcts[i] >= th["needs_attention_drop_pts"]]
        if drops:
            classification = "Needs Attention"
        # evidence series (only rows with a percentage, so indexes align with pcts)
        evidence = [
            {"level": r["level"], "year": r["year"], "term": r["term"], "exam": r["exam"],
             "pct": r["pct"], "cohort_avg": r["cohort_avg"], "percentile": r["percentile"]}
            for r in rs if r["pct"] is not None
        ]
        # transition-year awareness: dip occurring in a transition year is labelled, not penalised
        transition_note = None
        if classification in ("Lacking", "Needs Attention") and evidence:
            worst_level = evidence[worst_i]["level"]
            if worst_level in TRANSITION_YEARS and latest >= pcts[worst_i] + 4:
                classification = "Transition Year"
                transition_note = "Expected dip at a stage change (Primary → Middle / Middle → Secondary) — recovered afterwards — not penalised"
        subject_results.append({
            "family": fam,
            "label": fam,
            "slope": round(sl, 2), "start_pct": start, "latest_pct": latest, "change": change,
            "volatility": vol, "cohort_delta": cohort_delta,
            "best": {"pct": pcts[best_i], "ctx": evidence[best_i]},
            "worst": {"pct": pcts[worst_i], "ctx": evidence[worst_i]},
            "classification": classification, "transition_year": 1 if transition else 0,
            "transition_note": transition_note, "evidence": evidence, "n_terms": len(pcts),
            "subject_name": rs[-1]["subject"],
        })

    # ---------------- engagement watch ----------------
    eng = conn.execute("""
        SELECT es.academic_year_id, ay.name AS year, es.term, es.signal_type, es.value
        FROM engagement_signals es JOIN academic_years ay ON ay.id = es.academic_year_id
        WHERE es.student_id=? ORDER BY ay.start_date, es.term""", (student_id,)).fetchall()
    ay_order = {r["id"]: i for i, r in enumerate(conn.execute("SELECT id FROM academic_years ORDER BY start_date").fetchall())}
    sig_series = {}
    for e in eng:
        sig_series.setdefault(e["signal_type"], []).append(
            {"year": e["year"], "ay_id": e["academic_year_id"], "ord": ay_order.get(e["academic_year_id"], 0),
             "term": e["term"], "value": e["value"]})
    eng_signals = []
    declining_signals = []
    for stype, series in sig_series.items():
        series.sort(key=lambda x: (x["ord"], 0 if x["term"] == "Term 1" else 1))
        vals = [s["value"] for s in series]
        if len(vals) >= 2:
            slp = slope(vals)
            change = round(vals[-1] - vals[0], 1)
            worsening = slp < 0 and vals[-1] < vals[0]
            if worsening and len(vals) >= th["engagement_min_terms"] * 2 - 1:
                declining_signals.append(stype)
            eng_signals.append({
                "type": stype, "start": vals[0], "latest": vals[-1], "change": change,
                "slope": round(slp, 2), "worsening": worsening,
                "series": [{"year": s["year"], "term": s["term"], "value": s["value"]} for s in series],
            })
    # a subject trend decline also counts as one signal
    subject_decline = any(s["classification"] in ("Lacking", "Needs Attention") and s["change"] < -th["improved_change_pts"] / 2 for s in subject_results)
    watch_triggered = (len(declining_signals) + (1 if subject_decline else 0)) >= th["engagement_min_signals"]
    engagement_watch = {
        "triggered": watch_triggered,
        "declining_signals": declining_signals,
        "subject_decline": subject_decline,
        "signals": eng_signals,
        "note": ("Engagement indicator: several signals have moved together over multiple terms. "
                 "Indicators support conversation and are not a final judgement of the student.") if watch_triggered else None,
    }

    # ---------------- overall journey ----------------
    per_level = {}
    for r in rows:
        per_level.setdefault(r["level"], []).append(r)
    journey = []
    for lv in sorted(per_level):
        rs = per_level[lv]
        # year average across subjects & terms
        pcts = [r["pct"] for r in rs if r["pct"] is not None]
        finals = [r["pct"] for r in rs if r["finalized"] and r["pct"] is not None]
        overall = round(mean(finals if finals else pcts), 1) if (finals or pcts) else None
        # percentile band vs section for final exam
        journey.append({
            "level": lv, "year": rs[0]["year"],
            "overall_pct": overall,
            "subjects_count": len({r["subject"] for r in rs}),
            "terms": sorted({r["term"] for r in rs}),
            "data_points": len(rs),
        })
    # strongest / weakest 3 (by latest pct with n_terms >= 2 preferred)
    ranked = sorted([s for s in subject_results], key=lambda s: -(s["latest_pct"] or 0))
    strongest = [s["family"] for s in ranked[:3]]
    weakest = [s["family"] for s in ranked[-3:][::-1]]
    consistencies = [s["volatility"] for s in subject_results]
    consistency_score = round(100 - mean(consistencies), 0) if consistencies else None
    improved_list = [s for s in subject_results if s["classification"] == "Improved"]
    lacking_list = [s for s in subject_results if s["classification"] in ("Lacking", "Needs Attention")]

    # overall trend classification
    overall_pcts = [j["overall_pct"] for j in journey if j["overall_pct"] is not None]
    overall_trend = "Stable"
    if len(overall_pcts) >= 2:
        osl = slope(overall_pcts)
        if osl > th["improved_slope_pts"]:
            overall_trend = "Improving"
        elif osl < -th["improved_slope_pts"]:
            overall_trend = "Needs Support"
        else:
            overall_trend = "Stable"

    return {
        "student": student,
        "from_level": from_level, "to_level": to_level,
        "thresholds": th,
        "subject_results": subject_results,
        "engagement_watch": engagement_watch,
        "journey": journey,
        "strongest": strongest, "weakest": weakest,
        "consistency_score": consistency_score,
        "overall_trend": overall_trend,
        "improved_list": [s["family"] for s in improved_list],
        "lacking_list": [s["family"] for s in lacking_list],
        "series_rows": rows,
    }


# ---------------- narrative (guard-railed, from computed facts only) ----------------
def narrative(analysis):
    try:
        name = "The student"
        parts = []
        trend = analysis.get("overall_trend", "Stable")
        journey = analysis.get("journey", [])
        if journey:
            first, last = journey[0], journey[-1]
            parts.append(
                f"Across {first['year']} (Grade {first['level']}) to {last['year']} (Grade {last['level']}), "
                f"the overall picture is {trend.lower()}"
                + (f", moving from {first['overall_pct']}% to {last['overall_pct']}%."
                   if first["overall_pct"] is not None and last["overall_pct"] is not None else ".")
            )
        improved = analysis.get("improved_list") or []
        if improved:
            parts.append(f"Clear growth is visible in {', '.join(improved[:3])}, where consistent effort has raised results over time.")
        focus = analysis.get("lacking_list") or []
        if focus:
            parts.append(f"Areas that would benefit from extra support right now: {', '.join(focus[:3])}. Targeted practice, small-group time and regular check-ins can help rebuild confidence.")
        watch = analysis.get("engagement_watch") or {}
        if watch.get("triggered"):
            parts.append("Some engagement indicators, including attendance and submission patterns, have softened together over recent terms — a conversation with the student and family is recommended.")
        parts.append("Indicators support conversation and are not a final judgement of the student.")
        return " ".join(parts)
    except Exception:
        return "Summary generated from the student's record. Indicators support conversation and are not a final judgement of the student."


# ================================ REPORT PDF (A4 portrait, 4 pages, print-safe) ================================
import base64
import io

FONTS_DIR = "/home/z/my-project/mini-services/analytics/fonts"
LOGO_PATH = f"{FONTS_DIR}/learnx-logo.png"

AR_REPORT = {
    "Student Academic Journey Report": "تقرير المسيرة الأكاديمية للطالب",
    "Executive Summary": "الملخص التنفيذي",
    "Academic Journey": "المسيرة الأكاديمية",
    "Improved Areas": "مجالات التحسن",
    "Areas Needing Support": "مجالات تحتاج إلى دعم",
    "Engagement Indicators": "مؤشرات المشاركة",
    "Action Plan": "خطة العمل",
    "Acknowledgement": "الإقرار",
    "Attendance": "الحضور",
    "Submissions": "تسليم الواجبات",
    "Participation": "المشاركة الصفية",
    "Co-curricular": "الأنشطة",
}

CLASSIFICATION_STYLE = {
    "Improved": ("bg-i", "▲"),
    "Stable": ("bg-s", "▶"),
    "Lacking": ("bg-l", "▼"),
    "Needs Attention": ("bg-n", "▼▼"),
    "Transition Year": ("bg-t", "≈"),
    "Not available": ("bg-na", "·"),
}


def _qr(text):
    try:
        import qrcode
        img = qrcode.make(text, box_size=3, border=1)
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
    except Exception:
        return ""


def _arrow(cls):
    return CLASSIFICATION_STYLE.get(cls, ("bg-na", "·"))[1]


def _heat(pct):
    if pct is None:
        return "bg-na"
    if pct >= 80:
        return "bg-h1"
    if pct >= 65:
        return "bg-h2"
    if pct >= 50:
        return "bg-h3"
    return "bg-h4"


def render_progress_report_html(analysis, student, meta, options=None, for_web=False):
    """4-page A4 portrait report. options: {version_type: PARENT|TEACHER|PRINCIPAL, language, serial_no, report_date, narrative, sections}"""
    options = options or {}
    version = options.get("version_type", "TEACHER")
    lang = options.get("language", "en")
    rtl = lang == "ar"
    serial = options.get("serial_no", "")
    narrative_text = options.get("narrative") or narrative(analysis)
    show_cohort = version == "PRINCIPAL"
    simple = version == "PARENT"

    journey = analysis.get("journey", [])
    subjects = analysis.get("subject_results", [])
    watch = analysis.get("engagement_watch", {})
    strongest = analysis.get("strongest", [])
    weakest = analysis.get("weakest", [])

    logo_b64 = ""
    try:
        with open(LOGO_PATH, "rb") as f:
            logo_b64 = "data:image/png;base64," + base64.b64encode(f.read()).decode()
    except Exception:
        pass

    # heatmap: subject × grade
    fam_levels = {}
    for s in subjects:
        fam_levels[s["family"]] = {e["level"]: e for e in s["evidence"]}
    levels = [j["level"] for j in journey]
    hm_rows = ""
    for s in sorted(subjects, key=lambda x: x["family"]):
        cells = ""
        for lv in levels:
            e = fam_levels[s["family"]].get(lv)
            # per-grade year aggregate of that subject
            pcts = [x["pct"] for x in s["evidence"] if x["level"] == lv and x["pct"] is not None]
            val = round(sum(pcts) / len(pcts), 0) if pcts else None
            cells += (f'<td class="hm {_heat(val)}">{int(val) if val is not None else "—"}</td>')
        hm_rows += (f'<tr><td class="sname">{s["family"]}<span class="arr">{_arrow(s["classification"])}</span></td>{cells}'
                    f'<td class="sname">{s["classification"]}</td></tr>')
    hm_head = "".join(f'<th>G{lv}</th>' for lv in levels)

    # journey bars
    bars = ""
    maxp = max([j["overall_pct"] or 0 for j in journey] + [1])
    for j in journey:
        w = int((j["overall_pct"] or 0) * 100 / maxp)
        bars += (f'<div class="jrow"><span class="jy">G{j["level"]} · {j["year"]}</span>'
                 f'<div class="jbar"><div class="jfill" style="width:{w}%"></div></div>'
                 f'<span class="jv">{j["overall_pct"] if j["overall_pct"] is not None else "—"}</span></div>')

    def subj_block(s, kind):
        ev = s["evidence"]
        frm = ev[0] if ev else {}
        to = ev[-1] if ev else {}
        cohort = f' · cohort avg {to.get("cohort_avg")}%' if show_cohort and to.get("cohort_avg") is not None else ""
        pctile = f' · percentile {to.get("percentile"):.0f}' if show_cohort and to.get("percentile") is not None else ""
        reason = s.get("transition_note") or ""
        return f'''<div class="find">
          <div class="fh"><b>{s["family"]}</b> <span class="chip {CLASSIFICATION_STYLE.get(s["classification"], ("bg-na",""))[0]}">{s["classification"]}</span></div>
          <div class="fd">{frm.get("year","—")} (G{frm.get("level","—")}) <b>{frm.get("pct","—")}%</b> → {to.get("year","—")} (G{to.get("level","—")}) <b>{to.get("pct","—")}%</b>{cohort}{pctile}</div>
          <div class="fe">Evidence: {"; ".join(f"G{e['level']} {e['term']} {e['pct']}%" for e in ev[:6])}{"…" if len(ev) > 6 else ""}</div>
          {f'<div class="fe">{reason}</div>' if reason else ''}
        </div>'''

    improved_html = "".join(subj_block(s, "i") for s in subjects if s["classification"] == "Improved")
    support_html = "".join(subj_block(s, "l") for s in subjects if s["classification"] in ("Lacking", "Needs Attention", "Transition Year"))

    # engagement
    sig_names = {"ATTENDANCE": "Attendance", "SUBMISSIONS": "Assignment submissions", "PARTICIPATION": "Class participation", "COCURRICULAR": "Co-curricular involvement"}
    eng_html = ""
    for sig in watch.get("signals", []):
        name = sig_names.get(sig["type"], sig["type"])
        series = " → ".join(f"{s['value']:g}" for s in sig["series"][-6:])
        eng_html += (f'<div class="erow"><span class="en">{name}</span><span class="ev">{series}</span>'
                     f'<span class="ec {"down" if sig["worsening"] else ""}">{"declining" if sig["worsening"] else "steady"}</span></div>')
    watch_html = ""
    if watch.get("triggered"):
        wl = ", ".join(sig_names.get(x, x).lower() for x in watch["declining_signals"])
        watch_html = f'''<div class="watchbox"><b>Engagement indicator</b> — {wl} have moved together over multiple terms.
        This is an indicator for conversation, not a diagnosis or a judgement of the student.</div>'''

    version_note = {"PARENT": "Parent version — simplified summary, positive framing", "TEACHER": "Teacher version — full analytics", "PRINCIPAL": "Principal version — includes cohort comparison"}[version]
    title = "Student Academic Journey Report"
    if lang == "ar":
        title = AR_REPORT.get(title, title)

    css_dir = 'direction:rtl;' if rtl else ''
    html = f'''<!DOCTYPE html><html lang="{lang}"><head><meta charset="utf-8"/>
<style>
@page {{ size: A4 portrait; margin: 12mm 11mm 13mm 11mm;
  @bottom-right {{ content: "Serial: {serial} — Page " counter(page) " of " counter(pages); font-size: 7pt; color: #555; }}
  @bottom-left {{ content: "Silver Oak High School — confidential student record"; font-size: 7pt; color: #999; }} }}
@font-face {{ font-family: 'Naskh'; src: {('url(/fonts/NotoNaskhArabic-Regular.ttf)' if for_web else 'url(file://%s/NotoNaskhArabic-Regular.ttf)' % FONTS_DIR)}; }}
body {{ font-family: 'Naskh', 'DejaVu Sans', sans-serif; font-size: 9.3pt; color: #1a1a1a; margin: 0; {css_dir} }}
.page {{ page-break-after: always; }}
.page:last-child {{ page-break-after: auto; }}
.rhead {{ display: flex; justify-content: space-between; align-items: center; border-bottom: 2pt solid #233; padding-bottom: 4pt; }}
.rhead img {{ height: 30px; }}
.rhead .rt {{ font-size: 14pt; font-weight: bold; text-align: center; flex: 1; }}
.rhead .rq {{ text-align: center; }}
.rhead .rq img {{ height: 52px; }}
.meta {{ font-size: 8pt; color: #555; text-align: center; margin-top: 2pt; }}
h2 {{ font-size: 11pt; border-bottom: 1pt solid #99a; padding-bottom: 2pt; margin: 10pt 0 5pt 0; }}
.sprofile {{ display: flex; flex-wrap: wrap; margin-top: 5pt; border: 0.8pt solid #456; }}
.sp {{ width: 25%; padding: 3pt 6pt; border: 0.4pt solid #9ab; font-size: 8.6pt; }}
.sp b {{ display: block; font-size: 7.4pt; color: #567; text-transform: uppercase; }}
.execbox {{ border: 1pt solid #456; background: #f6f7fb; padding: 6pt 8pt; margin-top: 7pt; }}
.execbox .tr {{ display: inline-block; border: 0.8pt solid #456; padding: 1pt 6pt; font-weight: bold; font-size: 8.6pt; }}
.kv {{ display: flex; gap: 8pt; margin-top: 5pt; flex-wrap: wrap; }}
.kv div {{ flex: 1; min-width: 110pt; border: 0.6pt solid #9ab; padding: 3pt 6pt; font-size: 8.4pt; }}
.narr {{ margin-top: 5pt; font-size: 8.8pt; line-height: 1.5; text-align: justify; }}
.jrow {{ display: flex; align-items: center; gap: 6pt; margin-top: 3pt; }}
.jy {{ width: 90pt; font-size: 8.2pt; }}
.jbar {{ flex: 1; background: #e8e8e8; height: 9pt; }}
.jfill {{ background: #444; height: 9pt; }}
.jv {{ width: 34pt; text-align: right; font-weight: bold; font-size: 8.4pt; }}
table.hmtable {{ width: 100%; border-collapse: collapse; margin-top: 4pt; }}
.hmtable th, .hmtable td {{ border: 0.5pt solid #888; padding: 2pt 3pt; font-size: 8pt; text-align: center; }}
.hmtable th {{ background: #eef0f4; }}
.sname {{ text-align: left; font-weight: 600; white-space: nowrap; }}
.arr {{ color: #555; margin-left: 3pt; }}
.bg-h1 {{ background: #d9ead9; }} .bg-h2 {{ background: #eff6dd; }} .bg-h3 {{ background: #fdf2d0; }} .bg-h4 {{ background: #f8d9d4; }}
.bg-na {{ background: #f2f2f2; color: #999; }}
.chip {{ font-size: 7pt; font-weight: bold; padding: 0.5pt 4pt; border: 0.6pt solid #666; }}
.bg-i {{ background: #d9ead9; }} .bg-s {{ background: #eef0f4; }} .bg-l {{ background: #f8d9d4; }} .bg-n {{ background: #f4c7c3; }} .bg-t {{ background: #fdf2d0; }}
.find {{ border: 0.7pt solid #99a; padding: 4pt 6pt; margin-top: 4pt; page-break-inside: avoid; }}
.fh {{ font-size: 9pt; }}
.fd {{ font-size: 8.4pt; margin-top: 1.5pt; }}
.fe {{ font-size: 7.6pt; color: #567; margin-top: 1pt; }}
.watchbox {{ border: 1pt solid #b66; background: #fdf3f2; padding: 5pt 7pt; margin-top: 5pt; font-size: 8.6pt; }}
.erow {{ display: flex; gap: 6pt; border-bottom: 0.4pt dotted #99a; padding: 2.5pt 0; font-size: 8.4pt; }}
.en {{ width: 130pt; font-weight: 600; }}
.ev {{ flex: 1; }}
.ec {{ width: 60pt; text-align: right; color: #3a3; }}
.ec.down {{ color: #c33; font-weight: bold; }}
.plan {{ margin-top: 4pt; }}
.plan table {{ width: 100%; border-collapse: collapse; }}
.plan th, .plan td {{ border: 0.5pt solid #888; padding: 3pt 5pt; font-size: 8.4pt; text-align: left; }}
.plan th {{ background: #eef0f4; }}
.acks {{ display: flex; gap: 10pt; margin-top: 14pt; }}
.ack {{ flex: 1; border-top: 0.8pt solid #333; padding-top: 2pt; font-size: 8pt; text-align: center; }}
.confnote {{ margin-top: 8pt; font-size: 7.6pt; color: #556; border-top: 0.6pt solid #99a; padding-top: 3pt; text-align: center; }}
.vnote {{ font-size: 7.6pt; color: #667; font-style: italic; }}
</style></head><body>

<!-- PAGE 1 -->
<div class="page">
  <div class="rhead">
    <div>{'<img src="' + logo_b64 + '"/>' if logo_b64 else ''}</div>
    <div class="rt">{title}</div>
    <div class="rq"><img src="{_qr(serial or "LearnX")}"/><div class="vnote">scan to verify</div></div>
  </div>
  <div class="meta">Grades {analysis.get("from_level")}–{analysis.get("to_level")} · Report date: {options.get("report_date","")} · Serial: {serial} · {version_note}</div>
  <div class="sprofile">
    <div class="sp"><b>Student</b>{student.get("full_name","")}</div>
    <div class="sp"><b>Admission No</b>{student.get("admission_no","")}</div>
    <div class="sp"><b>Current class</b>{student.get("grade","")} - {student.get("section","")}</div>
    <div class="sp"><b>Years at school</b>{len(journey)}</div>
    <div class="sp"><b>Class teacher</b>{student.get("class_teacher","")}</div>
    <div class="sp"><b>Civil ID</b>{student.get("civil_id","") or "—"}</div>
    <div class="sp"><b>Date of birth</b>{student.get("dob","")}</div>
    <div class="sp"><b>Nationality</b>{student.get("nationality","")}</div>
  </div>
  <h2>Executive Summary</h2>
  <div class="execbox">
    <span class="tr">{analysis.get("overall_trend","")}</span>
    <div class="kv">
      <div><b>Top strengths</b><br/>{", ".join(strongest[:3]) or "—"}</div>
      <div><b>Top focus areas</b><br/>{", ".join(weakest[:3]) or "—"}</div>
      <div><b>Engagement indicator</b><br/>{"Watch — see page 3" if watch.get("triggered") else "Steady"}</div>
      <div><b>Consistency score</b><br/>{analysis.get("consistency_score") or "—"}</div>
    </div>
    <div class="narr">{narrative_text}</div>
  </div>
</div>

<!-- PAGE 2 -->
<div class="page">
  <h2>Academic Journey — overall % by grade</h2>
  {bars}
  <h2>Subject × Grade heatmap (percentages{", with cohort context" if show_cohort else ""})</h2>
  <table class="hmtable">
    <tr><th class="sname">Subject</th>{hm_head}<th>Trend</th></tr>
    {hm_rows}
  </table>
  <div class="vnote">Colour works in B/W print: darker green = stronger, red = weakest, grey = not available. Arrows: ▲ improving, ▶ stable, ▼ declining, ▼▼ sudden drop, ≈ transition year.</div>
</div>

<!-- PAGE 3 -->
<div class="page">
  <h2>Improved Areas</h2>
  {improved_html or '<div class="fe">No subject meets the "Improved" criteria in this range — steady performance across subjects.</div>'}
  <h2>Areas Needing Support</h2>
  {support_html or '<div class="fe">No subject is currently below the support threshold in this range.</div>'}
  <h2>Engagement Indicators</h2>
  {eng_html or '<div class="fe">Engagement data not available for this range.</div>'}
  {watch_html}
</div>

<!-- PAGE 4 -->
<div class="page">
  <h2>Teacher &amp; Counsellor Observations</h2>
  <div class="fe">{options.get("observations") or "To be completed by the class teacher during review."}</div>
  <h2>Recommended Action Plan</h2>
  <div class="plan">
    <table>
      <tr><th style="width:18%">For</th><th>Action</th><th style="width:22%">Review date</th></tr>
      <tr><td>School</td><td>{options.get("plan_school") or "Small-group support for focus subjects; monitor progress monthly through class teacher."}</td><td>{options.get("review_date") or "End of next term"}</td></tr>
      <tr><td>Student</td><td>{options.get("plan_student") or "Weekly practice routine for focus subjects; use the school's support sessions."}</td><td>{options.get("review_date") or "End of next term"}</td></tr>
      <tr><td>Parents</td><td>{options.get("plan_parent") or "Regular check-ins at home on attendance, submissions and sleep routine; stay in touch with the class teacher."}</td><td>{options.get("review_date") or "End of next term"}</td></tr>
    </table>
  </div>
  <h2>Acknowledgement</h2>
  <div class="acks">
    <div class="ack">Class Teacher<br/><br/><br/>Signature &amp; date</div>
    <div class="ack">Principal<br/><br/><br/>Signature &amp; date</div>
    <div class="ack">Parent / Guardian<br/><br/><br/>Signature &amp; date</div>
  </div>
  <div class="confnote">Confidential — for the named recipients only. Indicators support conversation and are not a final judgement of the student.</div>
</div>
</body></html>'''
    return html


def render_progress_pdf(html):
    from weasyprint import HTML
    kw = {}
    try:
        import weasyprint
        from packaging import version
        if version.parse(weasyprint.__version__) >= version.parse("57"):
            kw["pdf_variant"] = "pdf/a-3b"
    except Exception:
        pass
    return HTML(string=html).write_pdf(**kw)
