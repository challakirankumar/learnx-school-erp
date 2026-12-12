"""
LearnX — Transcript Engine (Module B, Kuwait MOE-aligned)
- Calculation engine: grand totals, percentage, weighted cumulative average (grade weights),
  rounding half-up to 2 decimals, final computed from UNROUNDED values (setting),
  letter scale (90-100 A ... <60 F, pass 50%), 4.00 GPA mode, pass rule per subject min + grand min.
- Template renderer: JSON schema → HTML (A4 landscape, RTL/bilingual capable, embedded fonts,
  watermark by copy type, QR verification, serial on every page, auto-shrink headers,
  marks never wrap, grade band never splits across pages).
- PDF: weasyprint HTML→PDF (PDF/A variant when supported).
- Acceptance test with the specified synthetic data.
"""
import base64
import io
import json
from decimal import Decimal, ROUND_HALF_UP

FONTS_DIR = "/home/z/my-project/mini-services/analytics/fonts"
LOGO_PATH = f"{FONTS_DIR}/learnx-logo.png"

AR = {
    "State of Kuwait": "دولة الكويت",
    "Ministry of Education": "وزارة التربية",
    "General Directorate of Private Education": "الإدارة العامة للتعليم الخاص",
    "Completion Certificate of Secondary Stage": "شهادة إتمام المرحلة الثانوية",
    "Scholastic Year": "العام الدراسي",
    "Section / Track": "القسم",
    "Session": "الفصل",
    "Name": "الاسم",
    "Civil ID": "الرقم المدني",
    "Seat No.": "رقم الجلوس",
    "School": "المدرسة",
    "Nationality": "الجنسية",
    "Date of Birth": "تاريخ الميلاد",
    "Place of Birth": "مكان الميلاد",
    "Max": "الأعلى",
    "Min": "الأدنى",
    "Mark": "الدرجة",
    "Grand Total": "المجموع الكلي",
    "Percentage": "النسبة المئوية",
    "Cumulative Average": "المعدل التراكمي",
    "Final Cumulative Average": "المعدل التراكمي النهائي",
    "Elective": "اختياري",
    "Print Date": "تاريخ الطباعة",
    "Confer Date": "تاريخ المنح",
    "Grade": "الصف",
    "Electives legend": "بيان المواد الاختيارية",
}

GRADE_AR = {1: "الأول", 2: "الثاني", 3: "الثالث", 4: "الرابع", 5: "الخامس", 6: "السادس",
            7: "السابع", 8: "الثامن", 9: "التاسع", 10: "العاشر", 11: "الحادي عشر", 12: "الثاني عشر"}


