"use client";
// Academics — hub (13 cards per spec order) + Academic Management, Curriculum, Syllabus, Homework, Resources, Exams, Results.
import * as React from "react";
import { BookMarked, GitBranch, BookOpenCheck, LayoutGrid, NotebookPen, Trophy, BookOpen, Library, Route, FileSpreadsheet, FolderOpen, CalendarClock, LayoutDashboard, ClipboardList, FileCheck2, FlaskConical, Award, ScrollText, Sparkles, ChevronRight, Save, Plus, ArrowRight, IdCard, RefreshCw, Share2, Layers, Clock, DoorOpen, CalendarDays, Users, BarChart3, Upload, Wand2, Pencil, Eye, Trash2, ClipboardCheck, FileText, FileCheck, Globe2 } from "lucide-react";
import { useApp } from "@/lib/school/store";
import { api } from "@/lib/school/api";
import { cn } from "@/lib/utils";
import { Hero, ModuleCard, CardGrid, HubCards, CardSection, SectionJump, KpiCard, Panel, TabBar, DataTable, StatusChip, Button, Select, SearchInput, Modal, Field, inputCls, EmptyState, InlineLoader, ErrorState, useApi, Banner, LoadingSkeleton, BarChart } from "../shared";
import { DocPage, DocPreview, numberInWords } from "../doc-preview";
import { ShareDialog } from "../share-dialog";
import { ExaminationsPage } from "@/learnx-cc/src/CommandCentre.jsx";
import { learnxStore, learnxMe } from "@/learnx-cc/learnx-store.js";

const H = () => {
  const n = useApp(s => s.navigate);
  const [q, setQ] = React.useState("");
  const ov = useApi<any>("/api/rw/overview");
  const o = ov.data;
  const needle = q.trim().toLowerCase();
  type C = { title: string; description: string; icon: any; badge?: string; cta?: string; go: () => void };
  const groups: { id: string; title: string; description: string; cards: C[] }[] = [
    { id: "acad-classes", title: "Classes & daily schedule", description: "Grades, sections, timetables and today's classes.", cards: [
      { title: "Academic Management", description: "Grades, sections & academic structure", icon: BookOpen, go: () => n("academics", "academic-management") },
      { title: "Smart Timetable", description: "AI-powered schedule management", icon: Clock, badge: "SMART", go: () => n("academics", "timetable") },
      { title: "Academic Hub", description: "Today's classes and substitutions", icon: LayoutGrid, go: () => n("academics", "hub-view") },
      { title: "Class Attendance", description: "Daily live registers, parent alerts & staff HR submissions", icon: ClipboardCheck, go: () => n("academics", "class-attendance") },
    ] },
    { id: "acad-curriculum", title: "Curriculum & teaching", description: "What is taught, how it is planned and how far each class has reached.", cards: [
      { title: "Curriculum & Subjects", description: "Subjects, boards & curriculum mapping", icon: BookMarked, go: () => n("academics", "curriculum") },
      { title: "Learning Path Viewer", description: "Visual curriculum progression viewer", icon: GitBranch, go: () => n("academics", "learning-path") },
      { title: "Syllabus & Lessons", description: "Lesson plans and syllabus coverage", icon: BookOpenCheck, go: () => n("academics", "syllabus") },
      { title: "Curriculum Coverage Tracker", description: "Planned vs covered topics, heatmap and HOD summary", icon: FileSpreadsheet, go: () => n("academics", "coverage", { tab: "dashboard" }, ["Curriculum & Syllabus", "Curriculum Coverage & Syllabus Tracker"]) },
      { title: "AI Lesson Planning", description: "5E lesson plans, generator & HOD review", icon: Sparkles, badge: "AI", cta: "New plan", go: () => n("academics", "lesson-plan") },
      { title: "Study Resources", description: "Digital learning materials library", icon: Library, go: () => n("academics", "resources") },
      { title: "Homework Management", description: "Assignments, submissions and grading", icon: ClipboardList, go: () => n("academics", "homework") },
      { title: "AI Academic Studio", description: "Lesson PPT, question papers & evaluation", icon: Sparkles, badge: "AI", go: () => n("ai", "studio") },
    ] },
    { id: "acad-assess", title: "Assessment tools", description: "Papers, short tests and exam eligibility — results flow into the workspace above.", cards: [
      { title: "Question Paper & Assessment", description: "Blueprint-based paper generator with sets A/B/C", icon: Layers, badge: "AI", cta: "New paper", go: () => n("ai", "studio", { tab: "generator" }, ["Examinations", "Question Paper & Assessment"]) },
      { title: "Unit Tests", description: "Short-cycle assessments per unit", icon: FlaskConical, go: () => n("academics", "unit-tests") },
      { title: "Exam Clearance Desk", description: "Fee status and 75% attendance line per exam session", icon: FileCheck2, go: () => n("academics", "exam-clearance") },
      { title: "Student Progress Report", description: "Grade history, trends, support flags & AI narrative", icon: BarChart3, go: () => n("academics", "progress", undefined, ["Student Progress & Insights", "Student Longitudinal Progress Report"]) },
    ] },
    { id: "acad-certs", title: "Transcripts & certificates", description: "Official documents issued from academic records.", cards: [
      { title: "Student Transcript Generator", description: "Official transcripts with approvals and QR verification", icon: Award, cta: "New transcript", go: () => n("academics", "transcript-generator", undefined, ["Transcripts & Certificates", "Student Transcript Generator", "New Transcript"]) },
      { title: "Transcript Issue Register", description: "Issued transcripts, serials and QR status", icon: ScrollText, go: () => n("academics", "transcript-register", undefined, ["Transcripts & Certificates", "Transcript Issue Register"]) },
      { title: "Board Registration Export", description: "PEN, APAAR & masked Aadhaar with completeness check", icon: FileCheck, go: () => n("academics", "board-export") },
      { title: "80C Tuition Fee Certificate", description: "Per student per financial year, tuition head only", icon: FileText, go: () => n("academics", "cert-80c") },
    ] },
  ];
  const match = (c: { title: string; description: string; badge?: string }) => !needle || `${c.title} ${c.description} ${c.badge ?? ""}`.toLowerCase().includes(needle);
  const featuredText = "Examinations Results Report Cards marks entry score sheets broadsheet Nigeria WAEC CBSE publish print";
  const showFeatured = !needle || featuredText.toLowerCase().includes(needle);
  const shown = groups.map(g => ({ ...g, cards: g.cards.filter(match) })).filter(g => g.cards.length);
  const open = (view?: string) => n("academics", "results-workspace", view ? { view } : undefined, "Examinations & Results");
  const flags = ["🇮🇳", "🇳🇬", "🇬🇭", "🇰🇪", "🇬🇧", "🇺🇸"];
  return (
    <div className="space-y-5">
      <Hero title="Academics" subtitle="Classes, curriculum, examinations, results and transcripts" icon={BookOpen} />
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Filter academics modules" className="w-full max-w-[300px]" />
        <SectionJump items={[{ id: "acad-results", label: "Examinations & Results" }, ...groups.map(g => ({ id: g.id, label: g.title }))]} />
      </div>
      {showFeatured && (
        <section id="acad-results" className="scroll-mt-20">
          <button onClick={() => open()} className="group relative w-full overflow-hidden rounded-[20px] border border-[#1B2B6E]/20 bg-[linear-gradient(115deg,#0B1020_0%,#1B2B6E_58%,#263FA8_100%)] p-5 text-left text-white shadow-[0_12px_34px_rgba(27,43,110,0.25)] transition-all hover:-translate-y-0.5 hover:shadow-[0_18px_40px_rgba(27,43,110,0.32)]">
            <span className="pointer-events-none absolute -right-12 -top-16 h-64 w-64 rounded-full bg-white/5" />
            <div className="relative flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 max-w-2xl">
                <div className="flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/70"><Trophy className="h-3.5 w-3.5" />Examinations & Results · one workspace</div>
                <div className="mt-1.5 text-[22px] font-bold leading-tight tracking-[-0.02em]">Exams, marks entry, results & report cards</div>
                <p className="mt-1.5 text-[13px] leading-relaxed text-white/75">Pick the country and report-card format, let teachers enter marks (or import Excel), review and approve, calculate grades and positions, then publish and print every card — India CBSE/ICSE/State, Nigeria WAEC & Primary, Ghana, Kenya, UK and US formats.</p>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {["Set up", "Enter", "Review", "Calculate", "Publish"].map((s, i) => (
                    <React.Fragment key={s}><span className="rounded-full bg-white/12 px-2.5 py-1 text-[11.5px] font-semibold ring-1 ring-white/15">{i + 1} · {s}</span>{i < 4 && <ChevronRight className="h-3 w-3 text-white/40" />}</React.Fragment>
                  ))}
                  <span className="ml-1 text-[15px] tracking-[0.2em]">{flags.join("")}</span>
                </div>
              </div>
              <div className="grid min-w-[260px] grid-cols-2 gap-2">
                {[["Term readiness", o ? `${o.readiness}%` : "…"], ["Waiting for review", o ? o.sheets.submitted : "…"], ["Classes calculated", o ? `${o.calc.calculated}/${o.calc.classes}` : "…"], ["Cards published", o ? o.release.cards : "…"]].map(([l, v]) => (
                  <div key={l as string} className="rounded-xl bg-white/10 px-3 py-2 ring-1 ring-white/10"><div className="text-[10px] font-bold uppercase tracking-[0.08em] text-white/60">{l}</div><div className="text-[18px] font-bold">{v}</div></div>
                ))}
              </div>
            </div>
            <div className="relative mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[12.5px] font-bold text-[#1B2B6E] group-hover:gap-2.5">Open results workspace<ArrowRight className="h-3.5 w-3.5" /></span>
              {[["Score entry", "entry"], ["Review sheets", "review"], ["Broadsheet", "broadsheet"], ["Publish report cards", "publish"], ["Print centre", "print"]].map(([l, v]) => (
                <span key={v} role="link" tabIndex={0} onClick={e => { e.stopPropagation(); open(v); }} onKeyDown={e => { if (e.key === "Enter") { e.stopPropagation(); open(v); } }}
                  className="cursor-pointer rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-white/80 ring-1 ring-white/15 hover:bg-white/10 hover:text-white">{l}</span>
              ))}
            </div>
          </button>
        </section>
      )}
      {shown.map(g => (
        <CardSection key={g.id} id={g.id} title={g.title} description={g.description} cols={4}>
          {g.cards.map(c => <ModuleCard key={c.title} title={c.title} description={c.description} icon={c.icon} badge={c.badge} cta={c.cta} onClick={c.go} />)}
        </CardSection>
      ))}
      {needle && !shown.length && !showFeatured && <p className="rounded-2xl border border-dashed border-[#DBE1EC] bg-white px-4 py-8 text-center text-[14px] text-[#64748B]">No modules match “{q.trim()}”.</p>}
    </div>
  );
};
export const AcademicsHub = H;

/* ===== Academic Management: grades → sections → section detail ===== */
export function AcademicManagement() {
  const navigate = useApp(s => s.navigate);
  const { data, loading, error, reload } = useApi<any>("/api/academics/grades");
  const secQ = useApi<any>("/api/academics/sections");
  if (loading) return <LoadingSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <div className="space-y-4">
      <Hero title="Academic Management" subtitle="Grades, sections and academic structure" icon={Library} />
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Grades" value={data?.kpis?.grades ?? "—"} icon={BookOpen} />
        <KpiCard label="Sections" value={data?.kpis?.sections ?? "—"} icon={Library} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Subjects" value={data?.kpis?.subjects ?? "—"} icon={FileSpreadsheet} tone="bg-amber-50 text-lx-attention" />
        <KpiCard label="Timetable Slots" value={data?.kpis?.timetableSlots ?? "—"} icon={CalendarClock} tone="bg-cyan-50 text-cyan-700" />
      </div>
      <Panel title="Grades & sections" subtitle="Click a section to open its roster, subjects and timetable">
        <DataTable
          rows={data?.grades || []}
          onRowClick={g => navigate("academics", "grade", { id: g.id }, g.name)}
          columns={[
            { key: "name", label: "Grade", render: g => <span className="font-semibold">{g.name}</span> },
            { key: "sections", label: "Sections", render: g => <span className="flex gap-1">{(secQ.data?.sections || []).filter((s: any) => s.grade_id === g.id).map((s: any) => <button key={s.id} onClick={e => { e.stopPropagation(); navigate("academics", "section", { id: s.id }, `${g.name} · ${s.name}`); }} className="rounded-md border border-lx-border bg-white px-2 py-0.5 text-[11.5px] font-medium text-lx-primary hover:bg-lx-selected">{s.name}</button>)}</span> },
            { key: "students", label: "Students" },
            { key: "subjects", label: "Subjects" },
            { key: "go", label: "", className: "text-right", render: g => <ChevronRight className="ml-auto h-4 w-4 text-slate-300" /> },
          ]} />
      </Panel>
      <PerformanceHeatmap />
    </div>
  );
}

