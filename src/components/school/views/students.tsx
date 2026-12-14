"use client";
// Students module — Student_Directory_Student360_Architecture.pdf.
// Students hub · Student Directory (metrics, duplicate analytics, combined filters,
// Table/Grid) · Student 360 (gradient hero, 8 action pills, summary metrics,
// enrollment details, lower panels) — dialogs live in students/student-dialogs.
import * as React from "react";
import {
  GraduationCap, Users, UserCheck, Bus, LayoutGrid, List, Table2, IdCard, KeyRound, Pencil,
  ArrowUpCircle, Link2, FileWarning, Camera, Phone, MessageCircle, AlertTriangle, UserPlus,
  Upload, CalendarCheck, HeartHandshake, IndianRupee, ClipboardList, ArrowUpRight, Search,
  LayoutDashboard, FileDown, X, Printer, ImagePlus, Contact, ClipboardCheck, Shuffle, Home,
} from "lucide-react";
import { PrintDocs, printActiveDocs, DocLetterhead } from "../doc-preview";
import { useApp } from "@/lib/school/store";
import { HubCards,
  Hero, ModuleCard, CardGrid, KpiCard, Panel, DataTable, Pager, StatusChip, Button, Select,
  SearchInput, EmptyState, InlineLoader, ErrorState, useApi, LoadingSkeleton, Banner, FeaturePill, TabBar,
} from "../shared";
import { INR, api } from "@/lib/school/api";
import { Student360Panels } from "../students/student-360-panels";
import {
  PulsePanel, DayInLife, PlacementPanel, ChangeSectionDialog, ChangeHouseDialog, FeesPanel, ReportCardsPanel,
  TimetableGrid, TuitionsPanel, WalletPanel, HealthPanel, ServicesPanel, ActivitiesStrip,
} from "../students/student-360-plus";
import { StudentCompleteReports } from "../students/student-reports";
// Extracurricular Activities (Task 65): applied/paid activities + the separate
// ECA timetable, placed directly below the actual academic timetable.
import { StudentEcaSection } from "../eca";
// BNR Students & Reports UI (DSH/PRF): admission & IDs + certificates sections for
// Student 360, plus the shared CSV helper for the directory page export.
import { StudentAdmissionSection, StudentCertificatesSection, downloadCsv } from "../bnr-students";
import { StudentServicesSection } from "../bnr-services";
import { QuickAdmitModal } from "../bnr-quick-admit";
import {
  PortalAccessDialog, EditStudentDialog, PromoteDialog, SiblingDialog, TcDialog, PtmDialog,
  CommendationDialog, BehaviourDialog, IncidentDialog, DocumentDialog, TransportDialog,
  DuplicateReviewDialog, ImportDialog,
} from "../students/student-dialogs";
import { cn } from "@/lib/utils";

/* ================= Students hub (§4) ================= */
const HUB_CARDS: { title: string; description: string; icon: any; view?: string; nav?: [string, string]; cta?: string; crumb?: string; badge?: string }[] = [
  { title: "Student Directory", description: "Search, filter and manage students", icon: GraduationCap, view: "directory", cta: "Add student", crumb: "Student Directory" },
  { title: "Parent Accounts", description: "Family profiles, children, fees, portal logins and password resets", icon: Contact, view: "parents", cta: "Open accounts", crumb: "Parent Accounts" },
  { title: "Parent Engagement", description: "Engagement scores and family directory", icon: HeartHandshake, nav: ["communication", "ptm"] },
  { title: "Attendance Management", description: "Daily attendance marking, boards & registers", icon: ClipboardCheck, nav: ["academics", "class-attendance"] },
  { title: "Student Dashboard", description: "Enrollment, new admissions and dropouts by grade and section", icon: LayoutDashboard, view: "dashboard", crumb: "Student Dashboard" },
  { title: "Student Lifecycle", description: "Exit / leaving workflow with clearance and transcripts", icon: ClipboardList, view: "lifecycle" },
];
export function StudentsHub() {
  const n = useApp(s => s.navigate);
  const routeParams = useApp(s => s.route.params);
  // B10 (v3): Quick Admit — the Smart Action and the floating "+" open this modal
  const [qaOpen, setQaOpen] = React.useState(false);
  React.useEffect(() => { if (routeParams?.quick_admit) setQaOpen(true); }, [routeParams?.quick_admit]);
  return (
    <div className="space-y-5">
      <Hero title="Students" subtitle="Student directory & profiles" icon={GraduationCap} />
      <HubCards name="students">
        {HUB_CARDS.map(c => (
          <ModuleCard key={c.title} title={c.title} description={c.description} icon={c.icon} cta={c.cta} badge={c.badge}
            onClick={() => c.nav ? n(c.nav[0], c.nav[1]) : n("students", c.view!, undefined, c.crumb)} />
        ))}
        <ModuleCard title="Quick Admit" description="Walk-in short form with Duplicate Guard and the seat matrix" icon={UserPlus} badge="NEW" cta="Admit student" onClick={() => setQaOpen(true)} />
      </HubCards>
      <QuickAdmitModal open={qaOpen} onClose={() => setQaOpen(false)} />
    </div>
  );
}

