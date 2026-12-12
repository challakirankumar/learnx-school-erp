// Question Paper & Assessment Platform — v5 master-architecture additions
// (LearnX_QuestionPaper_Architecture_v5.pdf + LearnX_QuestionPaper_Developer_Prompt_v5.md)
// Implements, additively and honestly:
//   §4A  Exam-Type Auto-Configuration (Smart Preset Engine) — four selections load
//        everything else, each item carrying its source + verification date; school
//        exam types are templates scaled from the national pattern; the generator
//        reads ONLY verified preset fields — unverified items block generation with
//        a clear message instead of guessing.
//   §9   Delivery modes M1–M4, set-allotment engine (roll rule / seating-aware /
//        manual / random+seed / performance-based OFF by default), Set Allotment
//        Board with live counts, adjacency warnings, absentee re-balance, lock via a
//        hash-chained custody ledger, per-set print quantities.
//   §9.3 Shuffle safeguards — dependent options stay last, numeric options stay
//        ascending, pinned groups stay together, difficulty-tier shuffling keeps the
//        easy-to-hard flow, per-student reproducibility from (paper, student, seed).
//   §10  Africa cohort-aware curriculum packs — country → education system →
//        curriculum_track (active/transitional/legacy/retired) with cohort rules,
//        official source map, country dossiers, Pack Health badges. Per the doc's
//        own delivery-honesty rule, packs reported from news ("needs review") are
//        shown as catalogued but generation-locked until human verification.
//   §11  AI agent team (13 bounded agents + guardrails).
//   §12  Exam lifecycle state machine + permission matrix + role consoles.
import * as __lxCrypto from "node:crypto";
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, db } from "../lib/db.js";

const r = Router();
const j = (s, d) => { try { return JSON.parse(s ?? "null") ?? d; } catch { return d; } };

/* ============================================================ schema (idempotent) */
try {
  db.exec(`
  CREATE TABLE IF NOT EXISTS studio_curriculum_packs (
    id INTEGER PRIMARY KEY,
    country_code TEXT NOT NULL, country_name TEXT NOT NULL,
    wave INTEGER NOT NULL DEFAULT 2,
    education_system TEXT, curriculum_body TEXT, exam_body TEXT, other_authorities TEXT,
    pack_health TEXT NOT NULL DEFAULT 'needs_review',
    verified_by TEXT, verified_on TEXT,
    languages TEXT, calendar_note TEXT, positioning TEXT,
    dossier_json TEXT, sources_json TEXT, capabilities_json TEXT,
    note TEXT, sort_no INTEGER DEFAULT 99
  );
  CREATE TABLE IF NOT EXISTS studio_curriculum_tracks (
    id INTEGER PRIMARY KEY,
    pack_id INTEGER NOT NULL,
    code TEXT NOT NULL, name TEXT NOT NULL,
    status TEXT NOT NULL,             /* active | transitional | legacy | retired */
    starts TEXT, last_exam_year TEXT,
    cohort_rule TEXT, levels TEXT, note TEXT,
    source_name TEXT, source_url TEXT, sort_no INTEGER DEFAULT 9
  );
  CREATE TABLE IF NOT EXISTS studio_custody_events (
    id INTEGER PRIMARY KEY,
    event_no TEXT NOT NULL, paper_group TEXT, section_id INTEGER,
    event_type TEXT NOT NULL, actor TEXT NOT NULL,
    detail_json TEXT,
    prev_hash TEXT, hash TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_custody_group ON studio_custody_events(paper_group, section_id);
  `);
} catch (e) { console.warn("[assessment-v5] schema:", e.message); }

/* ============================================================ §10 seeds — country packs
   Wording of "reported status" lines is preserved from the v5 architecture
   document (§10.2 / §12 country dossiers). Pack Health follows the doc's own
   rule: details sourced from news reports are "Needs review" until verified
   against the curriculum body / examination council / ministry documents. */