/* ===== Class Performance Heatmap (wow) — grade × subject at a glance ===== */
function PerformanceHeatmap() {
  const { data, loading, error, reload } = useApi<any>("/api/academics/performance-heatmap");
  if (loading) return <Panel title="Class performance heatmap"><LoadingSkeleton rows={4} /></Panel>;
  if (error) return <Panel title="Class performance heatmap"><ErrorState message={error} onRetry={reload} /></Panel>;
  const { grades = [], subjects = [], cells = {}, weak = [], strong = [], exam } = data || {};
  const tone = (v: any) => {
    const n = Number(v);
    if (Number.isNaN(n)) return "bg-slate-50 text-slate-300";
    if (n < 45) return "bg-red-100 text-red-700";
    if (n < 55) return "bg-orange-100 text-orange-700";
    if (n < 65) return "bg-amber-100 text-amber-700";
    if (n < 75) return "bg-lime-100 text-lime-700";
    return "bg-emerald-100 text-emerald-700";
  };
  return (
    <Panel title="Class performance heatmap" subtitle={`Grade × subject class-average % — ${exam || ""}. Red cells are your intervention list.`}>
      <div className="overflow-x-auto lx-scroll">
        <table className="w-full min-w-[560px] border-separate border-spacing-0.5 text-[11px]">
          <thead><tr>
            <th className="sticky left-0 z-10 bg-white px-2 py-1.5 text-left text-[10.5px] font-semibold uppercase text-slate-400">Grade</th>
            {subjects.map(s => <th key={s} className="px-1.5 py-1.5 text-center text-[10px] font-semibold uppercase text-slate-400">{s.length > 9 ? s.slice(0, 8) + "…" : s}</th>)}
          </tr></thead>
          <tbody>
            {grades.map(g => (
              <tr key={g}>
                <td className="sticky left-0 z-10 bg-white px-2 py-1 text-left font-semibold text-lx-navy">{g}</td>
                {subjects.map(s => {
                  const v = cells[`${g}|${s}`];
                  return <td key={s} className={`px-1.5 py-1.5 text-center font-semibold ${tone(v)}`}>{v ?? "·"}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap gap-3 text-[10.5px] font-medium text-slate-500">
        {[["< 45", "bg-red-100"], ["45–54", "bg-orange-100"], ["55–64", "bg-amber-100"], ["65–74", "bg-lime-100"], ["75+", "bg-emerald-100"]].map(([l, c]) => (
          <span key={l} className="inline-flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded-sm ${c}`} />{l}%</span>
        ))}
      </div>
      {weak.length > 0 && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <div className="rounded-xl border border-red-100 bg-red-50/50 p-3">
            <div className="text-[11px] font-bold uppercase tracking-wide text-red-600">Needs intervention</div>
            {weak.map((w: any, i: number) => <div key={i} className="mt-1 text-[12px] text-lx-ink"><span className="font-semibold text-lx-navy">{w.grade} · {w.subject}</span> — class average {w.pct}% ({w.n} students)</div>)}
          </div>
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
            <div className="text-[11px] font-bold uppercase tracking-wide text-lx-positive">Celebrate these</div>
            {strong.map((w: any, i: number) => <div key={i} className="mt-1 text-[12px] text-lx-ink"><span className="font-semibold text-lx-navy">{w.grade} · {w.subject}</span> — class average {w.pct}%</div>)}
          </div>
        </div>
      )}
    </Panel>
  );
}

export function SectionDetail({ id }: { id: number }) {
  const { data, loading, error, reload } = useApi<any>(`/api/academics/sections/${id}`);
  const [idCardsOpen, setIdCardsOpen] = React.useState(false);
  const idQ = useApi<any>(idCardsOpen ? `/api/students/id-cards?section_id=${id}` : null, [idCardsOpen]);
  if (loading) return <LoadingSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const s = data?.section || {};
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  return (
    <div className="space-y-4">
      <Hero title={`${s.grade} · Section ${s.name}`} subtitle={`Class teacher: ${s.teacher || "—"} · ${data?.students?.length ?? 0} students`} icon={Library}
        action={<Button size="sm" variant="primary" icon={IdCard} onClick={() => setIdCardsOpen(true)}>Print class ID cards</Button>} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Students" subtitle="Roster with Term 1 averages">
          <DataTable rows={data?.students || []} columns={[
            { key: "roll_no", label: "Roll" },
            { key: "name", label: "Student", render: r => <span className="font-medium">{r.name}</span> },
            { key: "gender", label: "Gender" },
            { key: "avg_score", label: "Term 1 Avg", render: r => r.avg_score ? <span className="font-semibold text-lx-primary">{r.avg_score}</span> : "—" },
          ]} />
        </Panel>
        <Panel title="Subjects & teachers">
          <DataTable rows={data?.subjects || []} columns={[
            { key: "name", label: "Subject" },
            { key: "code", label: "Code" },
            { key: "teacher", label: "Teacher", render: r => r.teacher || "—" },
          ]} />
        </Panel>
      </div>
      <Panel title="Weekly timetable">
        <div className="overflow-x-auto lx-scroll">
          <table className="w-full min-w-[640px] text-left text-[12px]">
            <thead><tr className="border-b border-lx-border">
              <th className="px-2 py-2 text-[11px] font-semibold uppercase text-slate-400">Period</th>
              {days.map(d => <th key={d} className="px-2 py-2 text-[11px] font-semibold uppercase text-slate-400">{d.slice(0, 3)}</th>)}
            </tr></thead>
            <tbody>
              {[1, 2, 3, 4, 5, 6].map(p => (
                <tr key={p} className="border-b border-lx-border/50">
                  <td className="px-2 py-2 font-semibold text-lx-navy">{p}</td>
                  {days.map(d => {
                    const slot = (data?.timetable || []).find((t: any) => t.day === d && t.period === p);
                    return <td key={d} className="px-2 py-2">
                      {slot ? <div className="rounded-lg bg-lx-selected/70 px-2 py-1.5"><div className="font-medium text-lx-primary">{slot.subject}</div><div className="text-[10px] text-slate-500">{slot.start_time}</div></div> : <span className="text-slate-300">—</span>}
                    </td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <IdCardsModal open={idCardsOpen} onClose={() => setIdCardsOpen(false)} q={idQ} sectionLabel={`${s.grade} · ${s.name}`} />
    </div>
  );
}

/* ===== ID Cards (wow) — CR80 cards, 8 per A4, print-ready via DocPreview ===== */
function IdCardsModal({ open, onClose, q, sectionLabel }: { open: boolean; onClose: () => void; q: any; sectionLabel: string }) {
  const school = q.data?.school || {};
  const students: any[] = q.data?.students || [];
  const pages: React.ReactNode[] = [];
  for (let i = 0; i < Math.max(1, Math.ceil(students.length / 8)); i++)
    pages.push(
      <DocPage key={i}>
        <div className="grid grid-cols-2 gap-[10px]">
          {students.slice(i * 8, i * 8 + 8).map(st => (
            <div key={st.id} className="flex h-[152px] overflow-hidden rounded-[10px] border border-slate-300 bg-white" style={{ boxShadow: "0 1px 3px rgba(0,0,0,0.08)" }}>
              <div className="flex w-[58px] shrink-0 flex-col items-center justify-center gap-1.5 bg-gradient-to-b from-[#3048B8] to-[#1e2f7a] py-2 text-white">
                <span className="flex h-[46px] w-[46px] items-center justify-center rounded-full border-2 border-white/70 bg-white/15 text-[15px] font-bold">{st.name.split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</span>
                <span className="rounded-full bg-white/20 px-1.5 py-px text-[8px] font-semibold tracking-wide">{st.roll_no ? `ROLL ${st.roll_no}` : "STUDENT"}</span>
              </div>
              <div className="flex min-w-0 flex-1 flex-col justify-between px-2.5 py-2">
                <div>
                  <div className="truncate text-[12.5px] font-bold text-[#172B55]">{st.name}</div>
                  <div className="text-[9.5px] font-semibold text-[#3048B8]">{sectionLabel}</div>
                  <div className="mt-1.5 space-y-[3px] text-[8.5px] leading-none text-slate-600">
                    <div><span className="inline-block w-[44px] font-semibold text-slate-400">Adm. No</span> {st.admission_no}</div>
                    <div><span className="inline-block w-[44px] font-semibold text-slate-400">DOB</span> {st.dob}</div>
                    <div><span className="inline-block w-[44px] font-semibold text-slate-400">Blood</span> {st.blood_group || "—"}</div>
                    <div className="truncate"><span className="inline-block w-[44px] font-semibold text-slate-400">Guardian</span> {st.guardian || "—"}</div>
                    <div className="truncate"><span className="inline-block w-[44px] font-semibold text-slate-400">Phone</span> {st.guardian_phone || "—"}</div>
                  </div>
                </div>
                <div className="flex items-end justify-between">
                  <div className="text-[8px] leading-tight text-slate-500">
                    <div className="font-bold text-[#172B55]">{school["school.name"] || "Silver Oak High School"}</div>
                    <div>{school["school.address"] ? school["school.address"].slice(0, 34) : "Bengaluru"} · {school["school.phone"] || ""}</div>
                  </div>
                  <div className="shrink-0 rounded border border-slate-300 p-[3px]">
                    <div className="h-[16px] w-[46px]" style={{ backgroundImage: "repeating-linear-gradient(0deg,#172B55 0 2px,#fff 2px 3px,#3048B8 3px 5px,#fff 5px 6px)" }} />
                    <div className="mt-px text-center text-[6px] font-semibold tracking-widest text-slate-500">{school["school.code"] || "SOHS"}-{q.data?.session || "2026-27"}</div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-2 text-center text-[8px] text-slate-400">Valid till {q.data?.valid_till} · If found, please return to the school office · Computer-generated identity card</div>
      </DocPage>
    );
  return (
    <DocPreview open={open} onClose={onClose}
      title={`Student ID Cards — ${sectionLabel}`}
      meta={[`${students.length} students`, `${Math.max(1, Math.ceil(students.length / 8))} A4 pages (8 cards each)`, "CR80 standard"]}
      pages={q.loading ? [<DocPage key="l"><InlineLoader label="Preparing cards" /></DocPage>] : q.error ? [<DocPage key="e"><ErrorState message={q.error} onRetry={q.reload} /></DocPage>] : pages}
      footerNote="Print / Save as PDF prints ONLY the cards — no menus, no app chrome. Each card carries the guardian number so found cards reach home fast." />
  );
}

/* ===== Curriculum & Subjects ===== */
export function CurriculumView() {
  const { data, loading, error, reload } = useApi<any>("/api/academics/overview");
  const sectionsQ = useApi<any>("/api/academics/sections");
  if (loading) return <LoadingSkeleton rows={4} />;
  return (
    <div className="space-y-4">
      <Hero title="Curriculum & Subjects" subtitle="Subjects, boards and curriculum mapping" icon={BookOpen} />
      <Panel title="Board mapping" subtitle="CBSE · Academic year 2026-27">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(data?.exams || []).length >= 0 && ["English", "Hindi", "Kannada", "Mathematics", "Science", "EVS", "Social Studies", "Computer Science", "Physics", "Chemistry", "Biology", "Accountancy", "Art & Craft", "Music", "Physical Education"].map(s => (
            <div key={s} className="flex items-center justify-between rounded-xl border border-lx-border bg-white px-3.5 py-2.5">
              <span className="text-[13px] font-medium text-lx-navy">{s}</span>
              <span className="rounded-md bg-lx-selected px-2 py-0.5 text-[10.5px] font-semibold text-lx-primary">CBSE</span>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Sections by grade">
        <div className="flex flex-wrap gap-1.5">
          {(sectionsQ.data?.sections || []).map((s: any) => (
            <span key={s.id} className="rounded-lg border border-lx-border bg-white px-2.5 py-1 text-[12px] text-lx-navy">{s.grade} · {s.section} <span className="text-slate-400">({s.students})</span></span>
          ))}
        </div>
      </Panel>
    </div>
  );
}

/* ===== Syllabus & Lessons ===== */
export function SyllabusView() {
  const gradesQ = useApi<any>("/api/academics/grades");
  const [gradeId, setGradeId] = React.useState("");
  const [subjectId, setSubjectId] = React.useState("4");
  const subjects = [{ v: "1", l: "English" }, { v: "2", l: "Hindi" }, { v: "3", l: "Kannada" }, { v: "4", l: "Mathematics" }, { v: "5", l: "Science" }, { v: "7", l: "Social Studies" }];
  const syll = useApi<any>(`/api/academics/syllabus?grade_id=${gradeId || 3}&subject_id=${subjectId}`, [gradeId, subjectId]);
  return (
    <div className="space-y-4">
      <Hero title="Syllabus & Lessons" subtitle="Lesson plans and syllabus coverage" icon={FileSpreadsheet} />
      <Panel title="Chapter coverage" actions={
        <>
          <Select value={gradeId} onChange={setGradeId} placeholder="Grade" options={(gradesQ.data?.grades || []).map((g: any) => ({ value: String(g.id), label: g.name }))} />
          <Select value={subjectId} onChange={setSubjectId} placeholder="Subject" options={subjects.map(s => ({ value: s.v, label: s.l }))} />
        </>}>
        {syll.loading ? <InlineLoader /> : (
          <div className="space-y-2">
            {(syll.data?.chapters || []).map((c: any) => (
              <div key={c.id} className="flex items-center gap-3 rounded-xl border border-lx-border p-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-lx-selected text-[12px] font-bold text-lx-primary">{c.no}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold text-lx-navy">{c.title}</div>
                  <div className="mt-1 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-lx-primary" style={{ width: `${(c.completed / c.periods) * 100}%` }} />
                  </div>
                </div>
                <div className="text-right text-[11.5px] text-slate-400">{c.completed}/{c.periods} periods</div>
                <StatusChip status={c.status} />
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

/* ===== Homework ===== */
export function HomeworkView() {
  const { data, loading, error, reload } = useApi<any>("/api/academics/homework");
  if (loading) return <LoadingSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <div className="space-y-4">
      <Hero title="Homework Management" subtitle="Assignments, submissions and grading" icon={ClipboardList} />
      <Panel title="Recent homework" subtitle="Submission counts are live from the database">
        <DataTable rows={data?.homework || []} columns={[
          { key: "title", label: "Title", render: r => <span className="font-medium">{r.title}</span> },
          { key: "grade", label: "Class", render: r => `${r.grade} · ${r.section}` },
          { key: "subject", label: "Subject" },
          { key: "teacher", label: "Teacher" },
          { key: "due_date", label: "Due" },
          { key: "submissions", label: "Submissions", render: r => <span className="font-semibold text-lx-primary">{r.submissions}/{r.total_students}</span> },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
        ]} empty={<EmptyState title="No homework assigned yet" />} />
      </Panel>
    </div>
  );
}

/* ===== Study Resources ===== */
export function ResourcesView() {
  const { data, loading, error, reload } = useApi<any>("/api/academics/resources");
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState<any>({ title: "", type: "PDF", url: "" });
  const [err, setErr] = React.useState("");
  return (
    <div className="space-y-4">
      <Hero title="Study Resources" subtitle="Approved notes, materials and links" icon={FolderOpen}
        action={<Button variant="primary" icon={Plus} onClick={() => setOpen(true)}>Add Resource</Button>} />
      <Panel title="Resource library">
        {loading ? <LoadingSkeleton rows={4} /> : (
          <DataTable rows={data?.resources || []} columns={[
            { key: "title", label: "Title", render: r => <span className="font-medium">{r.title}</span> },
            { key: "grade", label: "Grade" },
            { key: "subject", label: "Subject" },
            { key: "type", label: "Type", render: r => <StatusChip status={r.type} /> },
            { key: "uploader", label: "Uploaded by" },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            { key: "open", label: "", render: r => r.url ? <a href={r.url} target="_blank" rel="noreferrer" className="text-[12px] font-semibold text-lx-primary hover:underline">Open →</a> : "—" },
          ]} empty={<EmptyState title="No resources published yet" />} />
        )}
      </Panel>
      <Modal open={open} onClose={() => setOpen(false)} title="Add study resource"
        footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="primary" onClick={async () => { setErr(""); try { await api("/api/academics/resources", { method: "POST", body: JSON.stringify(form) }); setOpen(false); reload(); } catch (e: any) { setErr(e.message); } }}>Publish</Button></>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="mt-2 space-y-3">
          <Field label="Title" required><input className={inputCls} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Fractions — revision notes" /></Field>
          <Field label="Type" required><select className={inputCls} value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}><option>PDF</option><option>DOCX</option><option>PPT</option><option>Link</option></select></Field>
          <Field label="URL" hint="Optional for uploads; required for links."><input className={inputCls} value={form.url} onChange={e => setForm({ ...form, url: e.target.value })} placeholder="https://…" /></Field>
        </div>
      </Modal>
    </div>
  );
}

/* ===== Examinations + marks entry (rebuilt per user request) =====
   Flow: exam → grade → section ⇒ real roster + the REAL subjects that grade studies
   (grade_subjects with teacher attribution). Matrix marks entry with validation,
   keyboard navigation (Enter = next student), live grade preview and live class
   statistics — then report cards with BOARD-TEMPLATE SELECTION: the same raw marks
   are graded and laid out per the selected board's marking scheme (CBSE 9-point /
   school classic / Karnataka state register) before anything is generated. */
const GL_CLIENT = (p: number) => p >= 91 ? "A+" : p >= 81 ? "A" : p >= 71 ? "B" : p >= 61 ? "C" : p >= 51 ? "D" : "E";

export function ExamsView({ prefill }: { prefill?: any } = {}) {
  // Edition 14 (Master Build Stage 2): the kit's Examinations workspace replaces this page's body —
  // one screen for every mark (board templates, unified score sheets, review, results, broadsheet,
  // publishing, report cards). The app's own sidebar/header stay; the page mounts the kit's
  // ExaminationsPage over the live store with the signed-in user in the kit's role shape.
  const user = useApp(s => s.user);
  const [me, setMe] = React.useState<any>(null);
  React.useEffect(() => {
    let live = true;
    learnxMe().then(u => { if (live) setMe(u ?? (user ? { id: String(user.id), name: user.name, role: "visitor", classIds: [], childIds: [] } : null)); }).catch(() => { if (live && user) setMe({ id: String(user.id), name: user.name, role: "visitor", classIds: [], childIds: [] }); });
    return () => { live = false; };
  }, [user?.id]);
  if (!me) return <LoadingSkeleton rows={3} />;
  const open = {
    ...(prefill?.class != null ? { classId: String(prefill.class) } : {}),
    ...(prefill?.sheet != null ? { sheetId: String(prefill.sheet) } : {}),
    ...(typeof prefill?.tab === "string" ? { tab: prefill.tab } : {}),
  };
  return (
    <div className="h-[calc(100vh-64px)] min-h-[560px] p-3">
      <ExaminationsPage store={learnxStore} user={me} open={open} style={{}} />
    </div>
  );
}


/* ---------- A4 report-card layouts (one per board template) ---------- */
function RcScaleLegend({ scale }: { scale: any[] }) {
  return <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500">{scale.map((s, i) => (
    <span key={s.band}><b className="text-[#172B55]">{s.band}</b>{i === 0 ? ` ≥ ${s.min}` : ` ${s.min}–${scale[i - 1].min - 1}`}</span>
  ))}<span><b className="text-[#172B55]">{scale[scale.length - 1].band}</b> &lt; {scale[scale.length - 2].min}</span></div>;
}
function RcSignatures({ left = "Class Teacher", right = "Principal" }: { left?: string; right?: string }) {
  return (
    <div className="mt-8 flex items-end justify-between gap-6 text-[11px] text-slate-500">
      <div className="flex-1 border-t border-dotted border-slate-400 pt-1 text-center">{left}</div>
      <div className="w-28 text-center text-[10px] italic text-slate-400">school seal</div>
      <div className="flex-1 border-t border-dotted border-slate-400 pt-1 text-center">{right}</div>
    </div>
  );
}
function ReportCardPage({ d }: { d: any }) {
  const code = d.template.code;
  const s = d.student, t = d.totals;
  const att = d.attendance;
  if (code === "STATE-KA") {
    return (
      <DocPage className="font-serif">
        <div className="text-center">
          <div className="text-[15px] font-bold tracking-wide text-[#172B55]">{d.school.name}</div>
          <div className="mt-0.5 text-[11px] text-slate-600">{d.template.board}{d.school.affiliation_no ? ` · Affiliation No. ${d.school.affiliation_no}` : ""}</div>
          {d.school.address && <div className="text-[10px] text-slate-500">{d.school.address}</div>}
          <div className="mx-auto mt-2 w-fit border-y-2 border-double border-[#172B55] px-8 py-1 text-[15px] font-bold tracking-[0.2em] text-[#172B55]">STATEMENT OF MARKS</div>
          <div className="mt-1 text-[11px] text-slate-600">{d.exam.name} ({d.exam.term}) · {d.exam.exam_date} · Register style — school-adopted format</div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-x-8 gap-y-1.5 border border-slate-300 p-3.5 text-[12px]">
          {[["Name of the candidate", s.name], ["Register / Admission No.", s.admission_no], ["Class & Section", `${s.grade} · ${s.section}`], ["Roll No.", String(s.roll_no)], ["Father / Guardian", s.guardian || "—"], ["Date of birth", s.dob || "—"]].map(([k, v]) => (
            <div key={k} className="flex items-baseline gap-2"><span className="w-40 text-slate-600">{k}</span><span className="flex-1 border-b border-dotted border-slate-400 text-[#172B55]">{v}</span></div>
          ))}
        </div>
        <table className="mt-4 w-full border-collapse text-[12px]">
          <thead><tr className="bg-[#F1F4F9] text-[10.5px] uppercase tracking-wide text-slate-600">
            <th className="border border-slate-300 px-2 py-1.5 text-left">Code</th><th className="border border-slate-300 px-2 py-1.5 text-left">Subject</th>
            <th className="border border-slate-300 px-2 py-1.5 text-right">Max</th><th className="border border-slate-300 px-2 py-1.5 text-right">Marks</th>
            <th className="border border-slate-300 px-2 py-1.5 text-right">%</th><th className="border border-slate-300 px-2 py-1.5 text-center">Grade</th>
            <th className="border border-slate-300 px-2 py-1.5 text-right">Class Avg</th>
          </tr></thead>
          <tbody>
            {d.subjects.map((su: any) => (
              <tr key={su.id}>
                <td className="border border-slate-300 px-2 py-1.5 font-mono text-[11px] text-slate-600">{su.code}</td>
                <td className="border border-slate-300 px-2 py-1.5 text-[#172B55]">{su.name}{su.teacher ? <span className="ml-2 text-[10px] text-slate-400">({su.teacher})</span> : null}</td>
                <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">{su.max_marks}</td>
                <td className="border border-slate-300 px-2 py-1.5 text-right font-semibold tabular-nums text-[#172B55]">{su.score ?? "—"}</td>
                <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">{su.percent ?? "—"}</td>
                <td className="border border-slate-300 px-2 py-1.5 text-center font-bold text-[#172B55]">{su.grade ?? "—"}</td>
                <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">{d.subject_avg[su.name] ?? "—"}</td>
              </tr>
            ))}
            <tr className="bg-[#F1F4F9] font-bold text-[#172B55]">
              <td className="border border-slate-300 px-2 py-1.5" colSpan={2}>TOTAL</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">{t.max}</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">{t.obtained}</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">{t.percent}%</td>
              <td className="border border-slate-300 px-2 py-1.5 text-center">{t.grade}</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">{t.class_avg}</td>
            </tr>
          </tbody>
        </table>
        <div className="mt-3 border border-slate-300 p-3 text-[12px]">
          <div className="flex justify-between"><span className="text-slate-600">Total in words</span><span className="font-semibold text-[#172B55]">{numberInWords(t.obtained)} ({t.percent}%)</span></div>
          <div className="mt-1 flex justify-between"><span className="text-slate-600">Result</span><span className="font-bold text-[#172B55]">{t.result}</span></div>
          <div className="mt-1 flex justify-between"><span className="text-slate-600">Position in section</span><span className="font-semibold text-[#172B55]">{t.section_rank} of {t.class_size}</span></div>
          {att && <div className="mt-1 flex justify-between"><span className="text-slate-600">Attendance</span><span className="text-[#172B55]">{att.present}/{att.total} sessions ({att.rate}%)</span></div>}
        </div>
        <div className="mt-3 rounded border border-slate-300 p-3 text-[11.5px] leading-relaxed text-slate-700"><b>Class teacher's remark:</b> {d.remark}</div>
        <div className="mt-3"><RcScaleLegend scale={d.template.scale} /></div>
        <RcSignatures left="Class Teacher" right="Head of Institution" />
        <div className="mt-6 text-center text-[9.5px] text-slate-400">Computer-generated statement · {d.school.name} ({d.school.code}) · generated {new Date(d.generated_at).toLocaleString("en-IN")}</div>
      </DocPage>
    );
  }
  if (code === "SCHOOL-CLASSIC") {
    const co = d.subjects.filter((su: any) => ["Art & Craft", "Music", "Physical Education"].includes(su.name));
    return (
      <DocPage>
        <div className="text-center">
          <div className="text-[19px] font-bold tracking-tight text-[#172B55]">{d.school.name}</div>
          <div className="text-[11px] text-slate-500">{d.template.board}</div>
          <div className="mx-auto mt-2 w-fit rounded-lg bg-[#3048B8] px-6 py-1 text-[12.5px] font-bold tracking-[0.14em] text-white">REPORT CARD</div>
          <div className="mt-1.5 text-[12px] text-slate-600">{d.exam.name} · {d.exam.term} · {d.exam.exam_date}</div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-x-8 gap-y-1 text-[12px]">
          {[["Student", s.name], ["Admission No.", s.admission_no], ["Class / Section", `${s.grade} · ${s.section}`], ["Roll No.", String(s.roll_no)], ["Guardian", s.guardian || "—"], ["Date of birth", s.dob || "—"]].map(([k, v]) => (
            <div key={k} className="flex justify-between border-b border-slate-200 py-1"><span className="text-slate-500">{k}</span><span className="font-medium text-[#172B55]">{v}</span></div>
          ))}
        </div>
        <table className="mt-4 w-full border-collapse text-[12px]">
          <thead><tr className="bg-[#F1F4F9] text-[10.5px] uppercase tracking-wide text-slate-600">
            <th className="border border-slate-200 px-2 py-1.5 text-left">Subject</th><th className="border border-slate-200 px-2 py-1.5 text-left">Teacher</th>
            <th className="border border-slate-200 px-2 py-1.5 text-right">Max</th><th className="border border-slate-200 px-2 py-1.5 text-right">Marks</th>
            <th className="border border-slate-200 px-2 py-1.5 text-right">%</th><th className="border border-slate-200 px-2 py-1.5 text-center">Grade</th>
            <th className="border border-slate-200 px-2 py-1.5 text-right">Class Avg</th>
          </tr></thead>
          <tbody>
            {d.subjects.map((su: any) => (
              <tr key={su.id}>
                <td className="border border-slate-200 px-2 py-1.5 text-[#172B55]">{su.name}</td>
                <td className="border border-slate-200 px-2 py-1.5 text-slate-500">{su.teacher || "—"}</td>
                <td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{su.max_marks}</td>
                <td className="border border-slate-200 px-2 py-1.5 text-right font-semibold tabular-nums text-[#172B55]">{su.score ?? "—"}</td>
                <td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{su.percent ?? "—"}</td>
                <td className="border border-slate-200 px-2 py-1.5 text-center font-bold text-[#3048B8]">{su.grade ?? "—"}</td>
                <td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{d.subject_avg[su.name] ?? "—"}</td>
              </tr>
            ))}
            <tr className="bg-[#F1F4F9] font-bold text-[#172B55]">
              <td className="border border-slate-200 px-2 py-1.5" colSpan={2}>TOTAL</td>
              <td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{t.max}</td>
              <td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{t.obtained}</td>
              <td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{t.percent}%</td>
              <td className="border border-slate-200 px-2 py-1.5 text-center">{t.grade}</td>
              <td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{t.class_avg}</td>
            </tr>
          </tbody>
        </table>
        {co.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {co.map((su: any) => (
              <span key={su.id} className="rounded-lg border border-slate-200 bg-[#F8FAFE] px-3 py-1.5 text-[11.5px]">
                <b className="text-[#172B55]">{su.name}</b> · {su.score !== null ? `${su.score}/${su.max_marks} · ${su.grade}` : "not assessed"}
              </span>
            ))}
          </div>
        )}
        <div className="mt-3 grid grid-cols-4 gap-2 text-center">
          {[["Total", `${t.obtained}/${t.max}`], ["Percentage", `${t.percent}%`], ["Section rank", `${t.section_rank} / ${t.class_size}`], ["Attendance", att ? `${att.rate}%` : "—"]].map(([k, v]) => (
            <div key={k} className="rounded-lg border border-slate-200 bg-white px-2 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{k}</div>
              <div className="text-[15px] font-bold text-[#172B55]">{v}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 rounded-lg bg-[#F8FAFE] p-3 text-[11.5px] leading-relaxed text-slate-700"><b>Class teacher's remark:</b> {d.remark}</div>
        <div className="mt-3"><RcScaleLegend scale={d.template.scale} /></div>
        <RcSignatures left="Class Teacher" right="Principal" />
        <div className="mt-1.5 text-center text-[10px] text-slate-400">Parent / Guardian signature: ______________________</div>
        <div className="mt-4 text-center text-[9.5px] text-slate-400">Computer-generated report card · {d.school.name} ({d.school.code}) · generated {new Date(d.generated_at).toLocaleString("en-IN")}</div>
      </DocPage>
    );
  }
  // CBSE Standard 2026 — scholastic area + co-scholastic strip
  const co = d.subjects.filter((su: any) => ["Art & Craft", "Music", "Physical Education"].includes(su.name));
  const scholastic = d.subjects.filter((su: any) => !["Art & Craft", "Music", "Physical Education"].includes(su.name));
  return (
    <DocPage>
      <div className="flex items-start gap-4">
        <img src="/learnx-logo.png" alt="" className="mt-1 h-9 w-auto" />
        <div className="flex-1 text-center">
          <div className="text-[18px] font-bold leading-tight tracking-tight text-[#172B55]">{d.school.name}</div>
          <div className="text-[10.5px] text-slate-500">Affiliated to {d.school.board || d.template.board}{d.school.affiliation_no ? ` · Affiliation No. ${d.school.affiliation_no}` : " · Affiliation format adopted by the school"}</div>
          <div className="mx-auto mt-2 w-fit rounded-full bg-[#3048B8] px-6 py-1 text-[12px] font-bold tracking-[0.14em] text-white">SCHOLASTIC AREA — TERM REPORT</div>
          <div className="mt-1 text-[11.5px] text-slate-600">{d.exam.name} ({d.exam.term}) · {d.exam.exam_date}</div>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-x-6 gap-y-1 text-[12px]">
        {[["Student's name", s.name], ["Admission No.", s.admission_no], ["Roll No.", String(s.roll_no)],
          ["Class / Section", `${s.grade} · ${s.section}`], ["Guardian", s.guardian || "—"], ["Date of birth", s.dob || "—"]].map(([k, v]) => (
          <div key={k} className="flex justify-between border-b border-slate-200 py-1"><span className="text-slate-500">{k}</span><span className="font-medium text-[#172B55]">{v}</span></div>
        ))}
      </div>
      <table className="mt-4 w-full border-collapse text-[12px]">
        <thead><tr className="bg-[#F1F4F9] text-[10.5px] uppercase tracking-wide text-slate-600">
          <th className="border border-slate-200 px-2 py-1.5 text-left">Subject</th>
          <th className="border border-slate-200 px-2 py-1.5 text-right">Max</th><th className="border border-slate-200 px-2 py-1.5 text-right">Marks</th>
          <th className="border border-slate-200 px-2 py-1.5 text-right">%</th><th className="border border-slate-200 px-2 py-1.5 text-center">Grade</th>
          <th className="border border-slate-200 px-2 py-1.5 text-right">Class Avg</th>
        </tr></thead>
        <tbody>
          {scholastic.map((su: any) => (
            <tr key={su.id}>
              <td className="border border-slate-200 px-2 py-1.5 text-[#172B55]">{su.name}{su.teacher ? <span className="ml-2 text-[10px] text-slate-400">({su.teacher})</span> : null}</td>
              <td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{su.max_marks}</td>
              <td className="border border-slate-200 px-2 py-1.5 text-right font-semibold tabular-nums text-[#172B55]">{su.score ?? "—"}</td>
              <td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{su.percent ?? "—"}</td>
              <td className="border border-slate-200 px-2 py-1.5 text-center font-bold text-[#3048B8]">{su.grade ?? "—"}</td>
              <td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{d.subject_avg[su.name] ?? "—"}</td>
            </tr>
          ))}
          <tr className="bg-[#F1F4F9] font-bold text-[#172B55]">
            <td className="border border-slate-200 px-2 py-1.5">TOTAL</td>
            <td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{t.max}</td>
            <td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{t.obtained}</td>
            <td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{t.percent}%</td>
            <td className="border border-slate-200 px-2 py-1.5 text-center">{t.grade}</td>
            <td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">{t.class_avg}</td>
          </tr>
        </tbody>
      </table>
      <div className="mt-3 text-[11px] font-bold uppercase tracking-wide text-slate-500">Co-scholastic area</div>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {co.length ? co.map((su: any) => (
          <span key={su.id} className="rounded-lg border border-slate-200 bg-[#F8FAFE] px-3 py-1.5 text-[11.5px]">
            <b className="text-[#172B55]">{su.name}</b> · {su.score !== null ? `${su.score}/${su.max_marks} · ${su.grade}` : "not assessed"}
          </span>
        )) : <span className="text-[11.5px] text-slate-400">No co-scholastic subjects for this grade.</span>}
      </div>
      <div className="mt-3 grid grid-cols-5 gap-2 text-center">
        {[["Total", `${t.obtained}/${t.max}`], ["Percentage", `${t.percent}%`], ["Grade", t.grade || "—"], ["Result", t.result || "—"], ["Section rank", `${t.section_rank}/${t.class_size}`]].map(([k, v]) => (
          <div key={k} className="rounded-lg border border-slate-200 bg-white px-2 py-2">
            <div className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">{k}</div>
            <div className="text-[13px] font-bold leading-tight text-[#172B55]">{v}</div>
          </div>
        ))}
      </div>
      {att && <div className="mt-2 text-center text-[11px] text-slate-500">Attendance: {att.present}/{att.total} sessions ({att.rate}%)</div>}
      <div className="mt-3 rounded-lg bg-[#F8FAFE] p-3 text-[11.5px] leading-relaxed text-slate-700"><b>Class teacher's remark:</b> {d.remark}</div>
      <div className="mt-3"><RcScaleLegend scale={d.template.scale} /></div>
      <RcSignatures left="Class Teacher" right="Principal" />
      <div className="mt-4 text-center text-[9.5px] text-slate-400">Computer-generated report card · {d.school.name} ({d.school.code}) · generated {new Date(d.generated_at).toLocaleString("en-IN")}</div>
    </DocPage>
  );
}

export function UnitTestsView() {
  return (
    <div className="space-y-4">
      <Hero title="Unit Tests" subtitle="Short-cycle assessments per unit" icon={FlaskConical} />
      <Banner tone="info">Unit tests share the marks engine with examinations — configure them as lighter assessments (max 25) inside an exam's term.</Banner>
      <Panel title="Upcoming unit tests">
        <DataTable rows={[
          { id: 1, test: "Mathematics — Unit 3 (Fractions)", grade: "Grade 4 · B", date: "2026-10-19", max: 25, status: "Scheduled" },
          { id: 2, test: "Science — Unit 2 (Water Cycle)", grade: "Grade 5 · A", date: "2026-10-21", max: 25, status: "Scheduled" },
          { id: 3, test: "English — Grammar Checkpoint", grade: "Grade 6 · C", date: "2026-10-23", max: 25, status: "Scheduled" },
        ]} columns={[
          { key: "test", label: "Unit test", render: r => <span className="font-medium">{r.test}</span> },
          { key: "grade", label: "Class" }, { key: "date", label: "Date" }, { key: "max", label: "Max" },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
        ]} />
      </Panel>
    </div>
  );
}

/* ===== Results ===== */
// Results & Score Cards (S09) — KPIs (Result Sessions / Published / Pass Rate /
// At-risk), tabs Sessions · Rank List · Score Card, New Session with the
// draft → computed → published state machine, and the per-student score-card
// generator. Canonical Academics route; the Reports hub links here.
export function ResultsView() {
  const [tab, setTab] = React.useState("sessions");
  const [rankSession, setRankSession] = React.useState<number | null>(null);
  const sess = useApi<any>("/api/academics/result-sessions");
  const k = sess.data?.kpis || {};
  return (
    <div className="space-y-4">
      <Hero title="Results & Score Cards" subtitle="Result sessions with a governed draft → computed → publish workflow, deterministic ranks and per-student score cards" icon={Award} />
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Result Sessions" value={k.sessions ?? "—"} icon={BookOpen} />
        <KpiCard label="Published" value={k.published ?? "—"} icon={FileCheck2} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Pass Rate" value={k.pass_rate !== null && k.pass_rate !== undefined ? k.pass_rate + "%" : "—"} context="avg of published sessions" icon={Award} tone="bg-violet-50 text-lx-ai" />
        <KpiCard label="At-risk Students" value={k.at_risk ?? "—"} context="< 40% aggregate" icon={Sparkles} tone="bg-amber-50 text-lx-attention" />
      </div>
      <TabBar value={tab} onChange={setTab} tabs={[
        { key: "sessions", label: "Sessions", count: k.sessions }, { key: "rank", label: "Rank List" }, { key: "card", label: "Score Card" },
      ]} />
      {sess.loading && !sess.data ? <LoadingSkeleton rows={4} /> : sess.error ? <ErrorState message={sess.error} onRetry={sess.reload} /> : (
        <>
          {tab === "sessions" && <SessionsTab q={sess} onOpenRank={(id) => { setRankSession(id); setTab("rank"); }} />}
          {tab === "rank" && <RankListTab sessionId={rankSession} sessions={sess.data?.sessions || []} onPick={setRankSession} />}
          {tab === "card" && <ScoreCardTab />}
        </>
      )}
    </div>
  );
}

function SessionsTab({ q, onOpenRank }: { q: ReturnType<typeof useApi<any>>; onOpenRank: (id: number) => void }) {
  const [newOpen, setNewOpen] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [confirmPub, setConfirmPub] = React.useState<any>(null);
  const [busyId, setBusyId] = React.useState<number | null>(null);
  const act = async (id: number, action: string) => {
    setErr(""); setBusyId(id);
    try { await api(`/api/academics/result-sessions/${id}/${action}`, { method: "POST" }); q.reload(); }
    catch (e: any) { setErr(e.message); }
    setBusyId(null);
  };
  const rows: any[] = q.data?.sessions || [];
  return (
    <div className="space-y-3">
      {err && <Banner tone="danger">{err}</Banner>}
      <Panel title="Result sessions" subtitle="Draft → Computed → Published. Computation is deterministic (policy POL-2026.1); published sessions are locked."
        actions={<Button size="sm" icon={Plus} onClick={() => setNewOpen(true)}>New Session</Button>}>
        <DataTable rows={rows} rowKey={r => r.id} columns={[
          { key: "session", label: "Session", render: r => <span className="font-semibold text-lx-navy">{r.session}</span> },
          { key: "grade", label: "Grade", render: r => r.grade || "All grades" },
          { key: "exam", label: "Exam", render: r => r.exam || "—" },
          { key: "weightage", label: "Weightage", render: r => r.weightage + "%" },
          { key: "computed", label: "Computed", render: r => r.computed_at ? (
            <span className="text-[12px]">{r.computed_at?.slice(0, 10)} · {r.students} students · pass {r.pass_rate}% · avg {r.avg_score}</span>
          ) : <span className="text-slate-400">Not yet</span> },
          { key: "status", label: "Status", render: r => <StatusChip status={r.status === "published" ? "Published" : r.status === "computed" ? "In Review" : "Draft"} /> },
          { key: "act", label: "Actions", className: "text-right", render: r => (
            <div className="flex justify-end gap-1">
              {r.status === "draft" && <Button size="sm" variant="soft" disabled={busyId === r.id} onClick={() => act(r.id, "compute")}>{busyId === r.id ? "Computing…" : "Compute"}</Button>}
              {r.status === "computed" && <Button size="sm" variant="primary" disabled={busyId === r.id} onClick={() => setConfirmPub(r)}>Publish</Button>}
              <Button size="sm" variant="ghost" onClick={() => onOpenRank(r.id)}>Ranks</Button>
            </div>) },
        ]} empty={<EmptyState title="No result sessions yet" description="Create a session, compute it from entered marks, then publish when verified." icon={Award} />} />
      </Panel>

      <NewSessionModal open={newOpen} onClose={() => setNewOpen(false)} q={q} />

      <Modal open={!!confirmPub} onClose={() => setConfirmPub(null)} title={`Publish “${confirmPub?.session || ""}”`} eyebrow="Publishing is protected"
        footer={<>
          <Button variant="outline" size="sm" onClick={() => setConfirmPub(null)}>Cancel</Button>
          <Button size="sm" disabled={busyId === confirmPub?.id} onClick={() => { act(confirmPub.id, "publish"); setConfirmPub(null); }}>Publish session</Button>
        </>}>
        <p className="text-[13px] leading-relaxed text-lx-ink">
          {confirmPub?.students} students · pass rate {confirmPub?.pass_rate}% · policy {confirmPub?.policy_version}.
          Publishing locks the session — later corrections require an HOD-approved unpublish and are versioned in the audit trail.
          Rank lists and score cards will read from this published snapshot.
        </p>
      </Modal>
    </div>
  );
}

function NewSessionModal({ open, onClose, q }: { open: boolean; onClose: () => void; q: ReturnType<typeof useApi<any>> }) {
  const [session, setSession] = React.useState("Term 1 2026-27");
  const [examId, setExamId] = React.useState("");
  const [gradeId, setGradeId] = React.useState("");
  const [weightage, setWeightage] = React.useState("100");
  const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const exams: any[] = (q.data?.exams || []);
  const grades: any[] = (q.data?.grades || []);
  return (
    <Modal open={open} onClose={onClose} title="New result session" eyebrow="Results & Score Cards"
      footer={<>
        <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
        <Button size="sm" disabled={busy || !examId} onClick={async () => {
          setErr(""); setBusy(true);
          try {
            await api("/api/academics/result-sessions", { method: "POST", body: JSON.stringify({ session, exam_id: Number(examId), grade_id: gradeId ? Number(gradeId) : undefined, weightage: Number(weightage) }) });
            q.reload(); onClose();
          } catch (e: any) { setErr(e.message); }
          setBusy(false);
        }}>{busy ? "Creating…" : "Create session"}</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="space-y-3">
        <Field label="Session name" required><input className={inputCls} value={session} onChange={e => setSession(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Exam" required hint="Marks for the selected exam feed the session">
            <select className={inputCls} value={examId} onChange={e => setExamId(e.target.value)}>
              <option value="">Select exam…</option>
              {exams.map((x: any) => <option key={x.id} value={x.id}>{x.name}{x.grade_id ? " · " + (grades.find(g => g.id === x.grade_id)?.name || "") : " · school-wide"}</option>)}
            </select>
          </Field>
          <Field label="Grade" hint="Blank for school-wide exams">
            <select className={inputCls} value={gradeId} onChange={e => setGradeId(e.target.value)}>
              <option value="">All grades (school-wide)</option>
              {grades.map((g: any) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Weightage" hint="Contribution of this exam toward the final result">
          <input type="number" min={1} max={100} className={inputCls} value={weightage} onChange={e => setWeightage(e.target.value)} />
        </Field>
        <Banner tone="info">New sessions start as <b>Draft</b>. Compute runs the deterministic aggregation (pass ≥ 33% aggregate, at-risk &lt; 40%); publishing is a separate protected action.</Banner>
      </div>
    </Modal>
  );
}

function RankListTab({ sessionId, sessions, onPick }: { sessionId: number | null; sessions: any[]; onPick: (id: number) => void }) {
  const effective = sessionId ?? (sessions.find((s: any) => s.status === "published") || sessions[0])?.id ?? null;
  const q = useApi<any>(effective ? `/api/academics/result-sessions/${effective}/rank-list` : null, [effective]);
  const ranks: any[] = q.data?.ranks || [];
  const policy = q.data?.policy;
  return (
    <div className="space-y-3">
      <Panel title="Rank list" subtitle="Deterministic: higher total first, alphabetical tie-break, one-decimal rounding"
        actions={<Select value={String(effective ?? "")} onChange={v => onPick(Number(v))}
          options={sessions.map((s: any) => ({ value: String(s.id), label: `${s.session} · ${s.grade || "All grades"} · ${s.status}` }))} />}>
        {q.loading ? <LoadingSkeleton rows={6} /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : (
          <DataTable rows={ranks} rowKey={r => r.student_id} columns={[
            { key: "rank", label: "Rank", render: r => (
              <span className={"inline-flex h-7 w-7 items-center justify-center rounded-lg text-[12.5px] font-bold " + (r.rank === 1 ? "bg-amber-100 text-amber-700" : r.rank <= 3 ? "bg-violet-50 text-lx-ai" : "bg-lx-soft text-lx-navy")}>{r.rank}</span>) },
            { key: "name", label: "Student", render: r => <span className="font-semibold text-lx-navy">{r.name}</span> },
            { key: "admission_no", label: "Admission no", render: r => <span className="font-mono text-[11.5px]">{r.admission_no}</span> },
            { key: "grade", label: "Class", render: r => `${r.grade} · ${r.section || "—"}` },
            { key: "total", label: "Total", render: r => <span className="font-semibold">{r.total} <span className="text-[11px] font-normal text-slate-400">/ {r.max_total}</span></span> },
            { key: "percentage", label: "Percentage", render: r => <span className={"font-semibold " + (r.percentage < 40 ? "text-lx-attention" : r.percentage >= 75 ? "text-lx-positive" : "text-lx-navy")}>{r.percentage}%</span> },
            { key: "subjects", label: "Subjects" },
          ]} empty={<EmptyState title="No ranks yet" description="Create and compute a result session first." icon={Award} />} />
        )}
      </Panel>
      {policy && (
        <Banner tone="info" title="Calculation policy">
          Pass {policy.pass} · tie-break: {policy.tie_break} · rounding: {policy.rounding} · policy version {policy.version} stored with every published result.
        </Banner>
      )}
    </div>
  );
}

function ScoreCardTab() {
  const tplQ = useApi<any>("/api/academics/report-templates");
  const [q, setQ] = React.useState("");
  const [results, setResults] = React.useState<any[]>([]);
  const [examId, setExamId] = React.useState("1");
  const [template, setTemplate] = React.useState("CBSE-STD");
  const [busy, setBusy] = React.useState("");
  const [preview, setPreview] = React.useState<{ title: string; meta: string[]; pages: React.ReactNode[] } | null>(null);
  const tplList: any[] = tplQ.data?.templates || [];
  const activeTpl = tplList.find(t => t.code === template);

  React.useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(() => api<any>(`/api/students?search=${encodeURIComponent(q)}&limit=8`).then(r => setResults(r.students)).catch(() => setResults([])), 220);
    return () => clearTimeout(t);
  }, [q]);

  const scoreCard = async (st: any) => {
    setBusy(st.name);
    try {
      const d = await api<any>(`/api/academics/report-card?student_id=${st.id}&exam_id=${examId}&template=${template}`);
      setPreview({
        title: `Score card — ${d.student.name} · ${d.exam.name}`,
        meta: [activeTpl?.name || template, `${d.student.grade} · ${d.student.section}`, st.admission_no],
        pages: [<ReportCardPage key={st.id} d={d} />],
      });
    } catch (e: any) { window.alert(e.message); }
    setBusy("");
  };

  return (
    <div className="space-y-3">
      <Panel title="Score card generator" subtitle="Any student · any exam · any board template — one A4 page, print/save gives exactly that document"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={examId} onChange={setExamId} options={[{ value: "1", label: "Term 1 Examination" }, { value: "2", label: "Final Examination" }]} />
            <Select value={template} onChange={setTemplate} options={tplList.map(t => ({ value: t.code, label: t.name }))} />
            <SearchInput value={q} onChange={setQ} placeholder="Search student…" className="w-64" />
          </div>
        }>
        {results.length === 0 ? (
          <EmptyState title="Search a student to generate their score card" description="Type at least two letters of a name, admission number or roll — pick the student, board template and exam above; the A4 preview opens with print/save." icon={Award} />
        ) : (
          <div className="grid gap-1.5">
            {results.map(r => (
              <button key={r.id} onClick={() => scoreCard(r)} disabled={!!busy}
                className="flex items-center justify-between rounded-xl border border-lx-border px-3.5 py-2.5 text-left transition-all duration-200 hover:-translate-y-px hover:border-[#B9C8EA] hover:bg-[#F7F9FE] hover:shadow-[0_4px_12px_rgba(23,43,85,0.10)]">
                <span><span className="text-[13px] font-semibold text-lx-navy">{r.name}</span><span className="ml-2 text-[11.5px] text-slate-400">{r.admission_no} · {r.grade} {r.section}</span></span>
                <span className="text-[12px] font-semibold text-lx-primary">{busy === r.name ? "Generating…" : "Score card →"}</span>
              </button>
            ))}
          </div>
        )}
      </Panel>
      <DocPreview open={!!preview} onClose={() => setPreview(null)} title={preview?.title || ""} meta={preview?.meta} pages={preview?.pages || []}
        footerNote="Print / Save as PDF prints ONLY this document — no menus, no app chrome." />
    </div>
  );
}

/* ===== Lighter destinations ===== */
export function LearningPathView() {
  const gradesQ = useApi<any>("/api/academics/grades");
  return (
    <div className="space-y-4">
      <Hero title="Learning Path Viewer" subtitle="Visual curriculum progression viewer" icon={Route} />
      <Panel title="Progression map — CBSE 2026-27">
        <div className="lx-scroll overflow-x-auto pb-2">
          <div className="flex gap-3">
            {(gradesQ.data?.grades || []).map((g: any, i: number) => (
              <div key={g.id} className="flex items-center gap-3">
                <div className="w-32 rounded-xl border border-lx-border bg-white p-3 text-center">
                  <div className="text-[13px] font-bold text-lx-navy">{g.name}</div>
                  <div className="text-[11px] text-slate-400">{g.subjects} subjects</div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-lx-primary" style={{ width: `${Math.min(100, (i + 1) * 9)}%` }} /></div>
                </div>
                {i < 11 && <ArrowRight className="h-4 w-4 shrink-0 text-slate-300" />}
              </div>
            ))}
          </div>
        </div>
      </Panel>
    </div>
  );
}

/* ===== Smart Timetable v2 (attached design): gradient hero + 6 tabs — Bell Schedule,
   Rooms & Labs, Class Timetable, All Sections, Teacher Workload, Teacher Directory.
   Every v1 feature (clash-free generation, per-period editing with live validation,
   linked lesson plans, teacher my-day, A4 print, share) keeps working — now inside
   the Class Timetable tab. Bell templates are multi-row; the DEFAULT template powers
   the live school clock. ===== */
const TT_TABS = [
  { id: "bell", label: "Bell Schedule", icon: Clock },
  { id: "rooms", label: "Rooms & Labs", icon: DoorOpen },
  { id: "class", label: "Class Timetable", icon: CalendarDays },
  { id: "sections", label: "All Sections", icon: Layers },
  { id: "workload", label: "Teacher Workload", icon: BarChart3 },
  { id: "directory", label: "Teacher Directory", icon: Users },
];
const CAL_COLORS = [
  { tile: "bg-violet-100 text-violet-600", dot: "bg-violet-500" },
  { tile: "bg-orange-100 text-orange-600", dot: "bg-orange-500" },
  { tile: "bg-emerald-100 text-emerald-600", dot: "bg-emerald-500" },
  { tile: "bg-pink-100 text-pink-600", dot: "bg-pink-500" },
  { tile: "bg-blue-100 text-blue-600", dot: "bg-blue-500" },
];

export function TimetableView({ prefillSection }: { prefillSection?: number }) {
  const user = useApp(s => s.user);
  const [tab, setTab] = React.useState<string>("bell");
  const [sec, setSec] = React.useState<number | null>(prefillSection ?? null);
  const [toast, setToast] = React.useState<string | null>(null);
  const [genAll, setGenAll] = React.useState(false);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [genAllTick, setGenAllTick] = React.useState(0);
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(null), 5200); };
  const canManage = ["School Admin", "Principal", "HOD"].includes(user?.role || "");
  const canAdmin = ["School Admin", "Principal"].includes(user?.role || "");
  React.useEffect(() => { if (prefillSection) setTab("class"); }, [prefillSection]);

  const generateAll = async () => {
    setGenAll(true);
    try {
      const r = await api<{ message: string }>("/api/academics/timetable/generate-all", { method: "POST" });
      flash(r.message); setGenAllTick(t => t + 1);
    } catch (e: any) { flash(`Generate-all failed: ${e.message}`); } finally { setGenAll(false); }
  };

  return (
    <div className="space-y-4">
      {/* Hero — warm cream → lavender gradient, orange clock tile, illustration, stacked actions (attached design) */}
      <div className="relative overflow-hidden rounded-2xl border border-[#EFE3D8] bg-gradient-to-r from-[#FFF3E0] via-[#F8EFFE] to-[#E4EBFA] px-5 py-5 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="flex min-w-0 items-start gap-4">
            <div className="mt-0.5 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#F97316] shadow-[0_8px_18px_rgba(249,115,22,0.28)]">
              <Clock className="h-6 w-6 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="text-[22px] font-bold leading-tight text-[#C2410C]">Smart Timetable</h1>
              <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-slate-600">
                AI-powered academic calendar — clash-free scheduling for every grade &amp; section.
                <br className="hidden sm:block" />
                Bell schedule sets the day. Rooms are where class happens. Class Timetable fills each period. Publish sends it to teachers and students.
              </p>
            </div>
          </div>
          {/* inline illustration (attached design) — in-flow between text and actions */}
          <svg viewBox="0 0 216 116" className="hidden h-24 shrink-0 opacity-90 xl:block" aria-hidden>
            <circle cx="34" cy="44" r="24" fill="#F97316" />
            <circle cx="34" cy="44" r="17" fill="none" stroke="#fff" strokeWidth="2.5" />
            <path d="M34 33v11l8 6" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" fill="none" />
            <rect x="74" y="14" width="62" height="84" rx="9" fill="#fff" stroke="#E7E2F2" strokeWidth="1.5" />
            <path d="M74 23a9 9 0 0 1 9-9h44a9 9 0 0 1 9 9v11H74z" fill="#3B82F6" />
            <rect x="82" y="41" width="12" height="10" rx="2.5" fill="#F97316" /><rect x="99" y="41" width="12" height="10" rx="2.5" fill="#8B5CF6" /><rect x="116" y="41" width="12" height="10" rx="2.5" fill="#10B981" />
            <rect x="82" y="57" width="12" height="10" rx="2.5" fill="#F59E0B" /><rect x="99" y="57" width="12" height="10" rx="2.5" fill="#3B82F6" /><rect x="116" y="57" width="12" height="10" rx="2.5" fill="#EC4899" />
            <rect x="82" y="73" width="12" height="10" rx="2.5" fill="#8B5CF6" /><rect x="99" y="73" width="12" height="10" rx="2.5" fill="#10B981" /><rect x="116" y="73" width="12" height="10" rx="2.5" fill="#F97316" />
            <rect x="150" y="26" width="42" height="9" rx="4.5" fill="#93C5FD" /><rect x="158" y="43" width="34" height="9" rx="4.5" fill="#60A5FA" /><rect x="150" y="60" width="42" height="9" rx="4.5" fill="#93C5FD" /><rect x="158" y="77" width="26" height="9" rx="4.5" fill="#A5B4FC" />
            <path d="M55 84l2.2 4.6 5 .7-3.6 3.5.9 4.9-4.5-2.3-4.5 2.3.9-4.9-3.6-3.5 5-.7z" fill="#FBBF24" />
            <path d="M176 8l1.6 3.3 3.6.5-2.6 2.5.6 3.5-3.2-1.7-3.2 1.7.6-3.5-2.6-2.5 3.6-.5z" fill="#60A5FA" />
            <circle cx="68" cy="10" r="3" fill="#C4B5FD" /><circle cx="146" cy="102" r="2.5" fill="#FDBA74" />
          </svg>
          <div className="flex flex-col items-stretch gap-2.5">
            <button onClick={() => setBulkOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E5E0DA] bg-white px-4 py-2 text-[12.5px] font-semibold text-slate-700 shadow-sm transition-all hover:border-slate-300 hover:shadow">
              <Upload className="h-4 w-4" /> Bulk Upload Teachers
            </button>
            {canAdmin && (
              <button onClick={generateAll} disabled={genAll}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F97316] to-[#7C3AED] px-4 py-2 text-[12.5px] font-semibold text-white shadow-[0_8px_18px_rgba(124,58,237,0.25)] transition-all hover:brightness-105 disabled:opacity-60">
                {genAll ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} {genAll ? "Generating…" : "Generate All Sections"}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Pill tab bar (attached design): active = solid indigo pill */}
      <div className="lx-scroll flex flex-wrap items-center gap-2 overflow-x-auto pb-1">
        {TT_TABS.map(t => {
          const Icon = t.icon, active = tab === t.id;
          return (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={cn("inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-[12.5px] font-semibold transition-all",
                active ? "bg-[#6D28D9] text-white shadow-md shadow-indigo-200" : "border border-transparent bg-transparent text-slate-600 hover:border-lx-border hover:bg-white")}>
              <Icon className="h-4 w-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {toast && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[12.5px] font-medium text-emerald-800">{toast}</div>}

      {tab === "bell" && <BellTab flash={flash} canManage={canAdmin} />}
      {tab === "rooms" && <RoomsTab flash={flash} canManage={canAdmin} />}
      {tab === "class" && <ClassTab sec={sec} setSec={setSec} flash={flash} canManage={canManage} goBell={() => setTab("bell")} />}
      {tab === "sections" && <SectionsTab flash={flash} canManage={canManage} canAdmin={canAdmin} genAllBusy={genAll} onGenerateAll={generateAll} tick={genAllTick} openSection={id => { setSec(id); setTab("class"); }} />}
      {tab === "workload" && <WorkloadTab />}
      {tab === "directory" && <DirectoryTab flash={flash} canManage={canAdmin} onBulk={() => setBulkOpen(true)} />}

      <BulkUploadModal open={bulkOpen} onClose={() => setBulkOpen(false)} onDone={flash} />
    </div>
  );
}

/* ---------- Tab 1 · Bell Schedule (attached design table) ---------- */
function BellTab({ flash, canManage }: { flash: (m: string) => void; canManage: boolean }) {
  const Q = useApi<any>("/api/academics/timetable/bells");
  const [edit, setEdit] = React.useState<any | null>(null);       // create/edit template
  const [view, setView] = React.useState<any | null>(null);       // view clock
  const bells: any[] = Q.data?.bells || [];
  const reload = () => Q.reload();
  const del = async (b: any) => {
    if (!confirm(`Delete “${b.name}”? Sections keeping this rhythm will fall back to the default template.`)) return;
    try { await api(`/api/academics/timetable/bells/${b.id}`, { method: "DELETE" }); flash(`Deleted “${b.name}”.`); reload(); }
    catch (e: any) { flash(e.message); }
  };
  const makeDefault = async (b: any) => {
    try { const r = await api<{ message: string }>(`/api/academics/timetable/bells/${b.id}/default`, { method: "POST" }); flash(r.message); reload(); }
    catch (e: any) { flash(e.message); }
  };
  return (
    <div className="rounded-2xl border border-lx-border bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lx-border/70 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600"><CalendarDays className="h-5 w-5" /></div>
          <div>
            <div className="text-[15px] font-bold text-lx-navy">Bell Schedules</div>
            <div className="text-[12px] text-slate-500">Define school start, period length, breaks, lunch &amp; Saturday — then build class timetables</div>
          </div>
        </div>
        {canManage && (
          <button onClick={() => setEdit({ name: "", session: "All sessions" })}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#F97316] to-[#7C3AED] px-4 py-2 text-[12.5px] font-semibold text-white shadow-[0_8px_18px_rgba(124,58,237,0.22)] transition-all hover:brightness-105">
            <Plus className="h-4 w-4" /> Create Bell Schedule
          </button>
        )}
      </div>
      <div className="lx-scroll overflow-x-auto">
        <table className="w-full min-w-[880px] border-collapse text-left">
          <thead>
            <tr className="border-b border-lx-border/70 bg-[#F9FAFB]">
              {["Template", "Session", "Teaching periods", "Day ends", "Saturday", "Default", "Actions"].map(h =>
                <th key={h} className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {Q.loading ? <tr><td colSpan={7} className="px-5 py-8"><InlineLoader label="Loading bell schedules" /></td></tr>
              : bells.map((b, i) => {
                const c = CAL_COLORS[i % CAL_COLORS.length];
                return (
                  <tr key={b.id} className="border-b border-lx-border/50 last:border-0 hover:bg-[#FCFCFE]">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <span className={cn("flex h-8 w-8 items-center justify-center rounded-lg", c.tile)}><CalendarDays className="h-4 w-4" /></span>
                        <span className="text-[13px] font-bold text-lx-navy">{b.name}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-[12.5px] text-slate-600">{b.session}</td>
                    <td className="px-5 py-3"><span className="inline-block rounded-full bg-[#EEF2FF] px-2.5 py-1 text-[11.5px] font-bold text-[#3048B8]">{b.periods_per_day}</span></td>
                    <td className="px-5 py-3 text-[12.5px] font-medium text-slate-600">{b.day_ends}</td>
                    <td className="px-5 py-3 text-[12.5px] font-semibold text-[#2563EB]">{b.saturday}</td>
                    <td className="px-5 py-3">{b.is_default
                      ? <span className="inline-block rounded-full bg-[#FFEDD5] px-2.5 py-1 text-[11px] font-bold text-[#C2410C]">Default</span>
                      : <span className="text-slate-300">—</span>}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-1.5">
                        {canManage && <button onClick={() => setEdit(b)} title="Edit template"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 transition-all hover:border-slate-300 hover:shadow-sm"><Pencil className="h-3.5 w-3.5" /> Edit</button>}
                        <button onClick={() => setView(b)} title="View the day clock"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 transition-all hover:border-slate-300 hover:shadow-sm"><Eye className="h-3.5 w-3.5" /> View</button>
                        {canManage && !b.is_default && (
                          <button onClick={() => del(b)} title="Delete template"
                            className="inline-flex items-center rounded-lg bg-[#FEE2E2] px-2.5 py-1.5 text-[11.5px] font-semibold text-red-600 transition-all hover:bg-[#FECACA]"><Trash2 className="h-3.5 w-3.5" /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
      <BellModal bell={edit && edit.id ? edit : (edit ? {} : null)} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); flash("Bell schedule saved."); }} />
      <BellViewModal bell={view} onClose={() => setView(null)} canManage={canManage} onMakeDefault={b => { makeDefault(b); setView(null); }} />
    </div>
  );
}

/* create / edit a bell template — the v1 "school period settings" editor, now per-template */
function BellModal({ bell, onClose, onSaved }: { bell: any | null; onClose: () => void; onSaved: () => void }) {
  const isEdit = !!bell?.id;
  const [s, setS] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (bell === null) return;
    const base = bell.settings || { school_days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], periods_per_day: 8, first_period_start: "08:00", period_minutes: 45, short_break_after: 3, short_break_minutes: 15, lunch_after: 5, lunch_minutes: 30, half_days: {} };
    setS({ name: bell.name || "", session: bell.session || "All sessions", ...base, half_days: base.half_days || {} });
    setErr(null);
  }, [bell]);
  if (!s || bell === null) return null;
  const ALL_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const toggleDay = (d: string) => setS({ ...s, school_days: s.school_days.includes(d) ? s.school_days.filter((x: string) => x !== d) : [...ALL_DAYS.filter(x => s.school_days.includes(x) || x === d)] });
  const clock = (() => {
    const out: any[] = []; let mins = Number((s.first_period_start || "08:00").split(":")[0]) * 60 + Number((s.first_period_start || "08:00").split(":")[1]);
    for (let p = 1; p <= (s.periods_per_day || 0); p++) {
      const start = mins, end = mins + (s.period_minutes || 45); mins = end;
      let break_after: any = null;
      if (p === s.short_break_after) { break_after = { kind: "Short break", minutes: s.short_break_minutes }; mins += s.short_break_minutes; }
      else if (p === s.lunch_after) { break_after = { kind: "Lunch", minutes: s.lunch_minutes }; mins += s.lunch_minutes; }
      out.push({ period: p, start: `${String(Math.floor(start / 60)).padStart(2, "0")}:${String(start % 60).padStart(2, "0")}`, end: `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`, break_after });
    }
    return out;
  })();
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const body = { name: s.name, session: s.session, settings: { school_days: s.school_days, periods_per_day: s.periods_per_day, first_period_start: s.first_period_start, period_minutes: s.period_minutes, short_break_after: s.short_break_after, short_break_minutes: s.short_break_minutes, lunch_after: s.lunch_after, lunch_minutes: s.lunch_minutes, half_days: s.half_days } };
      await api(isEdit ? `/api/academics/timetable/bells/${bell.id}` : "/api/academics/timetable/bells", { method: isEdit ? "PUT" : "POST", body: JSON.stringify(body) });
      onSaved();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={isEdit ? "Edit bell schedule" : "Create bell schedule"} eyebrow="Smart Timetable" wide
      footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button icon={busy ? RefreshCw : Save} disabled={busy || !s.name?.trim()} onClick={save}>{isEdit ? "Save template" : "Create template"}</Button></div>}>
      {err && <div className="mb-3"><Banner tone="danger" title="Cannot save">{err}</Banner></div>}
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Template name" required><input value={s.name} onChange={e => setS({ ...s, name: e.target.value })} placeholder="e.g. Standard School Day" className={inputCls} /></Field>
          <Field label="Session"><select value={s.session} onChange={e => setS({ ...s, session: e.target.value })} className={inputCls}>
            {["All sessions", "2026-27", "2027-28", "2028-29"].map(x => <option key={x}>{x}</option>)}
          </select></Field>
        </div>
        <div>
          <div className="mb-1.5 text-[12.5px] font-medium text-lx-navy">School days</div>
          <div className="flex flex-wrap gap-2">
            {ALL_DAYS.map(d => (
              <button key={d} onClick={() => toggleDay(d)}
                className={cn("rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors",
                  s.school_days.includes(d) ? "border-lx-primary bg-lx-selected text-lx-primary" : "border-lx-border bg-white text-lx-ink hover:border-[#B9C8EA]")}>
                {d}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Teaching periods / day"><input type="number" min={1} max={12} value={s.periods_per_day} onChange={e => setS({ ...s, periods_per_day: Number(e.target.value) })} className={inputCls} /></Field>
          <Field label="First period starts"><input type="time" value={s.first_period_start} onChange={e => setS({ ...s, first_period_start: e.target.value })} className={inputCls} /></Field>
          <Field label="Minutes per period"><input type="number" min={30} max={60} value={s.period_minutes} onChange={e => setS({ ...s, period_minutes: Number(e.target.value) })} className={inputCls} /></Field>
          <Field label="Short break after P"><input type="number" min={1} max={11} value={s.short_break_after} onChange={e => setS({ ...s, short_break_after: Number(e.target.value) })} className={inputCls} /></Field>
          <Field label="Short break (min)"><input type="number" min={5} max={45} value={s.short_break_minutes} onChange={e => setS({ ...s, short_break_minutes: Number(e.target.value) })} className={inputCls} /></Field>
          <Field label="Lunch after P"><input type="number" min={1} max={11} value={s.lunch_after} onChange={e => setS({ ...s, lunch_after: Number(e.target.value) })} className={inputCls} /></Field>
          <Field label="Lunch (min)"><input type="number" min={15} max={90} value={s.lunch_minutes} onChange={e => setS({ ...s, lunch_minutes: Number(e.target.value) })} className={inputCls} /></Field>
          <Field label="Saturday mode" hint="Applies when Saturday is a school day">
            <select value={s.half_days?.Saturday ?? "full"} onChange={e => { const v = e.target.value; const h = { ...(s.half_days || {}) }; if (v === "full") delete h.Saturday; else h.Saturday = Number(v); setS({ ...s, half_days: h }); }} className={inputCls}>
              <option value="full">Full day</option><option value="4">Half (4 periods)</option><option value="3">Half (3 periods)</option>
            </select>
          </Field>
        </div>
        <div className="rounded-xl border border-lx-border bg-lx-soft/50 p-3">
          <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">Resulting bell schedule</div>
          <div className="lx-scroll flex gap-1.5 overflow-x-auto">
            {clock.map(c => (
              <span key={c.period} className="whitespace-nowrap rounded-lg border border-lx-border bg-white px-2 py-1 text-[11px] text-lx-ink">
                <b>P{c.period}</b> {c.start}–{c.end}{c.break_after ? <span className="text-amber-600"> +{c.break_after.minutes}m {c.break_after.kind.toLowerCase()}</span> : ""}
              </span>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

function BellViewModal({ bell, onClose, onMakeDefault, canManage }: { bell: any | null; onClose: () => void; onMakeDefault: (b: any) => void; canManage: boolean }) {
  if (!bell) return null;
  return (
    <Modal open onClose={onClose} title={bell.name} eyebrow={`Bell schedule · ${bell.session}`}
      footer={!canManage || bell.is_default ? undefined : <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Close</Button><Button icon={CalendarClock} onClick={() => onMakeDefault(bell)}>Set as school default</Button></div>}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2 text-[12px]">
          <span className="rounded-full bg-[#EEF2FF] px-3 py-1 font-semibold text-[#3048B8]">{bell.periods_per_day} teaching periods</span>
          <span className="rounded-full bg-[#F0FDF4] px-3 py-1 font-semibold text-emerald-700">Day ends {bell.day_ends}</span>
          <span className="rounded-full bg-[#EFF6FF] px-3 py-1 font-semibold text-[#2563EB]">Saturday: {bell.saturday}</span>
          {bell.is_default && <span className="rounded-full bg-[#FFEDD5] px-3 py-1 font-semibold text-[#C2410C]">Default</span>}
        </div>
        <div className="overflow-hidden rounded-xl border border-lx-border">
          <table className="w-full border-collapse text-left">
            <thead><tr className="bg-[#F9FAFB]"><th className="px-3 py-2 text-[11px] font-semibold uppercase text-slate-500">Period</th><th className="px-3 py-2 text-[11px] font-semibold uppercase text-slate-500">Time</th><th className="px-3 py-2 text-[11px] font-semibold uppercase text-slate-500">Then</th></tr></thead>
            <tbody>
              {(bell.clock || []).map((c: any) => (
                <tr key={c.period} className="border-t border-lx-border/60">
                  <td className="px-3 py-1.5 text-[12.5px] font-bold text-lx-navy">P{c.period}</td>
                  <td className="px-3 py-1.5 text-[12.5px] text-slate-600">{c.start} – {c.end}</td>
                  <td className="px-3 py-1.5 text-[12px] text-amber-700">{c.break_after ? `${c.break_after.kind} · ${c.break_after.minutes} min` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11.5px] text-slate-400">School days: {(bell.settings?.school_days || []).join(", ") || "—"}. Class timetables generated under this template follow this exact clock.</p>
      </div>
    </Modal>
  );
}

/* ---------- Tab 2 · Rooms & Labs ---------- */
const ROOM_KINDS = ["Classroom", "Laboratory", "Computer Lab", "Library", "Activity Room", "AV Room", "Sports Facility"];
function RoomsTab({ flash, canManage }: { flash: (m: string) => void; canManage: boolean }) {
  const Q = useApi<any>("/api/academics/timetable/rooms");
  const [edit, setEdit] = React.useState<any | null>(null);
  const rooms: any[] = Q.data?.rooms || [];
  const kindTone: Record<string, string> = {
    Classroom: "bg-slate-100 text-slate-600", Laboratory: "bg-cyan-50 text-cyan-700", "Computer Lab": "bg-blue-50 text-blue-700",
    Library: "bg-amber-50 text-amber-700", "Activity Room": "bg-pink-50 text-pink-700", "AV Room": "bg-violet-50 text-violet-700", "Sports Facility": "bg-emerald-50 text-emerald-700",
  };
  const del = async (room: any) => {
    if (!confirm(`Delete “${room.name}”?`)) return;
    try { await api(`/api/academics/timetable/rooms/${room.id}`, { method: "DELETE" }); flash(`Deleted ${room.name}.`); Q.reload(); }
    catch (e: any) { flash(e.message); }
  };
  return (
    <div className="rounded-2xl border border-lx-border bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lx-border/70 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><DoorOpen className="h-5 w-5" /></div>
          <div>
            <div className="text-[15px] font-bold text-lx-navy">Rooms &amp; Labs</div>
            <div className="text-[12px] text-slate-500">Where class happens — labs, library, activity rooms &amp; sports facilities</div>
          </div>
        </div>
        {canManage && <Button size="sm" icon={Plus} onClick={() => setEdit({ kind: "Classroom", capacity: 30, status: "Available" })}>Add room</Button>}
      </div>
      <div className="lx-scroll overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left">
          <thead>
            <tr className="border-b border-lx-border/70 bg-[#F9FAFB]">
              {["Room", "Type", "Capacity", "Status", "Notes", "Actions"].map(h => <th key={h} className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {Q.loading ? <tr><td colSpan={6} className="px-5 py-8"><InlineLoader label="Loading rooms" /></td></tr>
              : rooms.map(r => (
                <tr key={r.id} className="border-b border-lx-border/50 last:border-0 hover:bg-[#FCFCFE]">
                  <td className="px-5 py-3 text-[13px] font-bold text-lx-navy">{r.name}</td>
                  <td className="px-5 py-3"><span className={cn("inline-block rounded-full px-2.5 py-1 text-[11px] font-semibold", kindTone[r.kind] || "bg-slate-100 text-slate-600")}>{r.kind}</span></td>
                  <td className="px-5 py-3 text-[12.5px] text-slate-600">{r.capacity} seats</td>
                  <td className="px-5 py-3">
                    <span className={cn("inline-flex items-center gap-1.5 text-[12px] font-semibold", r.status === "Available" ? "text-emerald-600" : r.status === "Maintenance" ? "text-amber-600" : "text-slate-400")}>
                      <span className={cn("h-2 w-2 rounded-full", r.status === "Available" ? "bg-emerald-500" : r.status === "Maintenance" ? "bg-amber-500" : "bg-slate-300")} />{r.status}
                    </span>
                  </td>
                  <td className="max-w-[240px] px-5 py-3 text-[12px] text-slate-500">{r.notes || "—"}</td>
                  <td className="px-5 py-3">
                    {canManage && (
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => setEdit(r)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 transition-all hover:border-slate-300 hover:shadow-sm"><Pencil className="h-3.5 w-3.5" /> Edit</button>
                        <button onClick={() => del(r)} className="inline-flex items-center gap-1 rounded-lg bg-[#FEE2E2] px-2.5 py-1.5 text-[11.5px] font-semibold text-red-600 transition-all hover:bg-[#FECACA]"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <RoomModal room={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); Q.reload(); flash("Room saved."); }} />
    </div>
  );
}

function RoomModal({ room, onClose, onSaved }: { room: any | null; onClose: () => void; onSaved: () => void }) {
  const isEdit = !!room?.id;
  const [s, setS] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => { if (room) { setS({ name: room.name || "", kind: room.kind || "Classroom", capacity: room.capacity ?? 30, status: room.status || "Available", notes: room.notes || "" }); setErr(null); } }, [room]);
  if (!s || !room) return null;
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      await api(isEdit ? `/api/academics/timetable/rooms/${room.id}` : "/api/academics/timetable/rooms", { method: isEdit ? "PUT" : "POST", body: JSON.stringify(s) });
      onSaved();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={isEdit ? "Edit room" : "Add room"} eyebrow="Rooms & Labs"
      footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button icon={busy ? RefreshCw : Save} disabled={busy || !s.name?.trim()} onClick={save}>Save room</Button></div>}>
      {err && <div className="mb-3"><Banner tone="danger" title="Cannot save">{err}</Banner></div>}
      <div className="space-y-3">
        <Field label="Room name" required><input value={s.name} onChange={e => setS({ ...s, name: e.target.value })} placeholder="e.g. Physics Lab" className={inputCls} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Type"><select value={s.kind} onChange={e => setS({ ...s, kind: e.target.value })} className={inputCls}>{ROOM_KINDS.map(k => <option key={k}>{k}</option>)}</select></Field>
          <Field label="Capacity"><input type="number" min={1} max={200} value={s.capacity} onChange={e => setS({ ...s, capacity: Number(e.target.value) })} className={inputCls} /></Field>
        </div>
        <Field label="Status"><select value={s.status} onChange={e => setS({ ...s, status: e.target.value })} className={inputCls}>{["Available", "Maintenance", "Unavailable"].map(x => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Notes" hint="Optional — e.g. practicals, grades served"><input value={s.notes} onChange={e => setS({ ...s, notes: e.target.value })} className={inputCls} /></Field>
      </div>
    </Modal>
  );
}

/* ---------- Tab 4 · All Sections ---------- */
function SectionsTab({ flash, canManage, canAdmin, genAllBusy, onGenerateAll, tick, openSection }: {
  flash: (m: string) => void; canManage: boolean; canAdmin: boolean; genAllBusy: boolean; onGenerateAll: () => void; tick: number; openSection: (id: number) => void;
}) {
  const Q = useApi<any>("/api/academics/timetable/sections-overview", [tick]);
  const [busyId, setBusyId] = React.useState<number | null>(null);
  const sections: any[] = Q.data?.sections || [];
  const expected = Q.data?.expected || 0;
  const done = sections.filter(s => s.slots > 0).length;
  const genOne = async (s: any) => {
    setBusyId(s.id);
    try { const r = await api<{ message: string }>("/api/academics/timetable/generate", { method: "POST", body: JSON.stringify({ section_id: s.id }) }); flash(`${s.grade} ${s.name}: ${r.message}`); Q.reload(); }
    catch (e: any) { flash(`${s.grade} ${s.name}: ${e.message}`); } finally { setBusyId(null); }
  };
  return (
    <div className="rounded-2xl border border-lx-border bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lx-border/70 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><Layers className="h-5 w-5" /></div>
          <div>
            <div className="text-[15px] font-bold text-lx-navy">All Sections</div>
            <div className="text-[12px] text-slate-500">{done} of {sections.length} sections generated · target {expected} periods/week per section (default bell)</div>
          </div>
        </div>
        {canAdmin && (
          <button onClick={onGenerateAll} disabled={genAllBusy}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#F97316] to-[#7C3AED] px-4 py-2 text-[12.5px] font-semibold text-white shadow-[0_8px_18px_rgba(124,58,237,0.22)] transition-all hover:brightness-105 disabled:opacity-60">
            {genAllBusy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} Generate All Sections
          </button>
        )}
      </div>
      <div className="lx-scroll overflow-x-auto">
        <table className="w-full min-w-[860px] border-collapse text-left">
          <thead>
            <tr className="border-b border-lx-border/70 bg-[#F9FAFB]">
              {["Grade · Section", "Class teacher", "Students", "Timetable coverage", "Status", "Actions"].map(h => <th key={h} className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {Q.loading ? <tr><td colSpan={6} className="px-5 py-8"><InlineLoader label="Loading sections" /></td></tr>
              : sections.map(s => (
                <tr key={s.id} className="border-b border-lx-border/50 last:border-0 hover:bg-[#FCFCFE]">
                  <td className="px-5 py-3">
                    <button onClick={() => openSection(s.id)} className="text-[13px] font-bold text-lx-primary hover:underline">{s.grade} · {s.name}</button>
                  </td>
                  <td className="px-5 py-3 text-[12.5px] text-slate-600">{s.class_teacher || "—"}</td>
                  <td className="px-5 py-3 text-[12.5px] text-slate-600">{s.students}</td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                        <div className={cn("h-full rounded-full", s.coverage >= 100 ? "bg-emerald-500" : s.coverage > 0 ? "bg-amber-400" : "bg-slate-200")} style={{ width: `${Math.min(100, s.coverage)}%` }} />
                      </div>
                      <span className="text-[11.5px] font-semibold text-slate-500">{s.slots}/{expected}</span>
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    {s.slots > 0
                      ? <span className="inline-block rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">Generated</span>
                      : <span className="inline-block rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-500">Not yet</span>}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => openSection(s.id)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 transition-all hover:border-slate-300 hover:shadow-sm"><CalendarDays className="h-3.5 w-3.5" /> Open</button>
                      {canManage && (
                        <button onClick={() => genOne(s)} disabled={busyId === s.id}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 transition-all hover:border-slate-300 hover:shadow-sm disabled:opacity-50">
                          {busyId === s.id ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />} Generate
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------- Tab 5 · Teacher Workload ---------- */
function WorkloadTab() {
  const Q = useApi<any>("/api/academics/timetable/workload");
  const rows: any[] = Q.data?.teachers || [];
  const max = Q.data?.max_periods || 1;
  const days: string[] = Q.data?.days || ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return (
    <div className="rounded-2xl border border-lx-border bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lx-border/70 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-600"><BarChart3 className="h-5 w-5" /></div>
          <div>
            <div className="text-[15px] font-bold text-lx-navy">Teacher Workload</div>
            <div className="text-[12px] text-slate-500">Live teaching periods per teacher across the school week — the busiest day is highlighted</div>
          </div>
        </div>
      </div>
      <div className="lx-scroll overflow-x-auto">
        <table className="w-full min-w-[920px] border-collapse text-left">
          <thead>
            <tr className="border-b border-lx-border/70 bg-[#F9FAFB]">
              <th className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Teacher</th>
              {days.map(d => <th key={d} className="px-3 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">{d}</th>)}
              <th className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Weekly load</th>
              <th className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Subjects</th>
              <th className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Sections</th>
            </tr>
          </thead>
          <tbody>
            {Q.loading ? <tr><td colSpan={10} className="px-5 py-8"><InlineLoader label="Loading workload" /></td></tr>
              : rows.length === 0 ? <tr><td colSpan={10} className="px-5 py-8 text-center text-[12.5px] text-slate-400">No teaching staff found.</td></tr>
              : rows.map(t => {
                const peak = Math.max(...t.days);
                return (
                  <tr key={t.id} className="border-b border-lx-border/50 last:border-0 hover:bg-[#FCFCFE]">
                    <td className="px-5 py-3">
                      <div className="text-[13px] font-bold text-lx-navy">{t.name}</div>
                      {t.role === "HOD" && <span className="mt-0.5 inline-block rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700">HOD</span>}
                    </td>
                    {t.days.map((c: number, i: number) => (
                      <td key={i} className="px-3 py-3 text-center">
                        <span className={cn("inline-flex h-7 w-7 items-center justify-center rounded-lg text-[11.5px] font-bold",
                          c === 0 ? "bg-slate-50 text-slate-300" : c === peak && peak >= 6 ? "bg-orange-100 text-orange-700" : "bg-[#EEF2FF] text-[#3048B8]")}>{c}</span>
                      </td>
                    ))}
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-[#F97316] to-[#7C3AED]" style={{ width: `${(t.periods / max) * 100}%` }} /></div>
                        <span className="text-[11.5px] font-bold text-slate-600">{t.periods}p</span>
                      </div>
                    </td>
                    <td className="max-w-[220px] px-5 py-3">
                      <div className="flex flex-wrap gap-1">
                        {(t.subjects || []).slice(0, 3).map((s: string) => <span key={s} className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-medium text-slate-600">{s}</span>)}
                        {(t.subjects || []).length > 3 && <span className="rounded-full bg-slate-50 px-2 py-0.5 text-[10.5px] font-semibold text-slate-400">+{t.subjects.length - 3}</span>}
                        {!t.subjects?.length && <span className="text-[11.5px] text-slate-300">—</span>}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-[12.5px] font-semibold text-slate-600">{t.sections}</td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
      <div className="border-t border-lx-border/60 px-5 py-2.5 text-[11px] text-slate-400">
        Loads update live from every section's timetable. A teacher can never be double-booked — clashes are blocked at generation and editing time.
      </div>
    </div>
  );
}

/* ---------- Tab 6 · Teacher Directory + bulk upload ---------- */
function DirectoryTab({ flash, canManage, onBulk }: { flash: (m: string) => void; canManage: boolean; onBulk: () => void }) {
  const Q = useApi<any>("/api/academics/timetable/teachers");
  const [q, setQ] = React.useState("");
  const teachers: any[] = Q.data?.teachers || [];
  const filtered = teachers.filter(t => !q || t.name?.toLowerCase().includes(q.toLowerCase()) || t.email?.toLowerCase().includes(q.toLowerCase()) || t.employee_id?.toLowerCase().includes(q.toLowerCase()) || (t.subjects || []).some((s: string) => s.toLowerCase().includes(q.toLowerCase())));
  return (
    <div className="rounded-2xl border border-lx-border bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lx-border/70 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-50 text-cyan-600"><Users className="h-5 w-5" /></div>
          <div>
            <div className="text-[15px] font-bold text-lx-navy">Teacher Directory</div>
            <div className="text-[12px] text-slate-500">{teachers.length} teaching staff · subjects, allocations and live weekly load</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <SearchInput value={q} onChange={setQ} placeholder="Search name, email, subject…" className="w-56" />
          {canManage && <Button size="sm" icon={Upload} onClick={onBulk}>Bulk Upload</Button>}
        </div>
      </div>
      <div className="lx-scroll overflow-x-auto">
        <table className="w-full min-w-[880px] border-collapse text-left">
          <thead>
            <tr className="border-b border-lx-border/70 bg-[#F9FAFB]">
              {["Teacher", "Employee ID", "Phone", "Subjects", "Weekly periods", "Status"].map(h => <th key={h} className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {Q.loading ? <tr><td colSpan={6} className="px-5 py-8"><InlineLoader label="Loading teachers" /></td></tr>
              : filtered.map(t => (
                <tr key={t.id} className="border-b border-lx-border/50 last:border-0 hover:bg-[#FCFCFE]">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#60A5FA] to-[#7C3AED] text-[11.5px] font-bold text-white">{t.name?.split(" ").map((w: string) => w[0]).slice(0, 2).join("")}</span>
                      <div>
                        <div className="text-[13px] font-bold text-lx-navy">{t.name}</div>
                        <div className="text-[11.5px] text-slate-500">{t.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3 text-[12.5px] font-medium text-slate-600">{t.employee_id || "—"}</td>
                  <td className="px-5 py-3 text-[12.5px] text-slate-600">{t.phone || "—"}</td>
                  <td className="max-w-[240px] px-5 py-3">
                    <div className="flex flex-wrap gap-1">
                      {(t.subjects || []).slice(0, 3).map((s: string) => <span key={s} className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10.5px] font-medium text-[#3048B8]">{s}</span>)}
                      {(t.subjects || []).length > 3 && <span className="rounded-full bg-slate-50 px-2 py-0.5 text-[10.5px] font-semibold text-slate-400">+{t.subjects.length - 3}</span>}
                      {!t.subjects?.length && <span className="text-[11.5px] text-slate-300">—</span>}
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <span className="inline-block rounded-full bg-[#EEF2FF] px-2.5 py-1 text-[11.5px] font-bold text-[#3048B8]">{t.weekly_periods}</span>
                  </td>
                  <td className="px-5 py-3">
                    <span className={cn("inline-flex items-center gap-1.5 text-[12px] font-semibold", t.status === "Active" ? "text-emerald-600" : "text-slate-400")}>
                      <span className={cn("h-2 w-2 rounded-full", t.status === "Active" ? "bg-emerald-500" : "bg-slate-300")} />{t.status}
                    </span>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function BulkUploadModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (m: string) => void }) {
  const [csv, setCsv] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<any | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => { if (open) { setCsv(""); setResult(null); setErr(null); } }, [open]);
  const upload = async () => {
    setBusy(true); setErr(null);
    try { const r = await api<any>("/api/academics/timetable/teachers/bulk", { method: "POST", body: JSON.stringify({ csv }) }); setResult(r); onDone(r.message); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Bulk Upload Teachers" eyebrow="Smart Timetable"
      footer={<div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>{result ? "Close" : "Cancel"}</Button>
        {!result && <Button icon={busy ? RefreshCw : Upload} disabled={busy || !csv.trim()} onClick={upload}>Upload teachers</Button>}
      </div>}>
      {err && <div className="mb-3"><Banner tone="danger" title="Upload failed">{err}</Banner></div>}
      {result ? (
        <div className="space-y-3">
          <Banner tone="success" title="Upload complete">{result.message}</Banner>
          {result.created?.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-lx-border">
              <table className="w-full text-left">
                <thead><tr className="bg-[#F9FAFB]"><th className="px-3 py-2 text-[11px] font-semibold uppercase text-slate-500">Created</th><th className="px-3 py-2 text-[11px] font-semibold uppercase text-slate-500">Employee ID</th></tr></thead>
                <tbody>{result.created.map((c: any) => <tr key={c.email} className="border-t border-lx-border/60"><td className="px-3 py-1.5 text-[12.5px] font-semibold text-lx-navy">{c.name}</td><td className="px-3 py-1.5 text-[12px] text-slate-600">{c.employee_id}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          {result.skipped?.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
              <div className="mb-1 text-[12px] font-bold text-amber-800">Skipped rows</div>
              {result.skipped.map((s: any, i: number) => <div key={i} className="text-[11.5px] text-amber-700">“{s.line}” — {s.reason}</div>)}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <Field label="CSV rows" hint="One teacher per line: Name, Email, Phone, Subjects (subjects separated by ; ). Default password: demo123.">
            <textarea value={csv} onChange={e => setCsv(e.target.value)} rows={8} placeholder={"Name, Email, Phone, Subjects\nAsha Rao, asha.rao@silveroak.edu.in, +91 98450 11122, Mathematics; Physics\nDavid Mwangi, david.mwangi@silveroak.edu.in, +91 98450 11123, English"}
              className={cn(inputCls, "h-auto py-2.5 font-mono text-[12px] leading-relaxed")} />
          </Field>
          <Banner tone="info">Teachers are created with role “Teacher” and status “Active”. Subject names are matched against the school's subject list — unknown subjects are ignored.</Banner>
        </div>
      )}
    </Modal>
  );
}

/* ---------- Tab 3 · Class Timetable (every v1 feature, unchanged behaviour) ---------- */
function ClassTab({ sec, setSec, flash, canManage, goBell }: {
  sec: number | null; setSec: (id: number | null) => void; flash: (m: string) => void; canManage: boolean; goBell: () => void;
}) {
  const [editSlot, setEditSlot] = React.useState<any | null>(null);
  const [doc, setDoc] = React.useState<{ title: string; meta: string[]; pages: React.ReactNode[] } | null>(null);
  const [shareOpen, setShareOpen] = React.useState(false);
  const [generating, setGenerating] = React.useState(false);
  const secsQ = useApi<any>("/api/academics/sections");
  const TQ = useApi<any>(sec ? `/api/academics/timetable/section/${sec}` : null, [sec]);
  const MyDay = useApi<any>("/api/academics/timetable/my-day");

  const generate = async () => {
    if (!sec) return;
    setGenerating(true);
    try {
      const r = await api<{ message: string }>("/api/academics/timetable/generate", { method: "POST", body: JSON.stringify({ section_id: sec }) });
      flash(r.message); TQ.reload();
    } catch (e: any) { flash(`Generation failed: ${e.message}`); } finally { setGenerating(false); }
  };

  const data = TQ.data;
  const days = data?.settings?.school_days || ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  const clock: any[] = data?.clock || [];
  const slots = data?.slots || [];
  const slotMap = new Map<string, any>(slots.map((s: any) => [`${s.day}|${s.period}`, s] as [string, any]));
  const maxPeriod = Math.max(data?.settings?.periods_per_day || 6, ...clock.map(c => c.period), ...slots.map((s: any) => s.period));
  const sectionLabel = data ? `${data.section.grade} ${data.section.name}` : "";

  const printDoc = () => {
    if (!data) return;
    const header = days.map(d => <th key={d} className="border border-slate-300 bg-[#253C9D] px-2 py-2 text-[11px] font-bold text-white">{d.slice(0, 3)}</th>);
    const rows: React.ReactNode[] = [];
    for (let p = 1; p <= maxPeriod; p++) {
      const tm = clock.find(c => c.period === p);
      const cells = days.map(d => {
        const s = slotMap.get(`${d}|${p}`);
        return (
          <td key={d} className="border border-slate-300 px-2 py-1.5 align-top">
            {s ? <><div className="text-[10.5px] font-bold text-[#172B55]">{s.subject}</div><div className="text-[9px] text-slate-500">{s.teacher}</div>{s.link && <div className="mt-0.5 text-[8.5px] font-semibold text-[#3048B8]">📘 {s.link.plan_title.slice(0, 22)}</div>}</> : <span className="text-slate-300">—</span>}
          </td>
        );
      });
      rows.push(
        <React.Fragment key={p}>
          <tr>
            <td className="border border-slate-300 bg-slate-50 px-2 py-1.5 text-[10px] font-bold text-slate-600">P{p}<div className="font-medium text-slate-400">{tm ? `${tm.start}–${tm.end}` : ""}</div></td>
            {cells}
          </tr>
          {tm?.break_after && (
            <tr key={`b${p}`}>
              <td colSpan={days.length + 1} className="border border-slate-300 bg-amber-50 px-2 py-1 text-center text-[9.5px] font-semibold tracking-wide text-amber-700">
                {tm.break_after.kind.toUpperCase()} · {tm.break_after.minutes} MIN
              </td>
            </tr>
          )}
        </React.Fragment>
      );
    }
    setDoc({
      title: `Weekly Timetable — ${sectionLabel}`,
      meta: [sectionLabel, `${days.length} days · ${data.settings.periods_per_day} periods`, "Clash-free"],
      pages: [
        <DocPage key="tt">
          <div className="mb-3 border-b-2 border-[#172B55] pb-2.5">
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">Silver Oak High School · Weekly Timetable</div>
            <h1 className="mt-0.5 text-[20px] font-bold text-[#172B55]">{sectionLabel}</h1>
            <div className="mt-0.5 text-[11px] text-slate-500">Class teacher: {data.section.class_teacher || "—"} · {days.length} school days · periods of {data.settings.period_minutes} min from {data.settings.first_period_start}</div>
          </div>
          <table className="w-full border-collapse">
            <thead><tr><th className="border border-slate-300 bg-[#253C9D] px-2 py-2 text-[10px] font-bold text-white">Period</th>{header}</tr></thead>
            <tbody>{rows}</tbody>
          </table>
          <div className="mt-4 flex justify-between text-[10px] text-slate-500">
            <span>Generated by LearnX Smart Timetable — teacher clashes checked across all sections</span>
            <span>Principal: ______________</span>
          </div>
        </DocPage>,
      ],
    });
  };

  return (
    <>
      {/* Teacher's today strip — linked lesson plans surface on their period */}
      {(MyDay.data?.periods?.length || 0) > 0 && (
        <Panel title={`My ${MyDay.data.day} — today's teaching periods`} subtitle="Lesson plans linked to a period appear right on it">
          <div className="lx-scroll flex gap-2 overflow-x-auto pb-1">
            {MyDay.data.periods.map((p: any) => (
              <div key={p.id} className={cn("min-w-[190px] rounded-xl border px-3.5 py-2.5", p.plan_id ? "border-violet-200 bg-violet-50/70" : "border-lx-border bg-white")}>
                <div className="flex items-center justify-between text-[11px] text-slate-400"><span>P{p.period} · {p.start_time}</span>{p.plan_id && <Sparkles className="h-3.5 w-3.5 text-lx-ai" />}</div>
                <div className="mt-0.5 text-[12.5px] font-semibold text-lx-navy">{p.subject} · {p.grade} {p.section}</div>
                {p.plan_id ? <button onClick={() => useApp.getState().navigate("academics", "lesson-plan", { id: p.plan_id, open: String(p.plan_id) }, "Lesson Plan Preview")} className="mt-1 text-[11.5px] font-semibold text-lx-primary hover:underline">Open “{p.plan_title.slice(0, 28)}…” →</button>
                  : <div className="mt-1 text-[11px] text-slate-400">No lesson plan linked</div>}
              </div>
            ))}
          </div>
        </Panel>
      )}

      {!sec ? (
        <EmptyState title="Select a section to build its timetable" description="Pick a section below, review the school's bell schedule, then generate a clash-free weekly timetable — every teacher conflict is checked against all other sections." icon={CalendarDays}
          action={<div className="w-72"><Select value="" onChange={v => setSec(Number(v))} placeholder="Choose section…"
            options={(secsQ.data?.sections || []).map((s: any) => ({ value: String(s.id), label: `${s.grade} · ${s.name}` }))} /></div>} />
      ) : TQ.loading || !data ? <LoadingSkeleton rows={5} /> : (
        <>
          <Panel title={`Weekly timetable — ${sectionLabel}`}
            subtitle={`${days.length} school days · ${data.settings.periods_per_day} periods/day · ${data.settings.period_minutes} min each from ${data.settings.first_period_start} · short break ${data.settings.short_break_minutes} min after P${data.settings.short_break_after} · lunch ${data.settings.lunch_minutes} min after P${data.settings.lunch_after}${Object.keys(data.settings.half_days || {}).length ? ` · half days: ${Object.entries(data.settings.half_days).map(([d, p]) => `${d} (${p} periods)`).join(", ")}` : ""}`}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <Select value={String(sec)} onChange={v => setSec(Number(v))} placeholder="Section"
                  options={(secsQ.data?.sections || []).map((s: any) => ({ value: String(s.id), label: `${s.grade} · ${s.name}` }))} />
                <button onClick={goBell} className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 transition-all hover:border-slate-300 hover:shadow-sm"><Clock className="h-3.5 w-3.5" /> Bell settings</button>
                {canManage && <Button size="sm" icon={generating ? RefreshCw : CalendarDays} disabled={generating} onClick={generate}>{generating ? "Generating…" : "Generate clash-free"}</Button>}
                <Button variant="outline" size="sm" onClick={printDoc}>Print / PDF</Button>
                <Button variant="outline" size="sm" onClick={() => setShareOpen(true)}>Share</Button>
              </div>
            }>
            <div className="lx-scroll overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-lx-border">
                    <th className="px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Period</th>
                    {days.map(d => <th key={d} className="px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{d}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: maxPeriod }, (_, i) => i + 1).map(p => {
                    const tm = clock.find(c => c.period === p);
                    return (
                      <React.Fragment key={p}>
                        <tr className="border-b border-lx-border/50">
                          <td className="px-2 py-2 align-top">
                            <div className="text-[12px] font-semibold text-lx-navy">P{p}</div>
                            <div className="text-[10px] text-slate-400">{tm ? `${tm.start}–${tm.end}` : ""}</div>
                          </td>
                          {days.map(d => {
                            const s = slotMap.get(`${d}|${p}`);
                            return (
                              <td key={d} className="px-1.5 py-1.5">
                                {s ? (
                                  <button onClick={() => canManage && setEditSlot(s)} disabled={!canManage}
                                    className={cn("group w-full rounded-lg border px-2 py-1.5 text-left transition-all",
                                      s.link ? "border-violet-200 bg-violet-50" : "border-transparent bg-cyan-50 hover:border-cyan-300",
                                      canManage && "hover:-translate-y-px hover:shadow-[0_4px_10px_rgba(6,182,212,0.18)]")}>
                                    <div className="text-[11.5px] font-semibold text-cyan-800">{s.subject}</div>
                                    <div className="text-[10px] text-cyan-600/80">{s.teacher}</div>
                                    {s.link && <div className="mt-0.5 flex items-center gap-1 text-[9.5px] font-semibold text-lx-ai"><Sparkles className="h-3 w-3" />{s.link.plan_title.slice(0, 24)}{s.link.plan_title.length > 24 ? "…" : ""}</div>}
                                  </button>
                                ) : <span className="block px-2 text-slate-300">—</span>}
                              </td>
                            );
                          })}
                        </tr>
                        {tm?.break_after && (
                          <tr key={`br${p}`} className="border-b border-lx-border/40">
                            <td colSpan={days.length + 1} className="px-2 py-1 text-center text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-600">
                              ☕ {tm.break_after.kind} · {tm.break_after.minutes} min
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
              <span>Click any period to edit its subject &amp; teacher (clash-validated).</span>
              <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-cyan-100 ring-1 ring-cyan-300" />teaching period</span>
              <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-violet-100 ring-1 ring-violet-300" />lesson plan linked</span>
              <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-slate-100 ring-1 ring-slate-300" />free</span>
            </div>
          </Panel>

          {/* Weekly subject load */}
          <Panel title="Weekly subject load" subtitle="Each subject's periods per week — matches the curriculum allocation">
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {(data.subjects || []).map((s: any) => {
                const count = slots.filter((x: any) => x.subject_id === s.id).length;
                return (
                  <div key={s.id} className="rounded-xl border border-lx-border bg-white px-3.5 py-2.5">
                    <div className="flex items-center justify-between"><span className="text-[12.5px] font-semibold text-lx-navy">{s.name}</span><span className={cn("text-[12px] font-bold", count === s.weekly_periods ? "text-emerald-600" : "text-amber-600")}>{count}/{s.weekly_periods}</span></div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-cyan-500" style={{ width: `${Math.min(100, (count / (s.weekly_periods || 1)) * 100)}%` }} /></div>
                  </div>
                );
              })}
            </div>
          </Panel>
        </>
      )}

      <SlotEditModal slot={editSlot} gradeId={data?.section?.grade_id} subjects={data?.subjects || []} onClose={() => setEditSlot(null)}
        onSaved={() => { setEditSlot(null); TQ.reload(); flash("Period updated."); }} />
      {data && <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} docTitle={`Weekly Timetable — ${sectionLabel}`} docSubtitle="Clash-free · school period settings applied" docKind="timetable" refId={sec || undefined}
        module="academics" view="timetable" params={{ section_id: sec }}
        context={{ grade: sectionLabel, summary: "Weekly clash-free timetable · school period settings applied" }} />}
      <DocPreview open={!!doc} onClose={() => setDoc(null)} title={doc?.title || ""} meta={doc?.meta} pages={doc?.pages || []} footerNote="Print / Save as PDF prints ONLY this timetable." />
    </>
  );
}


function SlotEditModal({ slot, gradeId, subjects, onClose, onSaved }: { slot: any; gradeId?: number; subjects: any[]; onClose: () => void; onSaved: () => void }) {
  const [subjectId, setSubjectId] = React.useState<number>(0);
  const [teacherId, setTeacherId] = React.useState<number>(0);
  const [teachers, setTeachers] = React.useState<any[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (slot) { setSubjectId(slot.subject_id); setTeacherId(slot.teacher_id); setErr(null); }
  }, [slot]);
  React.useEffect(() => {
    if (!slot || !subjectId) return;
    api<any>(`/api/academics/timetable/eligible-teachers?grade_id=${gradeId}&subject_id=${subjectId}&day=${encodeURIComponent(slot.day)}&period=${slot.period}&section_id=${slot.section_id}&current_teacher_id=${slot.teacher_id || 0}`).then(d => setTeachers(d.teachers || [])).catch(() => setTeachers([]));
  }, [slot, subjectId, gradeId]);
  if (!slot) return null;
  const save = async () => {
    setBusy(true); setErr(null);
    try { await api(`/api/academics/timetable/slot/${slot.id}`, { method: "PUT", body: JSON.stringify({ subject_id: subjectId, teacher_id: teacherId }) }); onSaved(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const clear = async () => {
    setBusy(true); setErr(null);
    try { await api(`/api/academics/timetable/slot/${slot.id}`, { method: "DELETE" }); onSaved(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={!!slot} onClose={onClose} title={`Edit ${slot.day} · Period ${slot.period}`} eyebrow={`${slot.start_time}–${slot.end_time}`}
      footer={<div className="flex w-full items-center justify-between"><Button variant="dangerOutline" size="sm" icon={Plus} onClick={clear} disabled={busy}>Clear period</Button>
        <div className="flex gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button icon={busy ? RefreshCw : Save} disabled={busy || !subjectId || !teacherId} onClick={save}>Save period</Button></div></div>}>
      {err && <div className="mb-3"><Banner tone="danger" title="Clash detected">{err}</Banner></div>}
      <div className="space-y-3">
        <Field label="Subject">
          <select value={subjectId} onChange={e => setSubjectId(Number(e.target.value))} className={inputCls}>
            {subjects.map(s => <option key={s.id} value={s.id}>{s.name} ({s.weekly_periods}/week)</option>)}
          </select>
        </Field>
        <Field label="Teacher" hint="Only teachers free at this slot across the whole school are valid — the server re-checks on save.">
          <select value={teacherId} onChange={e => setTeacherId(Number(e.target.value))} className={inputCls}>
            {teachers.map(t => <option key={t.id} value={t.id}>{t.name} ({t.role}{t.specialist === false ? " · general cover" : " · subject teacher"})</option>)}
          </select>
        </Field>
      </div>
    </Modal>
  );
}

export function AcademicHubView() {
  const { data, loading } = useApi<any>("/api/academics/overview");
  const n = useApp(s => s.navigate);
  return (
    <div className="space-y-4">
      <Hero title="Academic Hub" subtitle="Cross-module academic overview" icon={LayoutDashboard} />
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Grades" value={data?.kpis?.grades ?? "—"} icon={BookOpen} />
        <KpiCard label="Sections" value={data?.kpis?.sections ?? "—"} icon={Library} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Homework" value={data?.kpis?.homework ?? "—"} icon={ClipboardList} tone="bg-amber-50 text-lx-attention" context={`${data?.kpis?.homeworkSubmissions ?? 0} submissions`} />
        <KpiCard label="Exams" value={data?.exams?.length ?? "—"} icon={FileCheck2} tone="bg-cyan-50 text-cyan-700" />
      </div>
      <CardGrid>
        <ModuleCard title="Marks entry" description="Enter and publish exam scores" icon={FileCheck2} onClick={() => n("academics", "exams")} />
        <ModuleCard title="Homework" description="Assignments and submissions" icon={ClipboardList} onClick={() => n("academics", "homework")} />
        <ModuleCard title="Results" description="Consolidated performance" icon={Award} onClick={() => n("academics", "results")} />
        <ModuleCard title="AI Academic Studio" description="Generate lesson decks and papers" icon={Sparkles} badge="AI" onClick={() => n("ai", "studio")} tint="bg-violet-50 text-lx-ai" />
      </CardGrid>
    </div>
  );
}