# ------------------------------------------------------------------ calculations
def r2(x):
    """Round half-up to 2 decimals, returned as float."""
    return float(Decimal(str(x)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def letter_grade(pct, scale=None):
    scale = scale or [(90, "A"), (80, "B"), (70, "C"), (60, "D"), (0, "F")]
    for lo, g in scale:
        if pct >= lo:
            return g
    return "F"


def gpa_point(pct):
    g = letter_grade(pct)
    return {"A": 4.0, "B": 3.0, "C": 2.0, "D": 1.0, "F": 0.0}[g]


def compute_transcript(bands, weights, options=None):
    """
    bands: [{grade (level int), academic_year (name), subjects: [{name, label_en, label_ar,
              obtained, max, min, is_elective, elective_slot}], }]
    weights: {grade_level: weight_pct} (must total 100 for weighted mode)
    Returns full calculation dict with per-grade and final numbers (unrounded kept + rounded 2dp).
    """
    options = options or {}
    out = {"grades": [], "weights": dict(weights), "pass_all": True, "warnings": []}
    weighted_sum_unrounded = 0.0
    total_weight = 0.0
    for b in bands:
        subs = b["subjects"]
        obtained = sum(float(s["obtained"] or 0) for s in subs)
        maxm = sum(float(s["max"] or 0) for s in subs)
        minm = sum(float(s["min"] or 0) for s in subs)
        pct_unrounded = (obtained / maxm * 100.0) if maxm else 0.0
        pct = r2(pct_unrounded)
        w = float(weights.get(b["grade"], 0))
        weighted_unrounded = pct_unrounded * w / 100.0
        weighted_sum_unrounded += weighted_unrounded
        total_weight += w
        subject_pass = all(
            (float(s["obtained"] or 0) >= float(s["min"] or 0)) or float(s["min"] or 0) == 0
            for s in subs
        )
        grand_pass = (obtained >= minm) if minm > 0 else True
        passed = subject_pass and grand_pass
        out["pass_all"] = out["pass_all"] and passed
        out["grades"].append({
            "grade": b["grade"],
            "academic_year": b["academic_year"],
            "subjects": subs,
            "obtained": r2(obtained), "max": r2(maxm), "min": r2(minm),
            "percentage": pct,
            "percentage_unrounded": pct_unrounded,
            "weighted": r2(weighted_unrounded),
            "weighted_unrounded": weighted_unrounded,
            "letter": letter_grade(pct_unrounded),
            "gpa": round(gpa_point(pct_unrounded), 2),
            "subject_pass": subject_pass, "grand_pass": grand_pass, "passed": passed,
        })
    if total_weight > 0:
        out["final_cumulative_unrounded"] = weighted_sum_unrounded
        out["final_cumulative_average"] = r2(weighted_sum_unrounded)
        out["final_letter"] = letter_grade(weighted_sum_unrounded)
        out["final_gpa"] = round(gpa_point(weighted_sum_unrounded), 2)
    else:
        out["final_cumulative_average"] = None
    return out


def acceptance_test():
    """Synthetic acceptance test per spec:
    Grade 10 = 491.50/500, Grade 11 = 448/680, Grade 12 = 500/660
    → percentages 98.30, 65.88, 75.76; cumulative 9.83, 13.18, 53.03; final 76.04"""
    def band(grade, marks, maxes):
        return {"grade": grade, "academic_year": f"20{24+grade-10}-{25+grade-10}",
                "subjects": [
                    {"name": f"Subject{i+1}", "obtained": m, "max": mx, "min": round(mx * 0.33)}
                    for i, (m, mx) in enumerate(zip(marks, maxes))
                ]}
    b10 = band(10, [99.5, 98, 97.5, 99, 97.5], [100, 100, 100, 100, 100])          # 491.50/500
    b11 = band(11, [70, 72, 74, 76, 78, 78], [100, 100, 120, 120, 120, 120])        # 448/680
    b12 = band(12, [80, 80, 84, 84, 86, 86], [100, 100, 120, 120, 120, 100])        # 500/660
    assert sum(s["obtained"] for s in b10["subjects"]) == 491.5
    assert sum(s["max"] for s in b11["subjects"]) == 680
    assert sum(s["obtained"] for s in b12["subjects"]) == 500
    calc = compute_transcript([b10, b11, b12], {10: 10.0, 11: 20.0, 12: 70.0})
    g = {x["grade"]: x for x in calc["grades"]}
    expected = {
        "g10_pct": 98.30, "g11_pct": 65.88, "g12_pct": 75.76,
        "g10_cum": 9.83, "g11_cum": 13.18, "g12_cum": 53.03, "final": 76.04,
    }
    actual = {
        "g10_pct": g[10]["percentage"], "g11_pct": g[11]["percentage"], "g12_pct": g[12]["percentage"],
        "g10_cum": g[10]["weighted"], "g11_cum": g[11]["weighted"], "g12_cum": g[12]["weighted"],
        "final": calc["final_cumulative_average"],
    }
    ok = all(abs(expected[k] - actual[k]) < 0.005 for k in expected)
    return {"passed": ok, "expected": expected, "actual": actual,
            "detail": {10: {"obtained": g[10]["obtained"], "max": g[10]["max"]},
                       11: {"obtained": g[11]["obtained"], "max": g[11]["max"]},
                       12: {"obtained": g[12]["obtained"], "max": g[12]["max"]}}}


# ------------------------------------------------------------------ QR + helpers
def qr_png_data_url(text, box_size=4):
    try:
        import qrcode
        img = qrcode.make(text, box_size=box_size, border=1)
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
    except Exception:
        return ""


def arabic_indic(n):
    """Convert western digits in a string to Arabic-Indic numerals."""
    return str(n).translate(str.maketrans("0123456789.", "٠١٢٣٤٥٦٧٨٩٫"))


def num(v, numerals="western", dec=2):
    if v is None:
        return "—"
    s = f"{v:.{dec}f}" if isinstance(v, (int, float)) else str(v)
    return arabic_indic(s) if numerals == "arabic-indic" else s


def esc(s):
    return str(s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def L(label, lang):
    if lang == "en":
        return esc(label)
    if lang == "ar":
        return esc(AR.get(label, label))
    return f'{esc(label)}<br/><span class="ar">{esc(AR.get(label, label))}</span>'


# ------------------------------------------------------------------ HTML renderer
def render_transcript_html(data, template, options=None, for_web=False):
    """
    data: {student{full_name,civil_id,seat_no,school,nationality,dob,place_of_birth,academic_track,
            session,scholastic_year}, calc (from compute_transcript), serial_no, copy_type,
            purpose, print_date, confer_date, qr_url, signed_by, remarks, electives_by_grade}
    template: transcript_templates row (schema_json parsed)
    options: {language: en|ar|bilingual, display_mode, numerals, orientation}
    """
    options = options or {}
    lang = options.get("language", "en")
    numerals = options.get("numerals", "western")
    display = options.get("display_mode", "percentage")
    rtl = lang == "ar"
    # Arabic Naskh font embedding (weasyprint reads file:// URLs; browsers fall back to system fonts)
    _font_dir = "/home/z/my-project/mini-services/analytics/fonts"
    _naskh = f"url('file://{_font_dir}/NotoNaskhArabic-Regular.ttf')"
    _naskh_b = f"url('file://{_font_dir}/NotoNaskhArabic-Bold.ttf')"
    font_src = _naskh if not for_web else "local('Noto Naskh Arabic'), local('Naskh')"
    font_src_b = _naskh_b if not for_web else "local('Noto Naskh Arabic'), local('Naskh')"
    schema = template.get("schema_json") if isinstance(template, dict) else getattr(template, "schema_json", None)
    if isinstance(schema, str):
        schema = json.loads(schema)
    schema = schema or {}
    header = schema.get("header", {})
    student = data.get("student", {})
    calc = data.get("calc", {})
    copy_type = data.get("copy_type", "Draft")
    serial = data.get("serial_no", "")
    qr = qr_png_data_url(data.get("qr_url") or serial or "LearnX")

    def hdr_left():
        lines = header.get("left", ["State of Kuwait", "Ministry of Education", "General Directorate of Private Education"])
        if lang == "ar":
            lines = header.get("left_ar", lines)
        return "".join(f"<div>{esc(x)}</div>" for x in lines)

    def hdr_right():
        tpl_lines = header.get("right", ["Scholastic Year: {scholastic_year}", "Section / Track: {track}", "Session: {session}"])
        if lang == "ar":
            tpl_lines = header.get("right_ar", tpl_lines)
        vals = {"scholastic_year": student.get("scholastic_year", ""), "track": student.get("academic_track", ""),
                "session": student.get("session", "")}
        return "".join(f"<div>{esc(x.format(**vals))}</div>" for x in tpl_lines)

    title = header.get("title", "Completion Certificate of Secondary Stage")
    if lang == "ar":
        title = header.get("title_ar", title)
    elif lang == "bilingual":
        title = f'{esc(header.get("title", title))}<br/><span class="ar">{esc(header.get("title_ar", ""))}</span>'
    cert = header.get("certification", "")
    if lang == "ar":
        cert = header.get("certification_ar", cert)
    elif lang == "bilingual":
        cert = f'{esc(cert)}<br/><span class="ar">{esc(header.get("certification_ar", ""))}</span>'

    logo_b64 = ""
    try:
        with open(LOGO_PATH, "rb") as f:
            logo_b64 = "data:image/png;base64," + base64.b64encode(f.read()).decode()
    except Exception:
        pass

    # student block fields
    fields = [
        ("Name", student.get("full_name", "")),
        ("Civil ID", student.get("civil_id", "")),
        ("Seat No.", student.get("seat_no", "")),
        ("School", student.get("school", "")),
        ("Nationality", student.get("nationality", "")),
        ("Date of Birth", student.get("dob", "")),
        ("Place of Birth", student.get("place_of_birth", "")),
    ]
    student_html = "".join(
        f'<div class="sf"><span class="sfl">{L(k, lang)}</span><span class="sfv">{esc(v)}</span></div>'
        for k, v in fields
    )

    # grade bands — reference layout: left cell = grade + year; Row 1 = Max | Min (per subject);
    # Row 2 = Mark (2 decimals); right cells = Grand Total (max/min above, obtained below),
    # Percentage, Cumulative Average (weighted). Headers auto-shrink, marks never wrap.
    bands_html = ""
    for g in calc.get("grades", []):
        subs = g["subjects"]
        n = len(subs)
        font_px = 8.8 if n <= 8 else 8.0 if n <= 11 else 6.9
        mm_px = font_px - 1.8
        head_cells = "".join(
            f'<th class="subj" style="font-size:{font_px}pt"><span>{esc(s.get("label_" + ("ar" if lang == "ar" else "en")) or s.get("name") or s.get("subject", ""))}</span>'
            f'<div class="mm" style="font-size:{mm_px}pt">{num(s.get("max", 0), numerals, 0)} | {num(s.get("min", 0), numerals, 0)}</div></th>'
            for s in subs
        )
        if display == "percentage":
            mark_cells = "".join(f'<td class="mk">{num(s.get("obtained", 0), numerals, 2)}</td>' for s in subs)
            gt_disp = num(g.get("obtained", 0), numerals, 2)
            pct_disp = f'{num(g["percentage"], numerals, 2)}%'
        elif display == "letter":
            mark_cells = "".join(
                f'<td class="mk">{letter_grade((s.get("obtained",0) / s["max"] * 100) if s.get("max") else 0) if s.get("max") else "—"}</td>'
                for s in subs)
            gt_disp = g.get("letter", "—")
            pct_disp = f'{num(g["percentage"], numerals, 2)}%'
        else:  # gpa
            mark_cells = "".join(
                f'<td class="mk">{num(gpa_point((s.get("obtained",0) / s["max"] * 100) if s.get("max") else 0), numerals, 1) if s.get("max") else "—"}</td>'
                for s in subs)
            gt_disp = num(g.get("gpa"), numerals, 2)
            pct_disp = f'{num(g["percentage"], numerals, 2)}%'
        grade_label = f'Grade {g["grade"]}'
        year_label = g.get("academic_year", "")
        if lang == "ar":
            grade_label = f'الصف {GRADE_AR.get(g["grade"], g["grade"])}'
        cum_val = num(g.get("weighted"), numerals, 2)
        bands_html += f'''
        <table class="band">
          <tr>
            <th class="gl" rowspan="2"><div class="gl1">{esc(grade_label)}</div><div class="gl2">{esc(year_label)}</div></th>
            {head_cells}
            <th class="tt" style="font-size:{font_px}pt"><span>{L("Grand Total", lang)}</span><div class="mm" style="font-size:{mm_px}pt">{num(g.get("max", 0), numerals, 0)} | {num(g.get("min", 0), numerals, 0)}</div></th>
            <th class="tt" rowspan="2"><span>{L("Percentage", lang)}</span><div class="big">{pct_disp}</div></th>
            <th class="tt" rowspan="2"><span>{L("Cumulative Average", lang)}</span><div class="big">{cum_val}</div></th>
          </tr>
          <tr>
            {mark_cells}
            <td class="mk gt" style="font-size:{font_px + 0.6}pt">{gt_disp}</td>
          </tr>
        </table>'''

    # electives legend per grade
    electives = data.get("electives_by_grade") or {}
    el_html = ""
    for glv, names in electives.items():
        if names:
            el_html += f'<div><b>{esc("Grade " + str(glv))}:</b> {esc(", ".join(names))}</div>'

    final_avg = calc.get("final_cumulative_average")
    final_disp = f'{num(final_avg, numerals, 2)}%' if final_avg is not None else "—"
    validity = schema.get("footer", {}).get(
        "validity", "This Certificate Is Valid Only If Fees Are Paid and Accredited and Sealed By The Ministry of Education")
    signed_by = data.get("signed_by") or []
    sig_html = "".join(f'<div class="sig"><div class="sigline"></div><div class="sigrole">{esc(s.get("role",""))}</div><div class="signame">{esc(s.get("name",""))}</div></div>' for s in signed_by)

    css_lang = 'direction:rtl;' if rtl else ''
    ar_class = 'rtl' if rtl else 'ltr'

    html = f'''<!DOCTYPE html>
<html lang="{lang}"><head><meta charset="utf-8"/>
<style>
@page {{ size: A4 landscape; margin: 7mm 8mm 10mm 8mm;
  @bottom-right {{ content: "Serial: {serial}  •  Page " counter(page) " of " counter(pages); font-size: 7.5pt; color: #444; font-family: DejaVu Sans; }}
  @bottom-left {{ content: "Generated by LearnX — verify at the QR code"; font-size: 7pt; color: #999; font-family: DejaVu Sans; }} }}
@font-face {{ font-family: 'Naskh'; src: {font_src}; }}
@font-face {{ font-family: 'Naskh'; font-weight: bold; src: {font_src_b}; }}
* {{ box-sizing: border-box; }}
body {{ font-family: 'Naskh', 'DejaVu Sans', sans-serif; font-size: 9.5pt; color: #111; margin: 0; {css_lang} }}
.rtl {{ direction: rtl; text-align: right; }}
.sheet {{ position: relative; width: 100%; min-height: 175mm; }}
.wm {{ position: absolute; top: 42%; left: 50%; width: 500pt; margin-left: -250pt; text-align: center;
  transform: rotate(-22deg); font-size: 42pt; font-weight: bold; color: rgba(110,110,110,0.15);
  letter-spacing: 6px; z-index: 9; text-transform: uppercase; white-space: nowrap; }}
.hdr {{ display: flex; justify-content: space-between; align-items: center; border-bottom: 2pt solid #111; padding-bottom: 3pt; position: relative; z-index: 1; }}
.hdr .l {{ width: 32%; font-size: 8.4pt; line-height: 1.45; display: flex; align-items: flex-start; }}
.hdr .r {{ width: 28%; font-size: 8.4pt; line-height: 1.45; }}
.hdr .r {{ text-align: {('right' if not rtl else 'left')}; }}
.hdr .c {{ text-align: center; flex: 1; }}
.hdr .c img {{ height: 30px; object-fit: contain; margin-bottom: 1pt; }}
.hdr .c .t1 {{ font-size: 13pt; font-weight: bold; letter-spacing: 0.3px; }}
.hdr .c .t2 {{ font-size: 8pt; margin-top: 1pt; }}
.cert {{ font-size: 8.2pt; margin: 3pt 0 2pt 0; text-align: justify; position: relative; z-index: 1; }}
.sblock {{ display: flex; flex-wrap: wrap; border: 0.8pt solid #111; margin-top: 2.5pt; position: relative; z-index: 1; }}
.sf {{ width: 25%; display: flex; border: 0.4pt solid #999; padding: 1.2pt 4pt; font-size: 8pt; }}
.sfl {{ width: 42%; font-weight: bold; }}
.sfv {{ flex: 1; }}
.band {{ width: 100%; border-collapse: collapse; margin-top: 3.5pt; border: 1.2pt solid #111; table-layout: fixed; position: relative; z-index: 1; page-break-inside: avoid; }}
.band th, .band td {{ border: 0.5pt solid #666; padding: 1pt 1.5pt; text-align: center; overflow: hidden; }}
.band .subj span {{ display: block; line-height: 1.12; word-break: break-word; }}
.band .mm {{ color: #444; margin-top: 0.5pt; }}
.band .gl {{ width: 56pt; background: #f2f2f2; font-weight: bold; font-size: 8.4pt; }}
.band .gl2 {{ font-weight: normal; font-size: 7.6pt; }}
.band .tt {{ background: #f2f2f2; }}
.band .mk {{ font-weight: bold; white-space: nowrap; }}
.band .big {{ font-size: 8.8pt; font-weight: bold; margin-top: 0.5pt; }}
.band .gt {{ background: #fafafa; font-size: 9pt; }}
.band .mh {{ background: #f7f7f7; font-weight: bold; font-size: 7.6pt; }}
.band .mh-side {{ background: #f7f7f7; font-weight: bold; font-size: 7.6pt; }}
.ftr {{ display: flex; justify-content: space-between; align-items: flex-end; margin-top: 4pt; position: relative; z-index: 1; page-break-inside: avoid; }}
.ftr .el {{ width: 34%; font-size: 7.2pt; line-height: 1.45; }}
.ftr .fc {{ text-align: center; }}
.ftr .fc .fa {{ font-size: 11.5pt; font-weight: bold; border: 1pt solid #111; padding: 2.5pt 9pt; background: #f8f8f8; }}
.ftr .fs {{ width: 30%; text-align: center; }}
.stamp {{ border: 1pt dashed #777; padding: 4pt 6pt; font-size: 7pt; color: #555; margin-top: 3pt; }}
.sig {{ margin-top: 5pt; }}
.sigline {{ border-bottom: 0.8pt solid #333; margin-bottom: 2pt; height: 12pt; }}
.sigrole {{ font-size: 7.5pt; font-weight: bold; }}
.signame {{ font-size: 7.5pt; color: #333; }}
.dates {{ display: flex; justify-content: space-between; margin-top: 4pt; font-size: 8.2pt; position: relative; z-index: 1; }}
.qr {{ text-align: center; margin-{('left' if rtl else 'right')}: 4pt; }}
.qr img {{ height: 46px; }}
.qr .qs {{ font-size: 6pt; color: #555; }}
.validity {{ margin-top: 3pt; text-align: center; font-size: 7.4pt; font-weight: bold; border-top: 0.8pt solid #111; padding-top: 2pt; position: relative; z-index: 1; }}
.remarks {{ margin-top: 4pt; font-size: 8pt; position: relative; z-index: 1; }}
</style></head>
<body class="{ar_class}">
<div class="wm">{esc(copy_type)}</div>
<div class="sheet">
  <div class="hdr">
    <div class="l"><div class="qr"><img src="{qr}"/><div class="qs">Scan to verify</div></div>{hdr_left()}</div>
    <div class="c">{'<img src="' + logo_b64 + '"/>' if logo_b64 else ''}<div class="t1">{title}</div></div>
    <div class="r">{hdr_right()}</div>
  </div>
  <div class="cert">{cert}</div>
  <div class="sblock">{student_html}</div>
  {bands_html}
  <div class="ftr">
    <div class="el"><b>{L("Electives legend", lang)}</b>{el_html}</div>
    <div class="fc"><div class="fa">{L("Final Cumulative Average", lang)}: {final_disp}</div></div>
    <div class="fs">
      {sig_html or '<div class="sig"><div class="sigline"></div><div class="sigrole">' + L("Undersecretate of Examinations", lang) + '</div></div>'}
      <div class="stamp">{esc(schema.get("footer", {}).get("stamp_area", "Ministry of Education Stamp"))}</div>
    </div>
  </div>
  <div class="dates">
    <div>{L("Print Date", lang)}: {esc(data.get("print_date", ""))}</div>
    <div>{L("Confer Date", lang)}: {esc(data.get("confer_date", ""))}</div>
  </div>
  <div class="validity">{esc(validity)}</div>
  {f'<div class="remarks"><b>Remarks:</b> {esc(data.get("remarks"))}</div>' if data.get("remarks") else ''}
</div>
</body></html>'''
    return html


def render_transcript_pdf(html):
    """HTML → PDF bytes via weasyprint (PDF/A when supported)."""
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