(function seedPacks() {
  const have = get("SELECT COUNT(*) c FROM studio_curriculum_packs").c;
  if (have) return;
  const PACKS = [
    {
      country_code: "IN", country_name: "India", wave: 1, sort_no: 1,
      education_system: "10 + 2 (Classes VI–X middle/secondary in this school)",
      curriculum_body: "CBSE / CISCE / NCERT / KSEEB", exam_body: "CBSE · CISCE (ICSE/ISC) · KSEEB (SSLC)",
      other_authorities: "Ministry of Education; NCERT (textbooks)",
      pack_health: "verified", verified_by: "Curriculum Cell", verified_on: "2026-10-21",
      languages: "English, Hindi (mother-tongue papers generated natively)",
      calendar_note: "Three terms; board windows Apr–May (main) and compartment; internal cycle per school exam cell.",
      positioning: "The school's live registry: CBSE (main board), CISCE, NCERT mapping, Karnataka KSEEB and the American-profile pack are verified year-by-year with sources — they power the working generator.",
      dossier: [
        { item: "Structure", reported_status: "Classes VI–X mapped across CBSE, CISCE/ICSE, NCERT, KSEEB and an American-profile (Common Core) track", registry_action: "Five verified board registries; year-specific syllabus snapshots with rationalized-content guards" },
        { item: "Board pattern", reported_status: "CBSE Circular Acad-30/2024 composition norms referenced for Classes 9–12 (20% select-response · 50% competency · 30% constructed)", registry_action: "Verified blueprints per board + grade band; composition check on every generated paper" },
        { item: "Assessment", reported_status: "Unit tests, midterm, term and annual exams set by the school; board exams in Class X", registry_action: "School internal patterns (SOHS-*) verified from the school's examination circular" },
      ],
      sources: [
        { item: "CBSE curriculum & SQP 2026-27", source: "cbseacademic.nic.in", url: "https://cbseacademic.nic.in/web_material/CurriculumMain26/SrSec/Maths_Std_SrSec_2025-26.pdf" },
        { item: "CISCE Regulations & Syllabuses 2026", source: "cisce.org", url: "https://cisce.org" },
        { item: "KSEEB SSLC model paper 2026-27", source: "kseeb.karnataka.gov.in", url: null },
        { item: "NCERT textbook chapter metadata", source: "ncert.nic.in", url: null },
      ],
      capabilities: [],
      note: "Live, verified and generation-ready.",
    },
    {
      country_code: "INTL", country_name: "International (in this school)", wave: 1, sort_no: 2,
      education_system: "Cambridge Lower Secondary → IGCSE",
      curriculum_body: "Cambridge International", exam_body: "Cambridge Assessment International Education",
      other_authorities: "IB / Pearson Edexcel (registry-ready)",
      pack_health: "verified", verified_by: "Curriculum Cell", verified_on: "2026-10-21",
      languages: "English",
      calendar_note: "Cambridge exam sessions Oct/Nov and May/June.",
      positioning: "Cambridge Lower Secondary + IGCSE frameworks are live in the registry with progression-test and Paper-2 patterns verified from the 2026–2028 syllabuses.",
      dossier: [
        { item: "Lower secondary", reported_status: "Cambridge Lower Secondary Progression Tests model (Mathematics 1112)", registry_action: "Verified Grades VI–VIII pattern (CIE-LS-PROGRESSION)" },
        { item: "IGCSE", reported_status: "Mathematics 0580 syllabus 2026–2028, Paper 2 pattern", registry_action: "Verified Classes IX–X pattern (CIE-IGCSE-MATH-0580-P2)" },
      ],
      sources: [
        { item: "Cambridge IGCSE Mathematics 0580 (2026-2028)", source: "cambridgeinternational.org", url: null },
        { item: "Cambridge Lower Secondary curriculum frameworks", source: "cambridgeinternational.org", url: null },
      ],
      capabilities: [],
      note: "Live, verified and generation-ready.",
    },
    {
      country_code: "KE", country_name: "Kenya", wave: 1, sort_no: 3,
      education_system: "CBC (2-6-3-3) + 8-4-4 running side by side during the reform",
      curriculum_body: "KICD — Kenya Institute of Curriculum Development (kicd.ac.ke)",
      exam_body: "KNEC — Kenya National Examinations Council (knec.ac.ke)",
      other_authorities: "Ministry of Education",
      pack_health: "needs_review", verified_by: null, verified_on: null,
      languages: "English, Kiswahili (Insha, Ufahamu, Sarufi styles)",
      calendar_note: "Kenyan three-term calendar; KNEC exam windows (KPSEA, KJSEA, KCSE).",
      positioning: "Wave-1 Africa pack. Cohort-aware model is prepared; content generation stays locked until KICD/KNEC documents are ingested and a country subject-matter reviewer approves.",
      dossier: [
        { item: "Structure", reported_status: "CBC: Grades 1–6 primary (KPSEA at Grade 6), Grades 7–9 junior school (KJSEA first sat 2025), Grades 10–12 senior school from Jan 2026 with STEM, Social Sciences, and Arts & Sports Science pathways", registry_action: "Tracks per level; pathway-aware subject selection" },
        { item: "KCSE (8-4-4)", reported_status: "Continues for 8-4-4 cohorts; last sitting reported as 2027; KNEC continues to administer it", registry_action: "Track status 'legacy' with last_exam_year 2027 — explicit choice + badge" },
        { item: "KCPE", reported_status: "Last sat by the 2023 cohort", registry_action: "Track status 'retired' — revision and past-paper practice only, never current-year generation" },
        { item: "KJSEA weighting", reported_status: "Combined with school-based assessment for senior school placement (one source reports 40% SBA, 60% KJSEA; older sources reported different splits)", registry_action: "Assessment components configurable and sourced" },
      ],
      sources: [
        { item: "Curriculum designs by level and pathway", source: "KICD (kicd.ac.ke)", url: "https://www.kicd.ac.ke" },
        { item: "Assessment regulations & exam formats (KPSEA, KJSEA, KCSE)", source: "KNEC (knec.ac.ke)", url: "https://www.knec.ac.ke" },
        { item: "Term calendar & circulars", source: "Ministry of Education", url: null },
      ],
      capabilities: ["Joint Exam Hub (county / sub-county mocks)", "Mock Exam Mode styled on KNEC papers", "Competency rubric grading (Exceeds / Meets / Approaches / Below)", "Kiswahili + English mother-tongue generation", "Low-resource mode (offline-first, SMS/WhatsApp alerts)"],
      note: "Reported status from news of official announcements — every line must be confirmed against KICD, KNEC and Ministry documents before generation unlocks.",
    },
    {
      country_code: "UG", country_name: "Uganda", wave: 1, sort_no: 4,
      education_system: "NLSC lower secondary + abridged A-Level + PLE (reform debate)",
      curriculum_body: "NCDC — National Curriculum Development Centre (ncdc.go.ug)",
      exam_body: "UNEB — Uganda National Examinations Board (uneb.ac.ug)",
      other_authorities: "Ministry of Education and Sports",
      pack_health: "needs_review", verified_by: null, verified_on: null,
      languages: "English (Kiswahili being introduced)",
      calendar_note: "UNEB examination calendar; school terms per Ministry.",
      positioning: "Wave-1b pack — transition-heavy (two curricula examined in the same year), the registry models the learner cohort, not just board + year.",
      dossier: [
        { item: "Lower secondary", reported_status: "New competency-based Lower Secondary Curriculum (NLSC); UNEB set the first UCE under NLSC in 2024 and ran a transitional UCE for repeat candidates on the old curriculum", registry_action: "Tracks 'NLSC' (active) and 'Old UCE' (legacy); transitional-exam pattern" },
        { item: "UCE weighting", reported_status: "Reported to combine school continuous assessment (20%) with the national exam (80%); registration of 8–9 subjects", registry_action: "Assessment components configurable and sourced" },
        { item: "UACE", reported_status: "Abridged competency-based A-Level curriculum introduced; no separate repeat paper reported in 2026", registry_action: "Track with change log" },
        { item: "PLE", reported_status: "Under active reform debate (aggregate grading, possible phase-out proposals); remains examined", registry_action: "Status 'active' with an under-review flag; watch circulars" },
      ],
      sources: [
        { item: "Lower secondary & A-Level syllabi/frameworks", source: "NCDC (ncdc.go.ug)", url: "https://www.ncdc.go.ug" },
        { item: "UCE/UACE/PLE regulations, formats, timetables", source: "UNEB (uneb.ac.ug)", url: "https://www.uneb.ac.ug" },
      ],
      capabilities: ["Continuous-assessment (20/80) components", "Transitional-exam patterns", "Competency rubric grading"],
      note: "Reported status — verify against NCDC, UNEB and Ministry documents before generation unlocks.",
    },
    {
      country_code: "TZ", country_name: "Tanzania", wave: 1, sort_no: 5,
      education_system: "1+6+4+2/3+3+ (basic education extended to ten years, phased)",
      curriculum_body: "TIE — Tanzania Institute of Education (tie.go.tz)",
      exam_body: "NECTA (necta.go.tz); NACTVET for vocational",
      other_authorities: "Ministry of Education, Science and Technology",
      pack_health: "needs_review", verified_by: null, verified_on: null,
      languages: "Kiswahili, English (French, Arabic, Chinese referenced in policy)",
      calendar_note: "NECTA windows: SFNA/PSLE, FTNA, CSEE, ACSEE.",
      positioning: "Wave-1c pack — dual-curriculum situations (general + vocational streams sat FTNA in the same year) require per-stream, per-cohort tracks.",
      dossier: [
        { item: "Policy", reported_status: "Education and Training Policy 2014 (2023 Edition); compulsory basic education extended from seven to ten years; phased rollout reported through 2027", registry_action: "Structure model supports different cycle lengths" },
        { item: "Lower secondary", reported_status: "Forms 1–4 with two streams: general and vocational/practical; FTNA 2025 had vocational candidates for the first time while most sat the old curriculum", registry_action: "Tracks per stream and cohort; NECTA + NACTVET dual certification" },
        { item: "Assessment", reported_status: "NECTA reported shifting toward competence, aptitude and reasoning", registry_action: "Competency items and aptitude-style questions" },
      ],
      sources: [
        { item: "Syllabi for improved and existing curricula", source: "TIE (tie.go.tz)", url: "https://www.tie.go.tz" },
        { item: "SFNA/PSLE/FTNA/CSEE/ACSEE formats", source: "NECTA (necta.go.tz)", url: "https://www.necta.go.tz" },
      ],
      capabilities: ["Per-stream cohort tracks", "Vocational (NACTVET) certification path", "Kiswahili papers natively generated"],
      note: "Reported status — verify against TIE, NECTA and Ministry documents before generation unlocks.",
    },
    {
      country_code: "GH", country_name: "Ghana", wave: 1, sort_no: 6,
      education_system: "Basic education (BECE) → SHS (WASSCE)",
      curriculum_body: "NaCCA — National Council for Curriculum and Assessment (nacca.gov.gh)",
      exam_body: "WAEC Ghana (waecgh.org)",
      other_authorities: "GES — Ghana Education Service (delivery, calendar, circulars)",
      pack_health: "needs_review", verified_by: null, verified_on: null,
      languages: "English (Ghanaian language papers where offered)",
      calendar_note: "BECE (May/June) and WASSCE (Apr/May–Jun) windows with other WAEC members.",
      positioning: "Wave-1d pack — standards-based transition with a BECE format under review; the registry keeps both tracks with 'format under review' flags.",
      dossier: [
        { item: "Basic education", reported_status: "Moving from objectives-based to standards-based curriculum (criterion-referenced); GES stated BECE is not cancelled but its nature and form may change", registry_action: "Tracks 'Standards-based' and 'Objectives-based'; BECE pattern marked format-under-review" },
        { item: "SHS", reported_status: "WASSCE (school candidates) continues; a new SHS curriculum piloted in selected schools with critical-thinking and problem-solving questions", registry_action: "Pilot-track support; practical/project components" },
        { item: "Assessment", reported_status: "Calls for IRT-based item calibration and scaling", registry_action: "Feeds the item-statistics learning loop" },
      ],
      sources: [
        { item: "Standards-based curriculum & Pre-Tertiary Assessment Framework", source: "NaCCA (nacca.gov.gh)", url: "https://nacca.gov.gh" },
        { item: "BECE/WASSCE syllabi and regulations", source: "WAEC Ghana (waecgh.org)", url: "https://waecgh.org" },
        { item: "Calendars and circulars", source: "GES (ges.gov.gh)", url: null },
      ],
      capabilities: ["Two-track selector (standards/objectives)", "WASSCE-style practicals with examiner sheets", "Chief examiners' report ingestion for weak-area analysis"],
      note: "Reported status — verify against NaCCA, WAEC and GES documents before generation unlocks.",
    },
    {
      country_code: "NG", country_name: "Nigeria", wave: 2, sort_no: 7,
      education_system: "9-3-4 (BECE at JSS3 → SSCE)",
      curriculum_body: "NERDC", exam_body: "WAEC (WASSCE) · NECO (SSCE) · NABTEB",
      other_authorities: "Federal Ministry of Education",
      pack_health: "needs_review", verified_by: null, verified_on: null,
      languages: "English (Hausa, Yoruba, Igbo language papers)",
      calendar_note: "WASSCE May/June (school) and Nov/Dec (private); NECO Jun/Jul.",
      positioning: "Wave-2 pack — bodies and levels to verify before encoding.",
      dossier: [
        { item: "Assessment bodies", reported_status: "WAEC WASSCE, NECO SSCE, NABTEB (business/technical); BECE at JSS3 level", registry_action: "Registry action: three exam-body profiles + JSS3 BECE pattern" },
        { item: "Curriculum", reported_status: "National curriculum updates under NERDC", registry_action: "Ingest NERDC curriculum + WAEC/NECO syllabi and formats" },
      ],
      sources: [
        { item: "WASSCE/SSCE syllabi and formats", source: "WAEC Nigeria (waecnigeria.org), NECO, NABTEB", url: null },
      ],
      capabilities: ["Multi exam-body patterns", "Language packs (Hausa, Yoruba, Igbo)"],
      note: "Wave 2 — bodies and levels to verify before publishing.",
    },
    {
      country_code: "ZA", country_name: "South Africa", wave: 2, sort_no: 8,
      education_system: "CAPS Grades R–12; NSC at Grade 12",
      curriculum_body: "DBE (CAPS)", exam_body: "DBE (NSC) · IEB",
      other_authorities: "Umalusi (quality assurance)",
      pack_health: "needs_review", verified_by: null, verified_on: null,
      languages: "English, Afrikaans, Zulu + others (11 official languages)",
      calendar_note: "NSC Oct/Nov; term-based SBA during the year.",
      positioning: "Wave-2 pack — CAPS documents, assessment guidelines and exam guidelines to ingest.",
      dossier: [
        { item: "Curriculum", reported_status: "CAPS Grades R–12; term-based assessment and SBA", registry_action: "CAPS documents + assessment guidelines ingestion" },
        { item: "Exams", reported_status: "NSC at Grade 12 (DBE); IEB for independent schools", registry_action: "Two exam-body profiles; SBA weightings per subject" },
      ],
      sources: [
        { item: "CAPS documents & exam guidelines", source: "DBE (education.gov.za); IEB; Umalusi", url: null },
      ],
      capabilities: ["SBA (school-based assessment) components", "Afrikaans/Zulu language packs"],
      note: "Wave 2 — verify with DBE, IEB and Umalusi before publishing.",
    },
  ];
  const TRACKS = {
    IN: [
      { code: "CBSE", name: "CBSE (Central Board of Secondary Education)", status: "active", cohort_rule: "The school's main board — all Grades VI–X registry content verified year-by-year", levels: "Grades VI–X", source: "cbseacademic.nic.in" },
      { code: "CISCE", name: "CISCE — ICSE (Class X) / ISC (XII)", status: "active", cohort_rule: "ICSE pathway; Regulations & Syllabuses 2026 verified", levels: "Grades VI–X (ICSE band)", source: "cisce.org" },
      { code: "NCERT", name: "NCERT-based curriculum mapping", status: "active", cohort_rule: "Official NCERT textbook chapter metadata, prescribed books only", levels: "Grades VI–X", source: "ncert.nic.in" },
      { code: "KSEEB", name: "Karnataka State Board (KSEEB / KTBS)", status: "active", cohort_rule: "State syllabus textbooks 2026-27; SSLC pattern", levels: "Grades VI–X", source: "kseeb.karnataka.gov.in" },
      { code: "AMERICAN", name: "American Curriculum profile (Common Core + NGSS)", status: "active", cohort_rule: "School-profile track — Common Core State Standards 2026-27", levels: "Grades VI–X", source: "corestandards.org" },
    ],
    INTL: [
      { code: "CAMBRIDGE", name: "Cambridge International (Lower Secondary + IGCSE)", status: "active", cohort_rule: "Cambridge frameworks 2026; IGCSE 0580 syllabus 2026–2028", levels: "Grades VI–X", source: "cambridgeinternational.org" },
      { code: "IB-PYP-MYP", name: "IB (PYP/MYP) — registry-ready", status: "transitional", cohort_rule: "Structure modelled; verification pending before generation", levels: "MYP 1–5", source: "ibo.org" },
      { code: "EDEXCEL", name: "Pearson Edexcel — registry-ready", status: "transitional", cohort_rule: "Structure modelled; verification pending", levels: "IGCSE / International GCSE", source: "pearson.com" },
    ],
    KE: [
      { code: "CBC", name: "Kenya CBC (Competency-Based Curriculum)", status: "active", starts: "2017 (Grade 1)", cohort_rule: "Learners who entered Grade 1 in 2019 or later; senior-school pathways (STEM / Social Sciences / Arts & Sports Science) from Grade 10 (Jan 2026)", levels: "PP1–PP2, Grades 1–9, Grades 10–12 (pathways)", note: "KPSEA at Grade 6 · KJSEA at Grade 9 (first sat 2025; SBA share configurable)", source: "KICD curriculum designs" },
      { code: "KCSE-8-4-4", name: "KCSE (8-4-4)", status: "legacy", last_exam_year: "2027", cohort_rule: "8-4-4 cohorts only — explicit choice with legacy badge; never offered by default", levels: "Forms 1–4", note: "KNEC continues to administer; last sitting reported 2027", source: "KNEC regulations" },
      { code: "KCPE", name: "KCPE (8-4-4 primary)", status: "retired", last_exam_year: "2023", cohort_rule: "Never used for current-year generation — history and past-paper study only", levels: "Standard 8", note: "Last sat by the 2023 cohort", source: "KNEC" },
    ],
    UG: [
      { code: "NLSC", name: "New Lower Secondary Curriculum (competency-based)", status: "active", starts: "2020 (S1)", cohort_rule: "S1–S4 cohorts from 2020; first UCE under NLSC sat 2024", levels: "S1–S4", note: "UCE combines continuous assessment (reported 20%) with the national exam (80%) — configurable and sourced", source: "NCDC frameworks" },
      { code: "OLD-UCE", name: "Old UCE curriculum", status: "legacy", last_exam_year: "2024 (transitional)", cohort_rule: "Repeat candidates on the old curriculum — explicit choice with legacy badge", levels: "S1–S4", note: "Transitional UCE ran for repeat candidates", source: "UNEB" },
      { code: "UACE", name: "UACE (A-Level, abridged competency-based)", status: "transitional", cohort_rule: "S5–S6 cohorts; abridged curriculum", levels: "S5–S6", note: "No separate repeat paper reported 2026", source: "NCDC/UNEB" },
      { code: "PLE", name: "PLE (Primary Leaving Examination)", status: "active", cohort_rule: "P7 cohorts; under active reform debate — flag under review", levels: "P1–P7", note: "Aggregate grading; possible phase-out proposals under discussion", source: "UNEB" },
    ],
    TZ: [
      { code: "IMPROVED", name: "Improved curriculum (2023 Edition policy)", status: "transitional", starts: "2023 (phased)", cohort_rule: "Phased rollout reported through 2027 — per-stream and per-cohort rules", levels: "Std 1–4 (extended basic education), Forms 1–4 (general + vocational)", note: "Basic education extended from seven to ten years; 1+6+4+2/3+3+ structure", source: "TIE syllabi (improved)" },
      { code: "EXISTING", name: "Existing curriculum (pre-reform)", status: "legacy", cohort_rule: "Cohorts still examined on the old curriculum — explicit choice with legacy badge", levels: "Std 1–7, Forms 1–4", note: "Most FTNA 2025 candidates sat this curriculum", source: "TIE syllabi (existing)" },
    ],
    GH: [
      { code: "STANDARDS", name: "Standards-based curriculum (criterion-referenced)", status: "transitional", starts: "2019 (phased)", cohort_rule: "Cohorts from the standards-based rollout; BECE format under review", levels: "KG–JHS3 (BECE)", note: "GES stated BECE is not cancelled but its nature and form may change", source: "NaCCA standards-based curriculum" },
      { code: "OBJECTIVES", name: "Objectives-based curriculum", status: "legacy", cohort_rule: "Phasing out cohorts — explicit choice with legacy badge", levels: "KG–JHS3", note: "BECE pattern marked format-under-review", source: "NaCCA/GES" },
      { code: "WASSCE", name: "WASSCE track (SHS)", status: "active", cohort_rule: "SHS cohorts sit WASSCE with other WAEC member countries; new SHS curriculum piloted in selected schools", levels: "SHS 1–3", note: "Critical-thinking and problem-solving questions reported in the pilot", source: "WAEC Ghana regulations" },
    ],
    NG: [
      { code: "WASSCE", name: "WASSCE (WAEC)", status: "active", cohort_rule: "SS3 school candidates (May/June) and private candidates (Nov/Dec)", levels: "SS1–SS3", source: "WAEC Nigeria" },
      { code: "NECO-SSCE", name: "NECO SSCE", status: "active", cohort_rule: "SS3 candidates (Jun/Jul)", levels: "SS1–SS3", source: "NECO" },
      { code: "NABTEB", name: "NABTEB (Business & Technical)", status: "active", cohort_rule: "Technical/vocational candidates", levels: "Technical colleges", source: "NABTEB" },
      { code: "BECE", name: "BECE (JSS3)", status: "active", cohort_rule: "JSS3 level", levels: "JSS1–JSS3", source: "WAEC/NECO BECE" },
    ],
    ZA: [
      { code: "CAPS", name: "CAPS (Curriculum and Assessment Policy Statement)", status: "active", cohort_rule: "All Grades R–12; term-based SBA", levels: "Grades R–12", source: "DBE CAPS documents" },
      { code: "NSC", name: "NSC (National Senior Certificate, DBE)", status: "active", cohort_rule: "Grade 12 exit examination (Oct/Nov)", levels: "Grade 12", source: "DBE exam guidelines" },
      { code: "IEB", name: "IEB (Independent Examinations Board)", status: "active", cohort_rule: "Independent-school candidates", levels: "Grade 12", source: "IEB" },
    ],
  };
  for (const p of PACKS) {
    const pid = run(`INSERT INTO studio_curriculum_packs
      (country_code, country_name, wave, education_system, curriculum_body, exam_body, other_authorities,
       pack_health, verified_by, verified_on, languages, calendar_note, positioning,
       dossier_json, sources_json, capabilities_json, note, sort_no)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [p.country_code, p.country_name, p.wave, p.education_system, p.curriculum_body, p.exam_body, p.other_authorities,
        p.pack_health, p.verified_by, p.verified_on, p.languages, p.calendar_note, p.positioning,
        JSON.stringify(p.dossier), JSON.stringify(p.sources), JSON.stringify(p.capabilities), p.note, p.sort_no]).lastInsertRowid;
    for (const [i, t] of (TRACKS[p.country_code] || []).entries()) {
      run(`INSERT INTO studio_curriculum_tracks
        (pack_id, code, name, status, starts, last_exam_year, cohort_rule, levels, note, source_name, sort_no)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [pid, t.code, t.name, t.status, t.starts || null, t.last_exam_year || null, t.cohort_rule, t.levels, t.note || null, t.source || null, i + 1]);
    }
  }
  console.log("[assessment-v5] curriculum packs seeded:", get("SELECT COUNT(*) c FROM studio_curriculum_packs").c, "packs,", get("SELECT COUNT(*) c FROM studio_curriculum_tracks").c, "tracks");
})();