/* ================= Student Directory (§5) ================= */

/** Removable chip for a route-preset filter (grade / section / status). */
function AppliedFilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#3048B8]/25 bg-[#EEF2FF] py-1 pl-2.5 pr-1.5 text-[11.5px] font-semibold text-lx-primary">
      {label}
      <button onClick={onClear} aria-label={`Clear filter: ${label}`} title="Clear this filter"
        className="rounded-full p-0.5 transition-colors hover:bg-[#3048B8]/10"><X className="h-3 w-3" /></button>
    </span>
  );
}

export function StudentDirectory({ initial }: { initial?: Record<string, any> }) {
  const navigate = useApp(s => s.navigate);
  // Route-param presets (e.g. drill-downs from the Student Dashboard):
  // grade_id + status are exact server filters; section_id is applied as a
  // client-side chip filter on the current page (the directory API does not
  // support section filtering).
  const [page, setPage] = React.useState(1);
  const [q, setQ] = React.useState("");
  const [board, setBoard] = React.useState("");
  const [grade, setGrade] = React.useState(initial?.grade_id != null ? String(initial.grade_id) : "");
  const [status, setStatus] = React.useState(typeof initial?.status === "string" && initial.status ? initial.status : "Active");
  const [sectionId, setSectionId] = React.useState(initial?.section_id != null ? String(initial.section_id) : "");
  const [mode, setMode] = React.useState<"table" | "grid">("table");
  const [dupOpen, setDupOpen] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  const facetsQ = useApi<any>("/api/students/facets");
  const dupQ = useApi<any>("/api/students/duplicates");
  const path = `/api/students/directory?page=${page}&page_size=15&q=${encodeURIComponent(q)}&board_id=${board}&grade_id=${grade}&status=${status}`;
  const { data, loading, error, reload } = useApi<any>(path, [page, q, board, grade, status]);
  const { data: dupData } = dupQ;
  const k = data?.metrics || {};
  const facets = facetsQ.data;
  const setFilter = (fn: () => void) => { fn(); setPage(1); };
  const openStudent = (r: any) => navigate("students", "profile", { id: r.id }, ["Student Directory", r.name]);

  // Section chip: facet label + client-side filter of the current page rows.
  const sectionFacet = React.useMemo(
    () => ((facets?.sections || []) as any[]).find(s => String(s.id) === sectionId) || null,
    [facets, sectionId]);
  const gradeFacet = React.useMemo(
    () => ((facets?.grades || []) as any[]).find(g => String(g.id) === grade) || null,
    [facets, grade]);
  const rows = React.useMemo(() => {
    const list = (data?.students || []) as any[];
    return sectionFacet ? list.filter(r => r.section === sectionFacet.name) : list;
  }, [data, sectionFacet]);

  // Honest scope: current filters + current page, visible columns only.
  const exportPageCsv = () => {
    const out: (string | number | null | undefined)[][] = [
      ["Student code", "Student name", "Grade", "Section", "Roll no", "Guardian", "Guardian phone", "Status"],
    ];
    for (const r of rows) out.push([r.student_code, r.name, r.grade, r.section, r.roll_no, r.guardian, r.guardian_phone, r.status]);
    downloadCsv(`student-directory-page-${page}.csv`, out);
  };

  /* PRF-02 — full-list export with a column chooser: the whole filtered list as
     Excel / CSV / PDF (print), never just the current page. Identifiers (Aadhaar…)
     are not part of the export at all. */
  const EXPORT_COLUMNS: { key: string; label: string }[] = [
    { key: "student_code", label: "Student code" }, { key: "name", label: "Student name" },
    { key: "grade", label: "Grade" }, { key: "section", label: "Section" }, { key: "roll_no", label: "Roll no" },
    { key: "guardian", label: "Guardian" }, { key: "guardian_phone", label: "Guardian phone" },
    { key: "status", label: "Status" }, { key: "admission_date", label: "Admission date" }, { key: "dob", label: "DOB" },
  ];
  const [expOpen, setExpOpen] = React.useState(false);
  const [expCols, setExpCols] = React.useState<string[]>(EXPORT_COLUMNS.slice(0, 8).map(c => c.key));
  const [printList, setPrintList] = React.useState<{ columns: string[]; rows: any[] } | null>(null);
  const [expBusy, setExpBusy] = React.useState(false);
  const exportQ = () => new URLSearchParams({
    q, board_id: board, grade_id: grade, status, ...(sectionId ? { section_id: sectionId } : {}),
    columns: expCols.join(","),
  }).toString();
  const doExportPdf = async () => {
    setExpBusy(true);
    try {
      const r = await api<any>(`/api/bnr/students/export?${exportQ()}&format=json`);
      setPrintList({ columns: r.columns, rows: r.rows || [] });
      setExpOpen(false);
      setTimeout(() => printActiveDocs(), 150);
    } finally { setExpBusy(false); }
  };
  const label = (c: string) => EXPORT_COLUMNS.find(x => x.key === c)?.label || c.replace(/_/g, " ");
  const chunk = <T,>(arr: T[], n: number): T[][] => {
    const out: T[][] = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out;
  };
  async function downloadFile(path: string, filename: string) {
    const { apiUrl } = await import("@/lib/school/api");
    const token = localStorage.getItem("learnx_token") || "";
    const resp = await fetch(apiUrl(path), { headers: { Authorization: `Bearer ${token}` } });
    if (!resp.ok) throw new Error(`Export failed (${resp.status})`);
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      {/* header + actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[21px] font-bold tracking-tight text-[#101729]">Student Directory</h1>
          <p className="mt-0.5 text-[13px] text-[#667388]">360° student profiles, ID cards, promotions, and lifecycle management</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" icon={UserPlus} onClick={() => navigate("admissions", "pipeline")}>Add Student</Button>
          <Button icon={Upload} onClick={() => setImportOpen(true)}>Bulk Import</Button>
        </div>
      </div>

      {/* metrics */}
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Total Students" value={(k.total ?? 0).toLocaleString("en-IN")} icon={Users} />
        <KpiCard label="Active Enrolled" value={(k.active ?? 0).toLocaleString("en-IN")} icon={UserCheck} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Alumni Students" value={(k.alumni ?? 0).toLocaleString("en-IN")} icon={GraduationCap} tone="bg-violet-50 text-lx-ai" />
        <KpiCard label="Transport Enrolled" value={(k.transport ?? 0).toLocaleString("en-IN")} icon={Bus} tone="bg-cyan-50 text-cyan-700" />
      </div>

      {/* duplicate analytics banner (Python) */}
      {dupData?.count > 0 && (
        <Banner tone="warn">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4" />
              <b>{dupData.count} potential duplicate{dupData.count === 1 ? "" : "s"} detected by Python analytics</b> (same guardian phone + first name) — review before any action; records are never merged automatically.</span>
            <Button size="sm" variant="outline" onClick={() => setDupOpen(true)}>Review duplicates</Button>
          </div>
        </Banner>
      )}

      {/* filter bar + list */}
      <Panel title="All students" subtitle="Server-side combined filters — search, board, grade and status work together"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={q} onChange={v => setFilter(() => setQ(v))} placeholder="Name, student code, admission no…" className="w-60" />
            <Select value={board} onChange={v => setFilter(() => setBoard(v))} placeholder="All Educational Boards"
              options={(facets?.boards || []).map((b: any) => ({ value: String(b.id), label: b.name }))} />
            <Select value={grade} onChange={v => setFilter(() => setGrade(v))} placeholder="All Grades"
              options={(facets?.grades || []).map((g: any) => ({ value: String(g.id), label: g.name }))} />
            <Select value={status} onChange={v => setFilter(() => setStatus(v))} placeholder="All statuses"
              options={[{ value: "Active", label: "Active" }, { value: "Transferred", label: "Transferred" }, { value: "Alumni", label: "Alumni" }, { value: "", label: "All statuses" }]} />
            <span className="text-[12px] font-medium text-lx-ink">{data ? (sectionFacet ? `${rows.length} on this page of ${data.total.toLocaleString("en-IN")}` : `${data.total.toLocaleString("en-IN")} result${data.total === 1 ? "" : "s"}`) : "…"}</span>
            <div className="relative">
              <Button size="sm" variant="primary" icon={FileDown} onClick={() => setExpOpen(o => !o)}>Export list</Button>
              {expOpen && (
                <div className="absolute right-0 z-20 mt-1 w-64 rounded-xl border border-lx-border bg-white p-2.5 shadow-lg">
                  <div className="px-1 pb-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Columns</div>
                  <div className="max-h-44 overflow-y-auto">
                    {EXPORT_COLUMNS.map(c => (
                      <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-[12px] text-lx-ink hover:bg-lx-soft">
                        <input type="checkbox" checked={expCols.includes(c.key)} disabled={expCols.length === 1 && expCols[0] === c.key}
                          onChange={() => setExpCols(h => h.includes(c.key) ? h.filter(x => x !== c.key) : [...h, c.key])} className="h-3.5 w-3.5 accent-[#3048B8]" />
                        {c.label}
                      </label>
                    ))}
                  </div>
                  <div className="mt-2 border-t border-lx-border pt-2 text-[10.5px] text-slate-400">Exports the WHOLE filtered list ({data ? data.total.toLocaleString("en-IN") : "…"} students) — never just this page. No identifiers are exported.</div>
                  <div className="mt-1.5 flex gap-1.5">
                    <Button size="sm" variant="outline" disabled={expBusy} onClick={() => { downloadFile(`/api/bnr/students/export?${exportQ()}&format=xlsx`, "student-list.xlsx"); setExpOpen(false); }}>Excel</Button>
                    <Button size="sm" variant="outline" disabled={expBusy} onClick={() => { downloadFile(`/api/bnr/students/export?${exportQ()}&format=csv`, "student-list.csv"); setExpOpen(false); }}>CSV</Button>
                    <Button size="sm" variant="outline" icon={Printer} disabled={expBusy} onClick={doExportPdf}>PDF</Button>
                  </div>
                </div>
              )}
            </div>
            <Button size="sm" variant="outline" icon={FileDown} disabled={!rows.length} onClick={exportPageCsv}>Export page (CSV)</Button>
            <div className="flex overflow-hidden rounded-lg border border-lx-border">
              <button aria-label="Table view" aria-pressed={mode === "table"} onClick={() => setMode("table")}
                className={cn("px-2.5 py-1.5", mode === "table" ? "bg-lx-primary text-white" : "bg-white text-lx-ink hover:bg-lx-soft")}><Table2 className="h-4 w-4" /></button>
              <button aria-label="Grid view" aria-pressed={mode === "grid"} onClick={() => setMode("grid")}
                className={cn("px-2.5 py-1.5", mode === "grid" ? "bg-lx-primary text-white" : "bg-white text-lx-ink hover:bg-lx-soft")}><LayoutGrid className="h-4 w-4" /></button>
            </div>
          </div>}>
        {/* route-preset filter chips (grade / section / status) — removable */}
        {(grade || status || sectionId) && (
          <div className="mb-3 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400">Applied</span>
              {grade && <AppliedFilterChip label={gradeFacet?.name || `Grade #${grade}`} onClear={() => setFilter(() => setGrade(""))} />}
              {sectionId && <AppliedFilterChip label={`Section ${sectionFacet?.name || sectionId} (this page)`} onClear={() => setSectionId("")} />}
              {status && <AppliedFilterChip label={`Status: ${status}`} onClear={() => setStatus("")} />}
            </div>
            {sectionId && (
              <p className="text-[11px] text-slate-400">
                The section chip filters the visible page only — the directory API does not support section filtering server-side.
              </p>
            )}
          </div>
        )}
        {loading ? <LoadingSkeleton rows={6} /> : error ? <ErrorState message={error} onRetry={reload} /> : !rows.length ? (
          <EmptyState title="No students match your filters" description="Try clearing the search or switching the status filter." />
        ) : mode === "table" ? (
          <>
            <DataTable rows={rows} columns={[
              { key: "student_code", label: "Student code", render: r => <span className="inline-flex rounded-md bg-lx-selected px-2 py-0.5 text-[11px] font-bold tracking-wide text-lx-primary">{r.student_code}</span> },
              { key: "name", label: "Student name", render: r => (
                <span className="flex items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-lx-selected text-[10px] font-bold text-lx-primary">{r.name.split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</span>
                  <span className="font-medium text-lx-navy">{r.name}</span>
                </span>) },
              { key: "grade", label: "Grade" },
              { key: "section", label: "Section" },
              { key: "guardian", label: "Guardian details", render: r => (
                <span>{r.guardian || "—"}<span className="block text-[11px] text-slate-400">{r.guardian_phone || "no phone"}</span></span>) },
              { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
              { key: "actions", label: "Actions", render: r => (
                <span className="flex gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => openStudent(r)}>View</Button>
                  <Button size="sm" variant="soft" icon={IdCard} onClick={() => navigate("students", "idcard", { id: r.id }, ["Student Directory", `ID Card — ${r.name}`])}>ID Card</Button>
                </span>) },
            ]} />
            <div className="mt-3"><Pager page={page} total={data.total} limit={15} onPage={setPage} unit="students" /></div>
          </>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {rows.map((r: any) => (
                <div key={r.id} className="rounded-2xl border border-lx-border bg-white p-4 shadow-[0_1px_2px_rgba(23,43,85,0.04)] transition-all hover:-translate-y-0.5 hover:border-[#C9D2E8] hover:shadow-[0_8px_20px_rgba(23,43,85,0.10)]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-lx-selected text-[12px] font-bold text-lx-primary">{r.name.split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</span>
                      <div className="min-w-0">
                        <div className="truncate text-[13.5px] font-semibold text-lx-navy">{r.name}</div>
                        <div className="text-[11px] text-slate-500">{r.grade} · {r.section} · Roll {r.roll_no ?? "—"}</div>
                      </div>
                    </div>
                    <StatusChip status={r.status} />
                  </div>
                  <div className="mt-2.5 space-y-1 text-[12px] text-lx-ink">
                    <div><span className="inline-flex rounded-md bg-lx-selected px-1.5 py-0.5 text-[10.5px] font-bold text-lx-primary">{r.student_code}</span></div>
                    <div className="truncate">Guardian: {r.guardian || "—"} · {r.guardian_phone || "no phone"}</div>
                  </div>
                  <div className="mt-3 flex gap-2 border-t border-lx-border/70 pt-3">
                    <Button size="sm" variant="outline" onClick={() => openStudent(r)}>View</Button>
                    <Button size="sm" variant="soft" icon={IdCard} onClick={() => navigate("students", "idcard", { id: r.id }, ["Student Directory", `ID Card — ${r.name}`])}>ID Card</Button>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3"><Pager page={page} total={data.total} limit={15} onPage={setPage} unit="students" /></div>
          </>
        )}
      </Panel>

      <DuplicateReviewDialog open={dupOpen} onClose={() => setDupOpen(false)} duplicates={dupData} />
      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} onDone={() => { reload(); dupQ.reload(); }} />

      {/* PRF-02 — the PDF export: the whole filtered list, school letterhead, chosen columns */}
      <PrintDocs pages={printList ? chunk(printList.rows, 32).map((chunkRows, pi) => (
        <div key={pi} className="flex h-full flex-col">
          <DocLetterhead compact docTitle="Student List" docMeta={pi === 0 ? [
            `Filters: ${q ? `search “${q}” · ` : ""}${gradeFacet ? `${gradeFacet.name} · ` : "all grades · "}${sectionFacet ? `${sectionFacet.name} · ` : ""}${status || "all statuses"}`,
            `Students: ${printList.rows.length}`,
            `Generated: ${new Date().toISOString().slice(0, 10)}`,
          ] : undefined} />
          <table className="mt-3 w-full text-[10.5px]">
            <thead><tr className="bg-[#F4F6FB] uppercase text-[#5B6B8C]">
              {printList.columns.map(c => <th key={c} className="border border-[#D7DFED] px-1.5 py-1.5 text-left font-bold">{label(c)}</th>)}
            </tr></thead>
            <tbody>
              {chunkRows.map((r: any, i: number) => (
                <tr key={i} className="odd:bg-[#FAFBFE]">
                  {printList.columns.map(c => <td key={c} className="border border-[#E5EAF4] px-1.5 py-1">{r[c] ?? "—"}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-auto pt-3 text-center text-[9px] text-[#5B6B8C]">
            Page {pi + 1} of {Math.ceil(printList.rows.length / 32)} · generated from the live Student Directory — identifiers are never exported.
          </div>
        </div>
      )) : []} />
    </div>
  );
}

/* ================= Student 360 (§6) ================= */
/* Section tabs — anchor jumps: no existing panel is moved or removed; the two
   BNR sections (Admission & IDs, Certificates) are appended at the bottom,
   exactly like StudentEcaSection was. */
const S360_TABS = [
  { key: "overview", label: "Overview" },
  { key: "academics", label: "Academics & Report cards" },
  { key: "timetable", label: "Timetable & Tuitions" },
  { key: "fees", label: "Fees & Payments" },
  { key: "wallet", label: "Wallet & Purchases" },
  { key: "health", label: "Health" },
  { key: "services", label: "Transport, Hostel & Library" },
  { key: "records", label: "Records & Documents" },
];

export function Student360({ id }: { id: number }) {
  const navigate = useApp(s => s.navigate);
  const { data, loading, error, reload } = useApi<any>(`/api/students/${id}/360`);
  const facetsQ = useApi<any>("/api/students/facets");
  const [dlg, setDlg] = React.useState<{ k: string; arg?: any } | null>(null);
  const [tab, setTab] = React.useState("overview");
  const open = (k: string, arg?: any) => setDlg({ k, arg });
  const close = () => setDlg(null);

  const plusQ = useApi<any>(`/api/students/${id}/360plus`, [id]);
  const goTab = (key: string) => {
    setTab(key);
    document.getElementById("s360-tabs")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const reloadAll = () => { reload(); plusQ.reload(); };

  if (loading && !data) return <LoadingSkeleton rows={8} />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;
  // Stale-while-revalidate: refreshes (dialog onDone) keep the current data on
  // screen instead of unmounting everything behind a skeleton.
  const d = data, st = d.student, ex = d.extras;
  const initials = st.name.split(" ").map((x: string) => x[0]).slice(0, 2).join("");
  const latestExam = d.latest_exams?.items?.[0];
  const waPhone = (st.guardian_phone || "").replace(/[^\d]/g, "");

  const ACTIONS = [
    { k: "contact", label: "Contact Family", icon: Phone, cls: "bg-white/95 text-lx-navy hover:bg-white", href: st.guardian_phone ? `tel:${st.guardian_phone.replace(/\s/g, "")}` : undefined },
    { k: "whatsapp", label: "WhatsApp", icon: MessageCircle, cls: "bg-[#18A957] text-white hover:bg-[#149a4e]", href: waPhone ? `https://wa.me/${waPhone.length === 10 ? "91" + waPhone : waPhone}` : undefined },
    { k: "idcard", label: "ID Card", icon: IdCard, cls: "bg-white/15 text-white hover:bg-white/25", onClick: () => navigate("students", "idcard", { id }, ["Student Directory", st.name, `ID Card — ${st.name}`]) },
    { k: "portal", label: "Set / Reset Password", icon: KeyRound, cls: "bg-white/15 text-white hover:bg-white/25", onClick: () => open("portal") },
    { k: "edit", label: "Edit Profile", icon: Pencil, cls: "bg-white/15 text-white hover:bg-white/25", onClick: () => open("edit") },
    { k: "section", label: "Change Section", icon: Shuffle, cls: "bg-white/15 text-white hover:bg-white/25", onClick: () => open("section") },
    { k: "house", label: `Change ${plusQ.data?.group_label || "House"}`, icon: Home, cls: "bg-white/15 text-white hover:bg-white/25", onClick: () => open("house") },
    { k: "promote", label: "Promote", icon: ArrowUpCircle, cls: "bg-white/15 text-white hover:bg-white/25", onClick: () => open("promote") },
    { k: "sibling", label: "Link Sibling", icon: Link2, cls: "bg-white/15 text-white hover:bg-white/25", onClick: () => open("sibling") },
    { k: "tc", label: "Issue TC", icon: FileWarning, cls: "bg-[#D65E6A]/20 text-[#ffb3bc] hover:bg-[#D65E6A]/35", onClick: () => open("tc") },
  ];

  return (
    <div className="space-y-4" id="s360-root">
      {/* Hero — navy→cobalt gradient (§6) */}
      <div className="relative overflow-hidden rounded-[20px] bg-gradient-to-r from-[#1D2C83] via-[#2440AE] to-[#2D52DA] px-5 py-5 text-white shadow-[0_14px_36px_rgba(29,44,131,0.28)] sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <div className="relative shrink-0">
              {ex?.photo
                ? <img src={ex.photo} alt={st.name} className="h-[64px] w-[64px] rounded-full border-2 border-white/40 object-cover" />
                : <span className="flex h-[64px] w-[64px] items-center justify-center rounded-full bg-white/15 text-[20px] font-bold">{initials}</span>}
              <button aria-label="Upload photo (ID Card Generator)" title="Upload photo"
                onClick={() => navigate("students", "idcard", { id }, ["Student Directory", st.name, `ID Card — ${st.name}`])}
                className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#1D2C83] bg-white text-lx-navy shadow-sm hover:bg-lx-selected">
                <Camera className="h-3 w-3" />
              </button>
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-[22px] font-bold leading-tight">{st.name}</h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12.5px] text-white/85">
                <span className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-bold tracking-wide">{st.admission_no}</span>
                <span>{st.grade} · {st.section}{st.roll_no ? ` · Roll ${st.roll_no}` : ""}</span>
                {st.house && <span className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold" style={{ borderColor: (st.house_color || "#fff") + "88", color: "#fff", background: (st.house_color || "#fff") + "33" }}>
                  <span className="h-2 w-2 rounded-full" style={{ background: st.house_color || "#fff" }} />{st.house}</span>}
                <span className="hidden text-white/60 sm:inline">{st.board}</span>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {st.status === "Active"
              ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[#18A957] px-3 py-1 text-[11.5px] font-bold tracking-wide"><span className="h-2 w-2 rounded-full bg-white" />ACTIVE</span>
              : <StatusChip status={st.status} />}
          </div>
        </div>
        {/* action strip */}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-white/20 pt-4">
          {ACTIONS.map(a => {
            const inner = <><a.icon className="h-4 w-4" /><span className="whitespace-nowrap">{a.label}</span></>;
            return a.href
              ? <a key={a.k} href={a.href} target={a.k === "whatsapp" ? "_blank" : undefined} rel="noreferrer"
                  className={cn("inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold shadow-sm transition-colors", a.cls)}>{inner}</a>
              : <button key={a.k} onClick={a.onClick}
                  className={cn("inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold shadow-sm transition-colors", a.cls)}>{inner}</button>;
          })}
        </div>
      </div>

      {/* Real tabs — each tab is one part of the student's whole record */}
      <div id="s360-tabs" className="scroll-mt-24"><TabBar tabs={S360_TABS} value={tab} onChange={goTab} /></div>
      {(() => { const x = plusQ.data; const stx = { ...st, ...(x?.student || {}), name: st.name, admission_no: st.admission_no, roll_no: st.roll_no, class_teacher: st.class_teacher };
        if (tab !== "overview" && tab !== "records" && plusQ.loading && !x) return <LoadingSkeleton rows={5} />;
        return <>
      {tab === "overview" && <>
      {/* Summary metrics (§6) */}
      <div id="s360-overview" className="grid scroll-mt-24 gap-3.5 sm:grid-cols-3">
        <KpiCard label="Attendance (30 days)" icon={CalendarCheck} tone="bg-emerald-50 text-lx-positive"
          value={d.attendance.state === "loaded" ? `${d.attendance.rate}%` : "—"}
          context={d.attendance.state === "loaded"
            ? <span>{d.attendance.present} present / {d.attendance.total} sessions · {d.attendance.absent} absent · last marked {d.attendance.last_marked}</span>
            : d.attendance.message} />
        <KpiCard label="Latest Exams" icon={ArrowUpRight} tone="bg-violet-50 text-lx-ai"
          value={latestExam ? (latestExam.percent != null ? `${latestExam.percent}%` : "—") : "—"}
          context={latestExam
            ? <span>{latestExam.exam}{latestExam.grade ? ` · Grade ${latestExam.grade}` : ""}{latestExam.rank ? ` · Rank ${latestExam.rank}` : ""} · {latestExam.exam_date}</span>
            : d.latest_exams.message} />
        <KpiCard label="Fees Outstanding" icon={IndianRupee} tone="bg-amber-50 text-lx-attention"
          value={d.fees.state === "loaded" ? INR(d.fees.outstanding) : "—"}
          context={d.fees.state === "loaded"
            ? <span>{d.fees.invoice_count} invoice(s){d.fees.next_due ? ` · earliest due ${d.fees.next_due}` : ""}</span>
            : d.fees.message} />
      </div>
      {x && <PulsePanel p={x.pulse} />}
      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        {/* Student Profile & Enrollment Details (§6) */}
        <Panel title="Student Profile & Enrollment Details"
          actions={<Button size="sm" variant="outline" icon={Pencil} onClick={() => open("edit")}>Edit Profile</Button>}>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[12.5px] sm:grid-cols-3">
            {[
              ["Date of birth", st.dob], ["Gender", st.gender === "M" ? "Male" : st.gender === "F" ? "Female" : st.gender],
              ["Blood group", st.blood_group || "—"], ["Category", st.social_category || "—"],
              ["Academic year", "2026-27"], ["Class teacher", st.class_teacher || "—"],
              ["Board", st.board || "—"], ["Enrolled date", st.admission_date || "—"],
              ["Guardian", st.guardian || "—"], ["Relation", st.relation || "—"],
              ["Guardian phone", st.guardian_phone], ["Guardian email", st.guardian_email || "—"],
              ["House address", ex?.house_address || "—"], ["Allergies", (d.health.state !== "forbidden" ? (ex?.allergies || "None on file") : "Restricted")],
              ["Campus", st.campus || "—"], ["Mother tongue", st.mother_tongue || "—"], ["Religion", st.religion || "—"], ["Nationality", st.nationality || "—"],
            ].map(([k, v]) => (
              <div key={k as string}>
                <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{k}</dt>
                <dd className="mt-0.5 font-medium text-lx-navy">
                  {k === "Guardian phone" && st.guardian_phone
                    ? <a href={`tel:${st.guardian_phone.replace(/\s/g, "")}`} className="text-lx-primary underline decoration-lx-primary/30 underline-offset-2 hover:decoration-lx-primary">{st.guardian_phone}</a>
                    : (v as string) || "—"}
                </dd>
              </div>
            ))}
          </dl>
        </Panel>
        {x && <DayInLife x={x} />}
      </div>
      {x && <PlacementPanel st={stx} x={x} onChangeSection={() => open("section")} onChangeHouse={() => open("house")} />}
      </>}

      {tab === "academics" && <>
        {x && <ReportCardsPanel x={x} st={stx} />}
        {/* Complete reports & records — whole journey, all grades */}
        <StudentCompleteReports id={id} />
      </>}

      {tab === "timetable" && x && <>
        <TimetableGrid x={x} />
        <TuitionsPanel x={x} id={id} onChanged={plusQ.reload} />
        <ActivitiesStrip x={x} />
        {/* Extracurricular activities + the separate ECA timetable */}
        <StudentEcaSection id={id} />
      </>}

      {tab === "fees" && x && <FeesPanel x={x} st={stx} />}
      {tab === "wallet" && x && <WalletPanel x={x} />}
      {tab === "health" && x && <HealthPanel x={x} />}
      {tab === "services" && x && <>
        <ServicesPanel x={x} />
        {/* BNR services (SRV-01): transport opt-in + uniform/books assignment */}
        <StudentServicesSection id={id} />
      </>}

      {tab === "records" && <>
        {/* Lower panels (§7) — behaviour, messages, AI brief, documents, activity */}
        <div id="s360-lower" className="scroll-mt-24">
          <Student360Panels d={d} open={open} reload={reload} />
        </div>
        <StudentAdmissionSection id={id} st={st} ex={ex} />
        <StudentCertificatesSection id={id} st={st} />
      </>}
      </>; })()}

      {/* Dialogs */}
      <PortalAccessDialog open={dlg?.k === "portal"} onClose={close} student={st} portal={d.portal} onDone={reload} />
      <EditStudentDialog open={dlg?.k === "edit"} onClose={close} student={st} extras={ex} facets={facetsQ.data} initialTab={dlg?.arg} onDone={reload} />
      <PromoteDialog open={dlg?.k === "promote"} onClose={close} student={st} facets={facetsQ.data} onDone={reload} />
      <SiblingDialog open={dlg?.k === "sibling"} onClose={close} student={st} existing={d.siblings || []} onDone={reload} />
      <TcDialog open={dlg?.k === "tc"} onClose={close} student={st} onDone={reload} />
      <PtmDialog open={dlg?.k === "ptm"} onClose={close} student={st} onDone={reload} />
      <CommendationDialog open={dlg?.k === "commendation"} onClose={close} student={st} onDone={reload} />
      <BehaviourDialog open={dlg?.k === "behaviour"} onClose={close} student={st} record={dlg?.arg || null} onDone={reload} />
      <IncidentDialog open={dlg?.k === "incident"} onClose={close} student={st} onDone={reload} />
      <DocumentDialog open={dlg?.k === "document"} onClose={close} student={st} onDone={reload} />
      <TransportDialog open={dlg?.k === "transport"} onClose={close} student={st} onDone={reload} />
      {dlg?.k === "brief" && <BriefLauncher id={id} name={st.name} />}
      <ChangeSectionDialog open={dlg?.k === "section"} onClose={close} id={id} name={st.name} onDone={reloadAll} />
      <ChangeHouseDialog open={dlg?.k === "house"} onClose={close} id={id} name={st.name} onDone={reloadAll} />
    </div>
  );
}

/* Navigates to the Communication-side AI brief screen (active rail: Communication) */
function BriefLauncher({ id, name }: { id: number; name: string }) {
  const navigate = useApp(s => s.navigate);
  React.useEffect(() => { navigate("communication", "student-brief", { studentId: id }, `AI Brief — ${name}`); }, [id, name, navigate]);
  return <InlineLoader label="Opening AI Brief" />;
}

/* Legacy names kept so every existing route keeps working */
export const Directory = StudentDirectory;
export const StudentProfile = Student360;