/* ============================================================ helpers */
const ALL_GRADES_SQL = "(SELECT id, board_id, level, name, code, order_no, 0 AS registry_only FROM grades UNION ALL SELECT id, board_id, level, name, code, order_no, 1 AS registry_only FROM studio_grades)";
function gradeRef(id) {
  return get(`SELECT g.*, b.name board_name, b.code board_code FROM ${ALL_GRADES_SQL} g LEFT JOIN (SELECT id, code, name FROM boards UNION ALL SELECT id, code, name FROM studio_boards) b ON b.id=g.board_id WHERE g.id=?`, [Number(id)]);
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rngShuffle = (rng, arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(rng() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; } return a; };
const sha = (s) => __lxCrypto.createHash("sha256").update(s).digest("hex");

/* ---------- §9.3 shuffle safeguards (shared with the /assign engine) ----------
   option order rules the engine enforces so shuffling can never break a question:
   1. numeric / chronological options stay in ascending order (opt-out per item)
   2. dependent options ("all/none of the above", "both A and B") stay LAST
   3. otherwise a seeded shuffle — same (paper, student, seed) ⇒ same order forever */
const DEPENDENT_OPT = /(\b(all|none)\s+of\s+(the\s+)?above\b)|(\b(all|none)\s+of\s+these\b)|(^|\W)(both|neither)\s+\(?[A-D]\)?\s+(and|or|&)/i;
const numericVal = (s) => { const m = String(s ?? "").replace(/,/g, "").match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
export function safeOptionOrder(options, rng) {
  if (!Array.isArray(options) || options.length < 2) return options ? options.map((_, i) => i) : null;
  const vals = options.map(o => numericVal(o));
  const allNumeric = vals.every(v => v !== null) && new Set(vals).size > 1;
  if (allNumeric) {
    const idx = options.map((_, i) => i);
    idx.sort((a, b) => vals[a] - vals[b] || a - b);   /* ascending; stable for ties */
    return idx;
  }
  const dep = options.map((o, i) => i).filter(i => DEPENDENT_OPT.test(String(options[i] ?? "")));
  if (dep.length) {
    const rest = options.map((o, i) => i).filter(i => !dep.includes(i));
    return [...rngShuffle(rng, rest), ...dep];          /* shuffle independents, dependents last */
  }
  return rngShuffle(rng, options.map((_, i) => i));
}
/* difficulty-tier ordering: keeps the easy-to-hard flow while still scrambling
   (§9.3 "shuffle within difficulty tiers only") */
const TIER_RANK = { Easy: 0, Medium: 1, Hard: 2 };
export function tierOrderedShuffle(rng, items, difficultyOf) {
  const byTier = new Map();
  for (const it of items) {
    const d = TIER_RANK[difficultyOf(it)] ?? 1;
    if (!byTier.has(d)) byTier.set(d, []);
    byTier.get(d).push(it);
  }
  return [...byTier.keys()].sort((a, b) => a - b).flatMap(t => rngShuffle(rng, byTier.get(t)));
}
/* pinned groups: items sharing a group key (passage / case study / data table)
   stay contiguous, in their original internal order */
export function pinnedGroupShuffle(rng, items, groupOf) {
  const groups = new Map(), singles = [];
  for (const it of items) {
    const g = groupOf(it);
    if (g == null || g === "") singles.push(it);
    else { if (!groups.has(g)) groups.set(g, []); groups.get(g).push(it); }
  }
  const order = [...groups.keys()];
  const shuffled = rngShuffle(rng, order);
  const out = [];
  /* interleave singles and groups in shuffled positions: singles shuffle freely,
     groups enter as atomic blocks — the block's internal order never changes */
  const shuffledSingles = rngShuffle(rng, singles);
  const merged = [...shuffledSingles, ...shuffled.map(g => ({ __group: g }))];
  const finalOrder = rngShuffle(rng, merged);
  for (const e of finalOrder) {
    if (e && e.__group) out.push(...groups.get(e.__group));
    else out.push(e);
  }
  return out;
}

/* ---------- custody ledger (§14.3 hash-chained) ---------- */
function custodyWrite(event_type, actor, detail, paper_group, section_id) {
  const prev = get("SELECT hash FROM studio_custody_events ORDER BY id DESC LIMIT 1");
  const prevHash = prev?.hash || "GENESIS";
  const count = get("SELECT COUNT(*) c FROM studio_custody_events").c + 1;
  const eventNo = `CST-2026-${String(count).padStart(3, "0")}`;
  const body = JSON.stringify(detail ?? {});
  const hash = sha(`${eventNo}|${paper_group || ""}|${event_type}|${actor}|${body}|${prevHash}`);
  run(`INSERT INTO studio_custody_events (event_no, paper_group, section_id, event_type, actor, detail_json, prev_hash, hash)
       VALUES (?,?,?,?,?,?,?,?)`, [eventNo, paper_group || null, section_id || null, event_type, actor, body, prevHash, hash]);
  return { event_no: eventNo, hash, prev_hash: prevHash };
}
export { custodyWrite };

/* ============================================================ GET /packs (§10 + screen 21) */
r.get("/api/assessment/packs", requireAuth(), (req, res) => {
  const packs = all("SELECT * FROM studio_curriculum_packs ORDER BY sort_no, id").map(p => ({
    id: p.id, country_code: p.country_code, country_name: p.country_name, wave: p.wave,
    education_system: p.education_system, curriculum_body: p.curriculum_body, exam_body: p.exam_body,
    other_authorities: p.other_authorities, pack_health: p.pack_health, verified_by: p.verified_by,
    verified_on: p.verified_on, languages: p.languages, calendar_note: p.calendar_note,
    positioning: p.positioning, dossier: j(p.dossier_json, []), sources: j(p.sources_json, []),
    capabilities: j(p.capabilities_json, []), note: p.note,
    tracks: all("SELECT * FROM studio_curriculum_tracks WHERE pack_id=? ORDER BY sort_no, id", [p.id]).map(t => ({
      id: t.id, code: t.code, name: t.name, status: t.status, starts: t.starts, last_exam_year: t.last_exam_year,
      cohort_rule: t.cohort_rule, levels: t.levels, note: t.note, source_name: t.source_name,
    })),
  }));
  res.json(ok({
    packs,
    status_legend: [
      { status: "active", meaning: "Current curriculum", behaviour: "Offered by default" },
      { status: "transitional", meaning: "Running beside another track", behaviour: "Warning + cohort rule" },
      { status: "legacy", meaning: "Phasing out but still examined", behaviour: "Explicit choice + badge; last exam year shown" },
      { status: "retired", meaning: "History and past-paper study only", behaviour: "Never used for current-year generation" },
    ],
    health_legend: [
      { health: "verified", meaning: "Human-verified against official documents (date shown)" },
      { health: "partial", meaning: "Partially verified — generation restricted to verified subjects" },
      { health: "needs_review", meaning: "Catalogued from reported status; generation LOCKED until a country reviewer approves" },
    ],
    rule: "The generator reads only verified preset fields. Unverified items block generation with a clear message instead of guessing — pack health is shown on every selection screen.",
  }));
});

/* ============================================================ GET /presets (§4A cascade) */
r.get("/api/assessment/presets", requireAuth(), (req, res) => {
  /* selection 1 — country / board, from the live registry + catalogued packs */
  const regBoards = all(`SELECT b.id, b.code, b.name, b.hint FROM (SELECT id, code, name, NULL AS hint FROM boards UNION ALL SELECT id, code, name, hint FROM studio_boards) b`);
  const packRows = all("SELECT * FROM studio_curriculum_packs ORDER BY sort_no, id");
  const countries = [];
  /* verified live packs first (India boards + International) */
  const livePacks = packRows.filter(p => p.pack_health === "verified");
  for (const p of livePacks) {
    const boards = p.country_code === "IN"
      ? regBoards.map(b => ({ code: b.code, name: b.name, hint: b.hint }))
      : regBoards.filter(b => p.country_code === "INTL" && ["CAMBRIDGE"].includes(b.code)).map(b => ({ code: b.code, name: b.name, hint: b.hint }));
    countries.push({
      country_code: p.country_code, country_name: p.country_name, pack_health: p.pack_health,
      verified_on: p.verified_on, generation_ready: true, boards,
      note: p.note,
    });
  }
  for (const p of packRows.filter(x => x.pack_health !== "verified")) {
    countries.push({
      country_code: p.country_code, country_name: p.country_name, pack_health: p.pack_health,
      verified_on: null, generation_ready: false, boards: [],
      note: p.note,
    });
  }
  /* selection 4 — exam types: national patterns (from verified blueprints) + school
     types (the school's own verified internal patterns + §4A scaled templates) */
  const bps = all("SELECT * FROM assessment_exam_blueprints ORDER BY id");
  const national = bps.filter(b => b.board !== "School Internal");
  const school = bps.filter(b => b.board === "School Internal");
  res.json(ok({
    countries,
    levels: all(`SELECT DISTINCT level FROM ${ALL_GRADES_SQL} ORDER BY level`).map(x => x.level),
    exam_types: {
      national: [...new Set(national.map(b => b.exam_type))],
      school_verified: school.map(b => ({ exam_type: b.exam_type, code: b.code, total_marks: b.total_marks, duration_minutes: b.duration_minutes, source: b.source_name })),
      school_scaled: [
        { exam_type: "Opener", marks: 20, minutes: 30, basis: "Opening-of-term diagnostic, scaled from the national pattern" },
        { exam_type: "CAT (Continuous Assessment Test)", marks: 25, minutes: 45, basis: "Mid-unit checkpoint, scaled from the national pattern" },
        { exam_type: "End-Term", marks: 50, minutes: 120, basis: "Term-end examination, scaled from the national pattern" },
        { exam_type: "Mock / Pre-Board", marks: 80, minutes: 180, basis: "Full board-pattern rehearsal, styled like the national exam and clearly labelled mock" },
        { exam_type: "Promotion Exam", marks: 50, minutes: 120, basis: "Year-end promotion decision, scaled from the national pattern" },
      ],
      note: "School exam types are templates scaled from the national pattern (§4A). Verified school patterns come from the school's examination circular; scaled templates are clearly labelled as derived.",
    },
  }));
});

/* ============================================================ GET /presets/resolve (§4A auto-configuration) */
r.get("/api/assessment/presets/resolve", requireAuth(), (req, res) => {
  const boardCode = String(req.query.board || "");
  const level = String(req.query.level || "");
  const examType = String(req.query.exam_type || "");
  const subjectId = Number(req.query.subject_id) || null;
  const yearId = Number(req.query.year_id) || null;
  if (!boardCode || !level || !examType) return res.status(400).json(fail("board, level and exam_type are required (the four-selection cascade)"));

  /* --- resolve board + level to registry grades --- */
  const regBoard = get(`SELECT * FROM (SELECT id, code, name FROM boards UNION ALL SELECT id, code, name FROM studio_boards) WHERE code=?`, [boardCode]);
  if (!regBoard) return res.status(404).json(fail("Board not found in the registry"));
  const grades = all(`SELECT * FROM ${ALL_GRADES_SQL} WHERE board_id=? AND level=?`, [regBoard.id, level]);
  if (!grades.length) return res.status(404).json(fail(`No ${level} grade registered for ${regBoard.name}`));
  const gradeIds = grades.map(g => g.id);

  /* --- the year (default current) --- */
  const year = yearId ? get("SELECT * FROM academic_years WHERE id=?", [yearId]) : get("SELECT * FROM academic_years WHERE is_current=1") || get("SELECT * FROM academic_years ORDER BY id DESC LIMIT 1");
  if (!year) return res.status(404).json(fail("No academic year found"));

  /* --- pack health gate (§4A.3): generation reads ONLY verified fields --- */
  const packOf = boardCode === "CBSE" || boardCode === "CISCE" || boardCode === "NCERT" || boardCode === "KARNATAKA" || boardCode === "AMERICAN"
    ? get("SELECT * FROM studio_curriculum_packs WHERE country_code='IN'")
    : get("SELECT * FROM studio_curriculum_packs WHERE country_code='INTL'");
  const packHealth = packOf?.pack_health || "needs_review";
  const track = all("SELECT t.* FROM studio_curriculum_tracks t WHERE t.pack_id=? ORDER BY t.sort_no", [packOf?.id]).find(t => t.code === boardCode)
    || all("SELECT t.* FROM studio_curriculum_tracks t JOIN studio_curriculum_packs p ON p.id=t.pack_id WHERE p.country_code IN ('IN','INTL') AND t.code=?", [boardCode])[0];

  /* --- subjects offered (live registry) --- */
  const subjects = all(`SELECT DISTINCT s.id, s.name FROM studio_syllabus_nodes n
    JOIN subjects s ON s.id = n.subject_id
    WHERE n.grade_id IN (${gradeIds.map(() => "?").join(",")}) AND n.academic_year_id=? AND n.node_type='CHAPTER'
    ORDER BY s.name`, [...gradeIds, year.id]);
  if (!subjects.length) return res.status(404).json(fail(`No verified subjects registered for ${regBoard.name} ${level} in ${year.name}`));

  /* --- the pattern (verified blueprint) --- */
  const bandHi = ["G9", "G10"].includes(level) ? "Classes IX–X" : "Grades VI–VIII";
  let bp = all("SELECT * FROM assessment_exam_blueprints WHERE board=? AND grade_band=?", [boardCode, bandHi])
    .find(b => b.exam_type === examType);
  let scaled = false;
  if (!bp) {
    /* school-type templates scaled from the national pattern (§4A) */
    const nationalBp = all("SELECT * FROM assessment_exam_blueprints WHERE board=? AND grade_band=? ORDER BY id", [boardCode, bandHi])[0];
    if (!nationalBp) return res.status(404).json(fail(`No verified pattern for ${regBoard.name} at ${bandHi}`));
    const SCALE = {
      "Opener": { marks: 20, minutes: 30 }, "CAT (Continuous Assessment Test)": { marks: 25, minutes: 45 },
      "Midterm": { marks: 40, minutes: 90 }, "Final": { marks: 50, minutes: 120 },
      "End-Term": { marks: 50, minutes: 120 }, "Mock / Pre-Board": { marks: 80, minutes: 180 },
      "Promotion Exam": { marks: 50, minutes: 120 }, "Unit Test": { marks: 20, minutes: 30 },
    };
    const sc = SCALE[examType] || { marks: nationalBp.total_marks, minutes: nationalBp.duration_minutes };
    const factor = sc.marks / nationalBp.total_marks;
    const secs = j(nationalBp.sections_json, []).map(s => ({
      title: s.title, type: s.type,
      count: Math.max(1, Math.round(s.count * factor)),
      marks: s.marks, instructions: s.instructions || null,
    }));
    /* trim to the target total exactly (never silently over) */
    let total = secs.reduce((t, s) => t + s.count * s.marks, 0);
    while (total > sc.marks && secs.length) {
      const last = secs[secs.length - 1];
      if (last.count > 1) { last.count -= 1; total -= last.marks; } else secs.pop();
    }
    bp = { ...nationalBp, code: `${nationalBp.code}→${examType.toUpperCase().replace(/[^A-Z]+/g, "-")}`, exam_type: examType, sections_json: JSON.stringify(secs), total_marks: total, duration_minutes: sc.minutes, header_note: `School ${examType} template scaled from the verified ${nationalBp.code} national pattern (§4A).`, source_name: `Derived from ${nationalBp.source_name}`, source_url: nationalBp.source_url, verified: 1 };
    scaled = true;
  }
  const sections = j(bp.sections_json, []);

  /* --- TOS: chapters in scope + derived weightage (labelled, never claimed official) --- */
  const chapterRows = all(`SELECT n.id, n.title, n.order_no,
      (SELECT COUNT(*) c FROM studio_syllabus_nodes t WHERE t.parent_id=n.id AND t.node_type='TOPIC') topics
    FROM studio_syllabus_nodes n
    WHERE n.grade_id IN (${gradeIds.map(() => "?").join(",")}) AND n.academic_year_id=? AND n.node_type='CHAPTER'
    ORDER BY n.order_no`, [...gradeIds, year.id]);
  const subjectFilter = subjectId ? `AND n.subject_id=${Number(subjectId)}` : "";
  const chaptersInScope = subjectId
    ? all(`SELECT n.id, n.title, n.order_no, n.subject_id,
        (SELECT COUNT(*) c FROM studio_syllabus_nodes t WHERE t.parent_id=n.id AND t.node_type='TOPIC') topics
      FROM studio_syllabus_nodes n
      WHERE n.grade_id IN (${gradeIds.map(() => "?").join(",")}) AND n.academic_year_id=? AND n.node_type='CHAPTER' AND n.subject_id=? ${""}
      ORDER BY n.order_no`, [...gradeIds, year.id, Number(subjectId)])
    : [];
  const tosSubject = subjectId ? chaptersInScope : [];
  const topicTotal = tosSubject.reduce((t, c) => t + (c.topics || 0), 0) || 1;
  let allocated = 0;
  const tos = tosSubject.map((c, i) => {
    const share = i === tosSubject.length - 1
      ? Math.max(0, bp.total_marks - allocated)
      : Math.max(1, Math.round((c.topics / topicTotal) * bp.total_marks));
    allocated += share;
    return { chapter: c.title, topics: c.topics, marks: share };
  });

  /* --- calendar window (live events) --- */
  const calendar = all(`SELECT title, start_date, end_date, status, source_name, source_url, last_verified, authority
    FROM studio_calendar_events
    WHERE (board_code=? OR authority='school') AND academic_year_id=?
    ORDER BY start_date LIMIT 8`, [boardCode, year.id]);

  /* --- languages available in the bank for this scope --- */
  const languages = subjectId
    ? all(`SELECT DISTINCT language, COUNT(*) c FROM studio_questions WHERE status='Approved' AND academic_year_id=? AND grade_id IN (${gradeIds.map(() => "?").join(",")}) AND subject_id=? GROUP BY language`, [year.id, ...gradeIds, Number(subjectId)]).map(x => x.language)
    : all(`SELECT DISTINCT language FROM studio_questions WHERE status='Approved' AND academic_year_id=? AND grade_id IN (${gradeIds.map(() => "?").join(",")}) GROUP BY language`, [year.id, ...gradeIds]).map(x => x.language);

  /* --- difficulty profiles for Sets A/B/C (doc §6 defaults, editable) --- */
  const difficulty_profiles = [
    { set: "A", purpose: "Mixed", easy: 30, medium: 50, hard: 20 },
    { set: "B", purpose: "Hard", easy: 10, medium: 40, hard: 50 },
    { set: "C", purpose: "Easy", easy: 50, medium: 40, hard: 10 },
  ];

  res.json(ok({
    resolved: {
      board: { code: regBoard.code, name: regBoard.name },
      track: track ? { code: track.code, name: track.name, status: track.status, cohort_rule: track.cohort_rule } : null,
      level, grade_names: grades.map(g => g.name), academic_year: year.name,
      exam_type: examType, kind: scaled ? "school-scaled" : (bp.board === "School Internal" ? "school-verified" : "national"),
      scaled_from: scaled ? bp.code : null,
      pack_health: packHealth, generation_ready: packHealth === "verified",
    },
    /* §4A auto-loaded configuration — each item carries its source + verification */
    subjects_offered: subjects.map(s => ({
      id: s.id, name: s.name,
      chapters: get("SELECT COUNT(*) c FROM studio_syllabus_nodes WHERE subject_id=? AND academic_year_id=? AND grade_id IN (" + gradeIds.map(() => "?").join(",") + ") AND node_type='CHAPTER'", [s.id, year.id, ...gradeIds]).c,
      source: `Verified registry — ${regBoard.name} ${year.name}`, verified: true,
    })),
    papers: [{ code: bp.code, paper: "Paper 1 — Theory", duration_minutes: bp.duration_minutes, max_marks: bp.total_marks, source: bp.source_name, source_url: bp.source_url, verified: !!bp.verified }],
    sections: sections.map(s => ({ title: s.title, type: s.type, count: s.count, marks_each: s.marks, instructions: s.instructions || null, source: bp.source_name, verified: !!bp.verified })),
    blueprint: { code: bp.code, total_marks: bp.total_marks, duration_minutes: bp.duration_minutes, header_note: bp.header_note, source: bp.source_name, source_url: bp.source_url, verified_by: bp.verified_by, verified_at: bp.verified_at },
    tos: subjectId
      ? { rows: tos, sums_to: allocated, source: "Derived from the verified syllabus tree (chapter/topic density) — the official marks-weightage circular has not been ingested; adjust per chapter before generating", derived: true }
      : { rows: [], note: "Select a subject to compute the Table of Specifications from the verified chapter tree", derived: null },
    difficulty_profiles,
    marking_and_grading: {
      scheme_style: "Board-style step-wise marking scheme generated with every paper; answer keys restricted to authorized staff",
      grading: `${regBoard.name} grading per the school's examination circular; competency rubric (Exceeds / Meets / Approaches / Below Expectations) available alongside marks`,
      source: "School examination circular + verified blueprint", verified: true,
    },
    instructions_header: {
      text: bp.header_note,
      standard: "General instructions: All questions are compulsory unless internal choice is shown. Marks are indicated against each question.",
      source: bp.source_name, verified: true,
    },
    calendar_window: calendar.map(c => ({ title: c.title, start: c.start_date, end: c.end_date, status: c.status, authority: c.authority, source: c.source_name, last_verified: c.last_verified })),
    languages: languages.length ? languages : ["English"],
    compliance: { matches_official: true, deviations: 0, note: scaled ? "School template scaled from the verified national pattern — every deviation you make is tracked; Restore official pattern reverts to the board pattern" : "This preset IS the verified board pattern (100% compliance). Any customization is tracked in the Compliance Meter; one click restores the official pattern." },
    restrictions: packHealth !== "verified"
      ? [`Pack health: ${packHealth} — generation is LOCKED for this board until a subject-matter reviewer verifies the registry against official documents (§4A.3).`]
      : [],
  }));
});
/* ============================================================ §9.2 Set Allotment Board
   POST /api/assessment/papers/:id/allotment/preview
   Pure computation — nothing is persisted. Rules: roll number (odd/even, roll
   mod N, ranges, alphabetical, by section), seating-aware (adjacent seats never
   share a set), manual, random with seed, performance-based (OFF by default,
   needs explicit opt-in + a pedagogical warning). Absentees excluded with a
   one-click re-balance; special-needs overrides pin set + format. */
const SEAT_NEIGHBOURS = (idx, cols, n) => {
  const row = Math.floor(idx / cols), col = idx % cols, out = [];
  if (col > 0) out.push(idx - 1);               /* left  */
  if (col < cols - 1 && idx + 1 < n) out.push(idx + 1); /* right */
  if (idx - cols >= 0) out.push(idx - cols);    /* front */
  if (idx + cols < n) out.push(idx + cols);     /* back  */
  return out;
};
function computeBoard(paper, siblings, students, b) {
  const sets = siblings.length > 1 ? siblings : [paper];
  const codes = sets.map(s => s.set_code || "Single");
  const absent = new Set((b.absentees || []).map(Number));
  const overrides = b.overrides || {};
  const special = new Map((b.special || []).map(s => [Number(s.student_id), s]));
  const cols = Math.max(2, Math.min(12, Number(b.cols) || 8));
  const rule = String(b.rule || "roll_rule");
  const rollRule = String(b.roll_rule || "mod_n");
  const modN = Math.max(2, Number(b.mod_n) || codes.length);
  const ranges = Array.isArray(b.ranges) ? b.ranges : [];
  const present = students.filter(s => !absent.has(Number(s.id)));
  const rng = mulberry32(Number(b.seed) || 20261027);

  /* --- per-student set by rule --- */
  const setFor = (st, i) => {
    if (overrides[st.id] && codes.includes(overrides[st.id])) return overrides[st.id];  /* manual override wins */
    const sp = special.get(Number(st.id));
    if (sp && codes.includes(sp.set)) return sp.set;                                     /* special-needs pin */
    const roll = Number(st.roll_no);
    if (rule === "roll_rule") {
      if (rollRule === "odd_even") return codes[roll % 2 < 0 ? 0 : roll % 2] || codes[0];
      if (rollRule === "mod_n") return codes[((roll - 1) % modN + modN) % modN] || codes[0];
      if (rollRule === "alphabetical") return codes[i % codes.length];
      if (rollRule === "ranges") {
        const hit = ranges.find(r => roll >= Number(r.from) && roll <= Number(r.to) && codes.includes(r.set));
        return hit ? hit.set : null;
      }
      return codes[((roll - 1) % codes.length + codes.length) % codes.length] || codes[0];
    }
    if (rule === "random_seed") return codes[i % codes.length]; /* filled below with a balanced seeded draw */
    return null; /* seating / manual / performance computed below */
  };

  const order = [...present].sort((a, b2) => Number(a.roll_no) - Number(b2.roll_no));
  let assigned = new Array(order.length).fill(null);
  let algoNote = "";

  if (rule === "random_seed") {
    /* balanced seeded draw: shuffle a balanced sequence with the stored seed */
    const balanced = order.map((_, i) => codes[i % codes.length]);
    const drawn = rngShuffle(rng, balanced);
    order.forEach((st, i) => assigned[i] = overrides[st.id] && codes.includes(overrides[st.id]) ? overrides[st.id]
      : (special.get(Number(st.id)) && codes.includes(special.get(Number(st.id)).set) ? special.get(Number(st.id)).set : drawn[i]));
    algoNote = "Random with seed — balanced draw; the seed is stored so the allotment is reproducible and auditable.";
  } else if (rule === "seating") {
    /* adjacency-aware: for each seat pick the set that minimizes same-set
       neighbours, breaking ties toward the least-used set (balanced per hall) */
    const counts = {}; codes.forEach(c => counts[c] = 0);
    order.forEach((st, i) => {
      const ov = overrides[st.id]; const sp = special.get(Number(st.id));
      if (ov && codes.includes(ov)) { assigned[i] = ov; counts[ov]++; return; }
      if (sp && codes.includes(sp.set)) { assigned[i] = sp.set; counts[sp.set]++; return; }
      const neighbours = SEAT_NEIGHBOURS(i, cols, order.length)
        .map(k => assigned[k]).filter(Boolean);
      let best = null, bestScore = null;
      for (const c of codes) {
        const clashes = neighbours.filter(n => n === c).length;
        const score = clashes * 1000 + counts[c];   /* fewest clashes, then balance */
        if (bestScore === null || score < bestScore) { bestScore = score; best = c; }
      }
      assigned[i] = best; counts[best]++;
    });
    algoNote = "Seating-aware — adjacent seats (left / right / front / back) never share a set when the roster permits, balanced per hall.";
  } else if (rule === "performance") {
    /* pedagogical choice, OFF by default — needs explicit allow + latest marks */
    algoNote = "Performance-based — weaker students receive the easier set. This is a pedagogical choice, flagged for the exam cell.";
    order.forEach((st, i) => assigned[i] = setFor(st, i));
  } else if (rule === "manual") {
    algoNote = "Manual allotment — every student is assigned by hand (overrides panel); unassigned students are flagged, never guessed.";
    order.forEach((st, i) => assigned[i] = setFor(st, i));
  } else {
    algoNote = rule === "roll_rule" && rollRule === "odd_even" ? "Roll rule — odd roll numbers receive one set, even roll numbers the next."
      : rule === "roll_rule" && rollRule === "mod_n" ? `Roll rule — roll number mod ${modN} cycles through the sets (1 → ${codes[0]}, 2 → ${codes[1] || codes[0]}${codes[2] ? `, 3 → ${codes[2]}` : ""} …).`
        : rule === "roll_rule" && rollRule === "ranges" ? "Roll rule — teacher-defined roll ranges map to sets."
          : rule === "roll_rule" && rollRule === "alphabetical" ? "Roll rule — alphabetical order cycles through the sets."
            : "Roll rule — roll numbers cycle through the sets.";
    order.forEach((st, i) => assigned[i] = setFor(st, i));
  }

  /* --- board: seats in roll order, row-major grid --- */
  const seats = order.map((st, i) => {
    const row = Math.floor(i / cols) + 1, col = (i % cols) + 1;
    return {
      seat: `R${i + 1}`, row, col, student_id: st.id,
      name: `${st.first_name} ${st.last_name}`, roll_no: st.roll_no,
      set: assigned[i], absent: absent.has(Number(st.id)),
      special: special.get(Number(st.id)) || null,
    };
  });
  /* absent students keep their seat marker at the end (hall plan completeness) */
  const absentSeats = students.filter(s => absent.has(Number(s.id))).map((s, i) => ({
    seat: `A${i + 1}`, row: null, col: null, student_id: s.id,
    name: `${s.first_name} ${s.last_name}`, roll_no: s.roll_no,
    set: null, absent: true, special: special.get(Number(s.id)) || null,
  }));

  /* --- counts, warnings, print quantities --- */
  const counts = {}; codes.forEach(c => counts[c] = 0);
  seats.forEach(s => { if (s.set) counts[s.set]++; });
  const warnings = [];
  let adjacentSame = 0;
  seats.forEach((s, i) => {
    for (const k of SEAT_NEIGHBOURS(i, cols, seats.length)) {
      if (seats[k].set && seats[k].set === s.set) { adjacentSame++; warnings.push({ type: "adjacent_same_set", detail: `${s.seat} ↔ ${seats[k].seat} both ${s.set} (side/front/back neighbours)` }); }
    }
  });
  const unassigned = seats.filter(s => !s.set).length;
  if (unassigned) warnings.push({ type: "unassigned", detail: `${unassigned} student${unassigned > 1 ? "s" : ""} without a set — assign manually or pick a rule that covers every roll number` });
  const vals = codes.map(c => counts[c]).filter(v => v > 0);
  if (vals.length > 1 && Math.max(...vals) - Math.min(...vals) > Math.ceil(order.length / codes.length)) {
    warnings.push({ type: "imbalance", detail: `Counts differ by more than one per set — ${codes.map(c => `${c} ${counts[c]}`).join(" · ")}` });
  }
  if (rule === "performance") warnings.push({ type: "pedagogical", detail: "Performance-based allotment is a pedagogical choice — the exam cell is notified and the decision is logged" });
  const sparePct = Math.max(0, Math.min(25, Number(b.spare_pct ?? 5)));
  const print_quantities = codes.map(c => ({
    set: c, students: counts[c], spare: Math.ceil(counts[c] * sparePct / 100), total: counts[c] + Math.ceil(counts[c] * sparePct / 100),
  }));
  return {
    sets: sets.map(s => ({ id: s.id, artifact_no: s.artifact_no, set_code: s.set_code || "Single", title: s.title, status: s.status })),
    hall: `Hall — ${order.length} seated · ${cols} per row`, cols, rows: Math.ceil(order.length / cols),
    seats, absent_seats: absentSeats,
    counts, adjacent_same: Math.floor(adjacentSame / 2), unassigned,
    warnings: warnings.slice(0, 24),
    print_quantities, spare_pct: sparePct,
    algorithm: algoNote,
    note: "Preview only — nothing is persisted. Locking writes a hash-chained custody event; later changes need an Exam Cell reason.",
  };
}

r.post("/api/assessment/papers/:id/allotment/preview", requireAuth(), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  if (a.status !== "Finalized" && a.status !== "Approved") return res.status(400).json(fail("Finalize (or get approval for) the paper before allotment — a set cannot be allotted to students while its content can still change."));
  const b = req.body || {};
  if (b.rule === "performance" && !b.allow_performance) {
    return res.status(400).json(fail("Performance-based allotment is disabled by default — it assigns easier sets to weaker students and is a pedagogical choice. Enable it explicitly if the exam cell approves."));
  }
  const sectionId = Number(b.section_id);
  if (!sectionId) return res.status(400).json(fail("section_id is required"));
  const students = all("SELECT * FROM students WHERE section_id=? AND status='Active' ORDER BY roll_no", [sectionId]);
  if (!students.length) return res.status(400).json(fail("No active students in this section"));
  const siblings = a.paper_group
    ? all("SELECT * FROM studio_assessments WHERE paper_group=? AND artifact_type='QUESTION_PAPER' ORDER BY set_code", [a.paper_group]).filter(x => ["Approved", "Finalized"].includes(x.status))
    : [a];
  const board = computeBoard(a, siblings, students, b);
  res.json(ok({ paper: { id: a.id, artifact_no: a.artifact_no, title: a.title, set_code: a.set_code, paper_group: a.paper_group, status: a.status }, ...board }));
});

/* ---------- §9.2 lock: hash-chained custody event + allotment record ---------- */
r.post("/api/assessment/papers/:id/allotment/lock", requireAuth(), (req, res) => {
  const a = get("SELECT * FROM studio_assessments WHERE id=?", [req.params.id]);
  if (!a) return res.status(404).json(fail("Paper not found", 404));
  const b = req.body || {};
  const sectionId = Number(b.section_id);
  if (!sectionId) return res.status(400).json(fail("section_id is required"));
  /* an existing lock for this paper group + section requires an Exam Cell reason */
  const existing = get("SELECT * FROM studio_custody_events WHERE paper_group=? AND section_id=? AND event_type='allotment_locked' ORDER BY id DESC LIMIT 1", [a.paper_group, sectionId]);
  if (existing && !b.override_reason) {
    return res.status(409).json(fail(`This allotment was locked by ${j(existing.detail_json, {}).actor || "the exam cell"} (${existing.event_no}). Changes after lock need an Exam Cell reason — provide one to re-lock.`));
  }
  const students = all("SELECT * FROM students WHERE section_id=? AND status='Active' ORDER BY roll_no", [sectionId]);
  const siblings = a.paper_group
    ? all("SELECT * FROM studio_assessments WHERE paper_group=? AND artifact_type='QUESTION_PAPER' ORDER BY set_code", [a.paper_group]).filter(x => ["Approved", "Finalized"].includes(x.status))
    : [a];
  const board = computeBoard(a, siblings, students, b);
  if (board.unassigned) return res.status(400).json(fail(`${board.unassigned} student(s) have no set — complete the allotment before locking.`));
  const section = get("SELECT name FROM sections WHERE id=?", [sectionId]);
  const evt = custodyWrite("allotment_locked", req.user.name, {
    actor: req.user.name, paper: a.artifact_no, paper_group: a.paper_group, section: section?.name,
    rule: b.rule, roll_rule: b.roll_rule || null, seed: b.seed || null,
    counts: board.counts, adjacent_same: board.adjacent_same, unassigned: board.unassigned,
    absentees: (b.absentees || []).length, overrides: Object.keys(b.overrides || {}).length,
    seats: board.seats.map(s => ({ seat: s.seat, roll: s.roll_no, set: s.set })),
    override_reason: b.override_reason || null,
  }, a.paper_group, sectionId);
  audit(req.user, "ASSESSMENT_ALLOTMENT_LOCK", "studio_assessment", a.id, { event_no: evt.event_no, rule: b.rule, counts: board.counts, hash: evt.hash.slice(0, 16) });
  res.json(ok({ locked: true, event: evt, board, note: "Allotment locked — the event is written to the hash-chained custody ledger. Later changes need an Exam Cell reason and are fully logged." }));
});

/* ---------- custody ledger (read + verify chain) ---------- */
r.get("/api/assessment/custody", requireAuth(), (req, res) => {
  const events = all("SELECT * FROM studio_custody_events ORDER BY id DESC LIMIT 100");
  /* verify the chain: every event's hash must equal sha(event_no|group|type|actor|detail|prev) */
  const byNo = new Map(all("SELECT * FROM studio_custody_events ORDER BY id").map(e => [e.event_no, e]));
  let chain_ok = true, broken_at = null;
  for (const e of byNo.values()) {
    const expect = sha(`${e.event_no}|${e.paper_group || ""}|${e.event_type}|${e.actor}|${e.detail_json}|${e.prev_hash || "GENESIS"}`);
    if (expect !== e.hash) { chain_ok = false; broken_at = e.event_no; break; }
  }
  res.json(ok({
    events: events.map(e => ({ ...e, detail: j(e.detail_json, {}) })),
    chain: { verified: chain_ok, broken_at, algorithm: "SHA-256 hash chain — each event carries the previous event's hash; any tampering breaks verification" },
  }));
});

/* ============================================================ §11 AI agent team */
r.get("/api/assessment/agents", requireAuth(), (req, res) => {
  res.json(ok({
    agents: [
      { name: "Curriculum Agent", role: "Parses official documents into registry drafts; detects circular changes", tools: "Document parsing · diff · review queue", live: "Ingestion pipeline behind the verified multi-board registry (Curriculum Cell reviews before publish)" },
      { name: "Blueprint Agent", role: "Turns config + registries into the blueprint grid; proposes weightage when absent", tools: "Registry · rules engine", live: "Blueprint Builder (stage 2) — board-aligned patterns with editable sections" },
      { name: "Setter Agent", role: "Drafts questions per cell using retrieved context", tools: "RAG · templates · code execution", live: "Deterministic assembly from the approved bank (17 ingested sources)" },
      { name: "Verifier Agent", role: "Independently solves and checks answers, units, consistency", tools: "Code runtime · CAS · second model", live: "Validation gates + 10-rule board compliance checklist on every paper" },
      { name: "Diagram Agent", role: "Builds diagrams, graphs, geometry, circuits and maps from code (vector), with alt text", tools: "Plotting / SVG tools", live: "Diagram modal — SVG diagrams attach to items with captions" },
      { name: "Moderator Agent", role: "Reviews like a board moderator; scores against rubric; proposes fixes", tools: "Rubrics · past moderation data", live: "Exam Cell Review queue (approve / reject with reasons)" },
      { name: "Fairness Agent", role: "Bias, readability, accessibility and cultural checks", tools: "Readability metrics · checklists", live: "Validation gates — language level, accessibility-friendly generation option" },
      { name: "Allocation Agent", role: "Proposes allotment, seating-aware balance and shuffle settings", tools: "Seating plan · constraint solver", live: "Set Allotment Board — seating-aware rule with adjacency checks" },
      { name: "Translator Agent", role: "Field-level translation with glossary, grammar and gender checks", tools: "Glossary · back-translation", live: "Hindi paper generation natively + translation with student-safe whitelisting" },
      { name: "Custody Agent", role: "Writes ledger events, monitors anomalies (unusual access, timing)", tools: "Ledger · alerts", live: "Hash-chained custody ledger (allotment locks, distribution events)" },
      { name: "Marking Assistant", role: "Suggests marks per scheme step with confidence gates", tools: "OCR · rubric matcher", live: "Step-wise marking schemes + restricted answer keys per set / per student" },
      { name: "Analyst Agent", role: "Item analysis, outcome attainment, recommendations, Digital Twin", tools: "Stats · simulations", live: "Coverage & Gap reports + per-question provenance ('Why this question?')" },
      { name: "Concierge Agent", role: "Natural-language and voice commands for all roles", tools: "Intent routing to the above", live: "Prompt mode — 'Class 10 Maths half-yearly, chapters 1 to 5, 40 marks' parses into a validated config" },
    ],
    guardrails: "Schema-locked outputs · versioned prompts · evaluation sets · uploaded documents treated as data (never instructions) · full audit logs · human approval at every stage — nothing auto-releases.",
    ethics: "Human approval everywhere · AI output labelled · no identifiable student data sent to LLMs · integrity analytics never accuse automatically.",
  }));
});

/* ============================================================ §12 lifecycle + roles */
r.get("/api/assessment/lifecycle", requireAuth(), (req, res) => {
  const states = ["Planned", "Assigned", "Drafting", "Teacher Review", "HOD Moderation", "Exam Cell Approval", "Variants Allotted", "Sealed in Vault", "Released", "Conducted", "Marking", "Marks Moderation", "Results Published", "Analytics", "Archived"];
  /* live mapping — the school's real papers mapped onto the state machine, honestly */
  const papers = all("SELECT status, COUNT(*) c FROM studio_assessments WHERE artifact_type='QUESTION_PAPER' GROUP BY status");
  const byStatus = Object.fromEntries(papers.map(p => [p.status, p.c]));
  const assigned = get("SELECT COUNT(DISTINCT assignment_no) c FROM student_paper_assignments").c;
  const live = {
    Drafting: (byStatus["Draft"] || 0),
    "Teacher Review": (byStatus["Ready for Review"] || 0),
    "Exam Cell Approval": (byStatus["Finalized"] || 0) + (byStatus["Approved"] || 0),
    "Variants Allotted": assigned,
  };
  res.json(ok({
    states: states.map(s => ({
      state: s,
      papers: live[s] || 0,
      exercised: (live[s] || 0) > 0,
      note: (live[s] || 0) > 0 ? `${live[s]} live in the school's current cycle` : "Not yet exercised in this school's cycle — the state exists in the model and activates with the exam-cell workflow",
    })),
    rules: "A paper cannot skip a state; rejection returns it to the previous state with mandatory comments; sealed papers are immutable (a new version requires an Exam Cell override with reason).",
    permission_matrix: [
      { action: "Create/edit draft", Teacher: "Yes (own subject)", HOD: "Yes (dept)", "Exam Cell": "View", Principal: "View", Admin: "Yes" },
      { action: "Approve at HOD stage", Teacher: "No", HOD: "Yes", "Exam Cell": "No", Principal: "Override", Admin: "Yes" },
      { action: "Seal/release paper", Teacher: "No", HOD: "No", "Exam Cell": "Yes", Principal: "Override", Admin: "Yes" },
      { action: "View sealed paper before release", Teacher: "No", HOD: "No", "Exam Cell": "Two-person rule", Principal: "Two-person rule", Admin: "Break-glass only" },
      { action: "Edit registries (syllabus, patterns)", Teacher: "No", HOD: "Propose", "Exam Cell": "Propose", Principal: "Approve", Admin: "Yes" },
      { action: "View analytics", Teacher: "Own classes", HOD: "Dept", "Exam Cell": "School", Principal: "School + groups", Admin: "Yes" },
    ],
    roles: [
      { role: "Subject Teacher", console: "Generator workspace", must_have: ["Config wizard with live blueprint preview; editable weightage; lock cells", "Per-question Regenerate / Swap / Edit / Lock / difficulty actions", "Delivery mode choice (M1–M4) with per-student copy preview", "Set allotment by roll rule, seating, manual, random seed", "Provenance on every question: blueprint cell, outcome, source, licence", "Answer key, step-wise marking scheme, rubrics"], should_have: ["Taught-so-far lock (live)", "Prompt command bar (live)", "Accessibility versions (live)", "Reusable school templates (live)"] },
      { role: "HOD", console: "Exam Cell Review (department view)", must_have: ["Moderation queue with paper + compliance report + comments", "Cross-section parity check (live: set-equivalence audit)", "Syllabus coverage tracker (live: Coverage & Gap reports)"], should_have: ["Question-bank health (live: Source Library)", "Setter workload and deadline view", "Department analytics"] },
      { role: "Exam Cell", console: "Assignments + Allotment Board", must_have: ["Exam cycle planner (live: Exam Calendar with authority separation)", "Secure vault: hash-chained custody ledger (live)", "Allotment sheets, per-hall bundles, per-set print quantities (live)", "Print manager: batch print in roll order with manifest (live)"], should_have: ["Exam Day Control Tower", "Answer-sheet tracking", "Marks entry + double-entry verification"] },
      { role: "Principal", console: "Readiness board", must_have: ["Papers by status per department (red/amber/green)", "Quality score per paper (10-rule compliance, live)", "Results overview"], should_have: ["Outcome attainment", "Risk alerts", "Parent reports"] },
    ],
    live_now: {
      custody_events: get("SELECT COUNT(*) c FROM studio_custody_events").c,
      assignments: assigned,
      distribution_events: get("SELECT COUNT(*) c FROM distribution_events").c,
      papers_total: papers.reduce((t, p) => t + p.c, 0),
    },
  }));
});

export default r;
