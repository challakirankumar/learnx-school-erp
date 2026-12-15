"use client";
import { NLOC } from "@/lib/school/locale";
// BNR Students & Reports UI (DSH-01..03 · PRF-01 · PRF-03/W10):
//   1. BnrStudentDashboard — enrollment matrix for the current academic year;
//      every number opens the exact matching student list (in-page drill-down).
//   2. StudentAdmissionSection — Student 360 "Admission & IDs" tab target:
//      linked application + enquiry, masked government identifiers with an
//      audited reveal, and a printable application form.
//   3. StudentCertificatesSection — Student 360 "Certificates" tab target:
//      issue Study / Bonafide / TC certificates with print preview + history.
import * as React from "react";
import {
  Users, UserPlus, UserMinus, UserCheck, Info, FileDown, Eye, EyeOff, Printer,
  ShieldCheck, Award, Loader2, LayoutDashboard, ExternalLink,
} from "lucide-react";
import { api } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { BnrAdmissionGrowthPanel } from "./bnr-health";
import { cn } from "@/lib/utils";
import {
  Hero, KpiCard, Panel, Button, Select, DataTable, Pager, Modal, Field, inputCls,
  EmptyState, LoadingSkeleton, ErrorState, Banner, StatusChip, useApi,
} from "./shared";
import {
  DocPage, DocLetterhead, DocSignatures, DocFooter, DocPreview, DocKV,
} from "./doc-preview";

/* ============================ shared helpers ============================ */

/** Client-side CSV download (BOM + Excel-safe escaping — the same pattern as the
 *  attendance download centre). Exported so the Student Directory page export
 *  can reuse it without a second copy. */
export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = rows.map(r => r.map(esc).join(",")).join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function safeJson<T = any>(raw: any): T | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "object") return raw as T;
  try { return JSON.parse(String(raw)) as T; } catch { return null; }
}

const fmtDate = (v: any): string => {
  const s = v === null || v === undefined ? "" : String(v);
  return s ? s.slice(0, 10) : "—";
};

/** Hover tooltip ⓘ (definitions on the dashboard KPI cards). */
function InfoTip({ text }: { text: string }) {
  return (
    <span className="group/tip relative inline-flex">
      <Info aria-hidden className="h-3.5 w-3.5 cursor-help text-slate-400 transition-colors hover:text-lx-primary" />
      <span role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-1.5 w-60 -translate-x-1/2 rounded-lg bg-lx-navy px-3 py-2 text-left text-[11px] font-normal leading-snug text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover/tip:opacity-100">
        {text}
      </span>
    </span>
  );
}

/* ============================ student dashboard (DSH-01..03) ============================ */

type DashSection = { section_id: number; section: string; total: number; new: number; dropout: number };
type DashGrade = { grade_id: number; grade: string; total: number; new: number; dropout: number; sections: DashSection[] };
type DashData = {
  academic_year: { id: number; name: string; start_date?: string; end_date?: string };
  counts: { total: number; existing: number; new: number; dropouts: number };
  grades: DashGrade[];
  definitions: { total?: string; existing?: string; new?: string; dropouts?: string };
};

type DrillKind = "total" | "existing" | "new" | "dropout";
type DrillScope = { grade_id?: number; grade?: string; section_id?: number; section?: string };
type DrillTarget = { kind: DrillKind; scope: DrillScope };

/** Row shape of GET /api/students (supports grade_id + section_id + status and
 *  includes admission_no — the exact-filter list source for drill-downs). */
type StudentRow = {
  id: number; admission_no?: string; name: string; status?: string; grade?: string;
  section?: string; roll_no?: number | null; guardian?: string | null; guardian_phone?: string | null;
};

const LIST_PAGE_SIZE = 50;
const DROPOUT_STATUSES = ["Transferred", "Withdrawn", "TC Issued"];
const KIND_LABEL: Record<DrillKind, string> = {
  total: "All students", existing: "Existing students", new: "New admissions", dropout: "Dropouts",
};

function buildQs(params: Record<string, string | number | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") qs.set(k, String(v));
  return qs.toString();
}

/** One page of GET /api/students (single source for exact drill-down lists). */
async function fetchStudentPage(params: { status?: string; grade_id?: number; section_id?: number }, page: number): Promise<{ rows: StudentRow[]; total: number }> {
  const qs = buildQs({ ...params, limit: LIST_PAGE_SIZE, page });
  const d = await api<any>(`/api/students?${qs}`);
  return { rows: (d?.students || []) as StudentRow[], total: Number(d?.total ?? 0) };
}

/** All rows (up to maxPages) of GET /api/students for a filter set. */
async function fetchStudentRows(params: { status?: string; grade_id?: number; section_id?: number }, maxPages: number): Promise<{ rows: StudentRow[]; total: number }> {
  const rows: StudentRow[] = [];
  let total = 0;
  for (let p = 1; p <= maxPages; p++) {
    const { rows: batch, total: t } = await fetchStudentPage(params, p);
    total = t;
    rows.push(...batch);
    if (batch.length < LIST_PAGE_SIZE) break;
  }
  return { rows, total };
}

/** The dashboard counts "new" as status=Active AND admission_date inside the AY
 *  window — the list APIs do not expose an admission-date filter, so we identify
 *  the exact students by probing /api/bnr/students/:id/admission (admission_date
 *  per student) newest-roll-first with early exit once the expected number is
 *  confirmed. Self-verifying: the dashboard guarantees exactly `expected` new
 *  students in the scope, so finding that many matching students IS the list. */
async function findNewStudents(actives: StudentRow[], expected: number, ayStart: string, ayEnd: string): Promise<StudentRow[]> {
  const found: StudentRow[] = [];
  const candidates = [...actives].sort((a, b) => (b.roll_no ?? 0) - (a.roll_no ?? 0));
  const cap = Math.min(candidates.length, Math.max(24, expected * 4 + 16));
  const BATCH = 6;
  for (let i = 0; i < cap && found.length < expected; i += BATCH) {
    const slice = candidates.slice(i, Math.min(cap, i + BATCH));
    const results = await Promise.all(slice.map(s => api<any>(`/api/bnr/students/${s.id}/admission`).catch(() => null)));
    results.forEach((r, j) => {
      const d = String(r?.student?.admission_date ?? "").slice(0, 10);
      if (d && d >= ayStart && d <= ayEnd) found.push(slice[j]);
    });
  }
  return found.slice(0, expected);
}

/** Sections inside a drill scope that have new admissions (matrix-driven). */
function newSubScopes(dash: DashData, scope: DrillScope): { grade: DashGrade; section: DashSection }[] {
  const out: { grade: DashGrade; section: DashSection }[] = [];
  for (const g of dash.grades) {
    if (scope.grade_id && g.grade_id !== scope.grade_id) continue;
    for (const s of g.sections) {
      if (scope.section_id && s.section_id !== scope.section_id) continue;
      if (s.new > 0) out.push({ grade: g, section: s });
    }
  }
  return out;
}

type DrillState = { loading: boolean; error: string | null; rows: StudentRow[]; total: number; expected: number; partial: string | null };
const DRILL_LOADING: DrillState = { loading: true, error: null, rows: [], total: 0, expected: 0, partial: null };

function DrillDownModal({ open, onClose, dash, kind, scope, onDrill }: {
  open: boolean; onClose: () => void; dash: DashData; kind: DrillKind; scope: DrillScope; onDrill: (t: DrillTarget) => void;
}) {
  const navigate = useApp(s => s.navigate);
  const [page, setPage] = React.useState(1);
  const [tick, setTick] = React.useState(0);
  const [state, setState] = React.useState<DrillState>(DRILL_LOADING);
  const scopeKey = JSON.stringify(scope);
  const ay = dash.academic_year;
  const ayStart = String(ay?.start_date || "").slice(0, 10);
  const ayEnd = String(ay?.end_date || "").slice(0, 10);
  const scopeLabel = scope.grade ? `${scope.grade}${scope.section ? ` · Section ${scope.section}` : ""}` : "Whole school";

  React.useEffect(() => { setPage(1); }, [kind, scopeKey, open]);

  React.useEffect(() => {
    if (!open || kind === "existing") return;
    let live = true;
    setState(DRILL_LOADING);
    (async () => {
      try {
        if (kind === "total") {
          const { rows, total } = await fetchStudentPage({ status: "Active", grade_id: scope.grade_id, section_id: scope.section_id }, page);
          if (live) setState({ loading: false, error: null, rows, total, expected: total, partial: null });
        } else if (kind === "dropout") {
          // Dashboard definition: status IN (Transferred, Withdrawn, TC Issued) —
          // the list API takes a single status, so merge all three (exact).
          const parts = await Promise.all(DROPOUT_STATUSES.map(st =>
            fetchStudentRows({ status: st, grade_id: scope.grade_id, section_id: scope.section_id }, 4)));
          const rows = parts.flatMap(p => p.rows);
          const total = parts.reduce((t, p) => t + p.total, 0);
          const partial = rows.length < total
            ? `Showing ${rows.length} of ${total} — the remaining students are beyond the first ${LIST_PAGE_SIZE * 4} rows per status.`
            : null;
          if (live) setState({ loading: false, error: null, rows, total, expected: total, partial });
        } else {
          // New admissions: identify the exact students per section (see findNewStudents).
          const subs = newSubScopes(dash, scope);
          const expected = subs.reduce((t, x) => t + x.section.new, 0);
          const rows: StudentRow[] = [];
          let missing = 0;
          for (const { grade, section } of subs) {
            const { rows: actives } = await fetchStudentRows({ status: "Active", grade_id: grade.grade_id, section_id: section.section_id }, 3);
            const found = await findNewStudents(actives, section.new, ayStart, ayEnd);
            if (found.length < section.new) missing += section.new - found.length;
            rows.push(...found);
          }
          const partial = missing > 0
            ? `${missing} new admission${missing === 1 ? "" : "s"} could not be matched by admission date — the list may be incomplete.`
            : null;
          if (live) setState({ loading: false, error: null, rows, total: rows.length, expected, partial });
        }
      } catch (e: any) {
        if (live) setState({ loading: false, error: e?.message || "Failed to load students", rows: [], total: 0, expected: 0, partial: null });
      }
    })();
    return () => { live = false; };
  }, [open, kind, scopeKey, page, tick]);

  const openProfile = (r: StudentRow) => navigate("students", "profile", { id: r.id }, [{ label: "Student Dashboard", view: "dashboard" }, r.name]);
  const columns = [
    { key: "name", label: "Student", render: (r: StudentRow) => (
      <span className="flex items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-lx-selected text-[10px] font-bold text-lx-primary">
          {r.name.split(" ").map(x => x[0]).slice(0, 2).join("")}
        </span>
        <span className="font-medium text-lx-navy">{r.name}</span>
      </span>) },
    { key: "admission_no", label: "Admission no", render: (r: StudentRow) => <span className="font-mono text-[11.5px] text-lx-navy">{r.admission_no || "—"}</span> },
    { key: "class", label: "Class", render: (r: StudentRow) => <span>{r.grade || "—"}{r.section ? `-${r.section}` : ""}</span> },
    { key: "guardian", label: "Guardian", render: (r: StudentRow) => r.guardian || "—" },
    { key: "guardian_phone", label: "Phone", render: (r: StudentRow) => <span className="whitespace-nowrap">{r.guardian_phone || "—"}</span> },
    ...(kind === "dropout" ? [{ key: "status", label: "Status", render: (r: StudentRow) => <StatusChip status={r.status} /> }] : []),
  ];

  const countLine = kind === "total"
    ? `${state.total.toLocaleString(NLOC())} active student${state.total === 1 ? "" : "s"}`
    : kind === "new"
      ? `Showing ${state.rows.length} student${state.rows.length === 1 ? "" : "s"}${state.partial ? ` of ${state.expected}` : ""} — first enrolment in AY ${ay?.name || ""}`
      : `Showing ${state.rows.length} student${state.rows.length === 1 ? "" : "s"}${state.partial ? ` of ${state.total}` : ""}`;

  return (
    <Modal open={open} onClose={onClose} wide eyebrow={`Student Dashboard · AY ${ay?.name || ""}`}
      title={`${KIND_LABEL[kind]} · ${scopeLabel}`}
      footer={kind === "total" ? (
        <Button variant="outline" icon={ExternalLink} onClick={() => navigate("students", "directory",
          { grade_id: scope.grade_id, section_id: scope.section_id, status: "Active" },
          [{ label: "Student Dashboard", view: "dashboard" }, `${KIND_LABEL[kind]} — ${scopeLabel}`])}>
          Open in Student Directory
        </Button>
      ) : undefined}>
      {kind === "existing" ? (
        /* Existing = active students admitted before the AY window. The list APIs
           expose no admission-date filter, so instead of an approximate list we
           show the exact per-grade split (grade total − new) and open each
           grade's full active list from there. */
        <div className="space-y-4">
          <Banner tone="info" title="How this number is built">
            Existing students are the <b>{dash.counts.existing.toLocaleString(NLOC())}</b> active students admitted <b>before {ayStart || "the AY start"}</b> — continuing from an earlier academic year, out of {dash.counts.total.toLocaleString(NLOC())} active in AY {ay?.name}. The directory API has no admission-date filter, so the school-wide list cannot be pulled as one exact query; the per-grade split below is exact, and each grade opens its full active list.
          </Banner>
          <DataTable rows={dash.grades.map(g => ({ ...g, existing: g.total - g.new }))} columns={[
            { key: "grade", label: "Grade", render: r => <span className="font-semibold text-lx-navy">{r.grade}</span> },
            { key: "total", label: "Active" },
            { key: "new", label: "New this AY" },
            { key: "existing", label: "Existing", render: r => <span className="font-bold text-lx-navy">{r.existing}</span> },
            { key: "actions", label: "", render: r => (
              <Button size="sm" variant="outline" onClick={() => onDrill({ kind: "total", scope: { grade_id: r.grade_id, grade: r.grade } })}>
                Open active list
              </Button>) },
          ]} />
        </div>
      ) : state.loading ? (
        <LoadingSkeleton rows={5} />
      ) : state.error ? (
        <ErrorState message={state.error} onRetry={() => setTick(t => t + 1)} />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-lx-navy">{countLine}</span>
            {kind === "new" && <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-lx-positive">Admitted in AY {ay?.name || "—"} · {ayStart || "—"} → {ayEnd || "—"}</span>}
            {kind === "dropout" && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-lx-attention">Transferred · Withdrawn · TC Issued</span>}
            {kind === "total" && <span className="rounded-full bg-lx-selected px-2.5 py-1 text-[11px] font-bold text-lx-primary">Status: Active</span>}
          </div>
          {state.partial && <Banner tone="warn">{state.partial}</Banner>}
          {state.rows.length === 0 ? (
            <EmptyState icon={Users} title="No students match" description="No student currently fits this number — the count is live from the school database." />
          ) : (
            <>
              <DataTable rows={state.rows} columns={columns} onRowClick={openProfile} rowKey={r => r.id} />
              {kind === "total" && state.total > LIST_PAGE_SIZE && (
                <Pager page={page} total={state.total} limit={LIST_PAGE_SIZE} onPage={setPage} unit="students" />
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

/** Clickable matrix cell — indigo link-style, hover underline; zeros stay inert. */
function MatrixCell({ value, kind, scope, onDrill }: { value: number; kind: DrillKind; scope: DrillScope; onDrill: (t: DrillTarget) => void }) {
  if (!value) return <span className="text-[13px] font-semibold tabular-nums text-slate-300">0</span>;
  const label = `${KIND_LABEL[kind]} — ${scope.grade || "School"}${scope.section ? ` · Section ${scope.section}` : ""}`;
  return (
    <button type="button" onClick={() => onDrill({ kind, scope })}
      title={`${label}: open the list of ${value} student${value === 1 ? "" : "s"}`}
      className="text-[13px] font-bold tabular-nums text-lx-primary underline decoration-lx-primary/30 decoration-1 underline-offset-[3px] transition-all hover:decoration-lx-primary hover:decoration-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-lx-primary">
      {value}
    </button>
  );
}

export function BnrStudentDashboard({ academicYearId }: { academicYearId?: number }) {
  const path = `/api/bnr/students/dashboard${academicYearId ? `?academic_year_id=${academicYearId}` : ""}`;
  const { data, loading, error, reload } = useApi<DashData>(path, [academicYearId]);
  const [drill, setDrill] = React.useState<DrillTarget | null>(null);
  const defs = data?.definitions || {};

  const exportCsv = () => {
    if (!data) return;
    const rows: (string | number | null | undefined)[][] = [
      ["Student Dashboard", `Academic Year ${data.academic_year.name}`],
      ["Generated", new Date().toISOString().slice(0, 10)],
      [],
      ["Grade", "Section", "Total", "New admissions", "Dropouts"],
    ];
    for (const g of data.grades) {
      for (const s of g.sections) rows.push([g.grade, s.section, s.total, s.new, s.dropout]);
      rows.push([g.grade, "All sections", g.total, g.new, g.dropout]);
    }
    rows.push([]);
    rows.push(["School total", "", data.counts.total, data.counts.new, data.counts.dropouts]);
    rows.push(["Existing (continuing)", "", data.counts.existing, "", ""]);
    downloadCsv(`student-dashboard-${data.academic_year.name}.csv`, rows);
  };

  if (loading) return <div className="space-y-4"><LoadingSkeleton rows={8} /></div>;
  if (error) return <div className="space-y-4"><ErrorState message={error} onRetry={reload} /></div>;
  if (!data) return null;
  const k = data.counts;
  const ay = data.academic_year;

  const kpi = (kind: DrillKind, label: string, value: number, def: string, icon: any, tone?: string, context?: React.ReactNode) => (
    <div key={kind} role="button" tabIndex={0} aria-label={`${label}: open the matching list`}
      onClick={() => setDrill({ kind, scope: {} })}
      onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setDrill({ kind, scope: {} }); } }}
      className="cursor-pointer rounded-2xl text-left outline-none ring-offset-2 transition-all hover:ring-2 hover:ring-[#3048B8]/40 focus-visible:ring-2 focus-visible:ring-lx-primary active:scale-[0.99]">
      <KpiCard label={label} icon={icon} tone={tone} context={context}
        value={<span className="inline-flex items-baseline gap-1.5">{value.toLocaleString(NLOC())}<InfoTip text={def} /></span>} />
    </div>
  );

  return (
    <div className="space-y-4">
      <Hero title="Student Dashboard" subtitle={`AY ${ay.name} · every number opens the list`} icon={LayoutDashboard}
        action={<Button variant="outline" icon={FileDown} onClick={exportCsv}>Export CSV</Button>} />

      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        {kpi("total", "Total students", k.total, defs.total || "Active students in the selected academic year.", Users)}
        {kpi("existing", "Existing students", k.existing, defs.existing || "Continuing students admitted in an earlier academic year.", UserCheck, "bg-emerald-50 text-lx-positive", "Continuing from an earlier AY")}
        {kpi("new", "New admissions", k.new, defs.new || "Students whose first enrolment is this academic year.", UserPlus, "bg-[#EEF2FF] text-lx-primary", "First enrolment in this AY")}
        {kpi("dropout", "Dropouts", k.dropouts, defs.dropouts || "Left, withdrawn or TC issued during the academic year.", UserMinus, "bg-amber-50 text-lx-attention", "Withdrawn · Left · TC issued")}
      </div>

      <Banner tone="info">
        Click any number to open the exact matching list. Totals and dropouts use live status filters; new admissions are matched by admission date inside AY {ay.name} (first enrolment).
      </Banner>

      {/* B06 (v3): monthly admissions trend, exportable */}
      <BnrAdmissionGrowthPanel academicYearId={ay.id} />

      {/* Grade × section matrix — every cell opens its drill-down */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.grades.map(g => (
          <Panel key={g.grade_id} title={g.grade} subtitle={`${g.total} active · ${g.sections.length} section${g.sections.length === 1 ? "" : "s"}`}
            actions={
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-lx-selected px-2.5 py-1 text-[11px] font-bold text-lx-primary">{g.total} total</span>
                <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold", g.new > 0 ? "bg-emerald-50 text-lx-positive" : "bg-slate-100 text-slate-400")}>{g.new} new</span>
                <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold", g.dropout > 0 ? "bg-amber-50 text-lx-attention" : "bg-slate-100 text-slate-400")}>{g.dropout} dropout</span>
              </div>
            }>
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-lx-border">
                  <th className="px-2 py-2 text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">Section</th>
                  <th className="px-2 py-2 text-right text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">Total</th>
                  <th className="px-2 py-2 text-right text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">New</th>
                  <th className="px-2 py-2 text-right text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">Dropouts</th>
                </tr>
              </thead>
              <tbody>
                {g.sections.map(sec => (
                  <tr key={sec.section_id} className="border-b border-lx-border/50 last:border-0">
                    <td className="px-2 py-2 text-[12.5px] font-medium text-lx-navy">Section {sec.section}</td>
                    <td className="px-2 py-2 text-right"><MatrixCell value={sec.total} kind="total" scope={{ grade_id: g.grade_id, grade: g.grade, section_id: sec.section_id, section: sec.section }} onDrill={setDrill} /></td>
                    <td className="px-2 py-2 text-right"><MatrixCell value={sec.new} kind="new" scope={{ grade_id: g.grade_id, grade: g.grade, section_id: sec.section_id, section: sec.section }} onDrill={setDrill} /></td>
                    <td className="px-2 py-2 text-right"><MatrixCell value={sec.dropout} kind="dropout" scope={{ grade_id: g.grade_id, grade: g.grade, section_id: sec.section_id, section: sec.section }} onDrill={setDrill} /></td>
                  </tr>
                ))}
                <tr className="border-t-2 border-lx-border">
                  <td className="px-2 py-2 text-[12.5px] font-bold text-lx-navy">Grade total</td>
                  <td className="px-2 py-2 text-right"><MatrixCell value={g.total} kind="total" scope={{ grade_id: g.grade_id, grade: g.grade }} onDrill={setDrill} /></td>
                  <td className="px-2 py-2 text-right"><MatrixCell value={g.new} kind="new" scope={{ grade_id: g.grade_id, grade: g.grade }} onDrill={setDrill} /></td>
                  <td className="px-2 py-2 text-right"><MatrixCell value={g.dropout} kind="dropout" scope={{ grade_id: g.grade_id, grade: g.grade }} onDrill={setDrill} /></td>
                </tr>
              </tbody>
            </table>
          </Panel>
        ))}
      </div>

      <DrillDownModal open={!!drill} onClose={() => setDrill(null)} dash={data}
        kind={drill?.kind || "total"} scope={drill?.scope || {}} onDrill={setDrill} />
    </div>
  );
}

/* ============================ admission & IDs (PRF-01) ============================ */

const ID_TYPES = ["PEN", "AADHAAR", "APAAR", "SACSID"] as const;
const ID_LABELS: Record<string, string> = {
  PEN: "PEN (Permanent Education Number)", AADHAAR: "Aadhaar", APAAR: "APAAR ID", SACSID: "SACS ID",
};

/** dl row — same visual language as the 360 profile panel. */
function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{k}</dt>
      <dd className="mt-0.5 font-medium text-lx-navy">{v ?? "—"}</dd>
    </div>
  );
}

export function StudentAdmissionSection({ id, st, ex }: { id: number; st?: any; ex?: any }) {
  const { data, loading, error, reload } = useApi<any>(`/api/bnr/students/${id}/admission`, [id]);
  const [revealData, setRevealData] = React.useState<any>(null);
  const [revealBusy, setRevealBusy] = React.useState(false);
  const [revealError, setRevealError] = React.useState<string | null>(null);
  const [printOpen, setPrintOpen] = React.useState(false);

  if (loading && !data) return <div id="s360-admission" className="scroll-mt-24"><LoadingSkeleton rows={3} /></div>;
  if (error) return (
    <div id="s360-admission" className="scroll-mt-24">
      <Panel title="Admission & Application" subtitle="Linked application, enquiry and government identifiers">
        <ErrorState message={error} onRetry={reload} />
      </Panel>
    </div>
  );
  if (!data) return null;

  const s = data.student || {};
  const app = data.application || null;
  const enq = data.enquiry || null;
  // Screen may show revealed values (audited); PRINT always uses the masked
  // snapshot from the plain (non-reveal) fetch — Aadhaar is never unmasked in
  // any print or export.
  const printIds = data.identifiers || {};
  const shownIds = revealData?.identifiers || printIds;
  const revealed = !!revealData;
  const oldSchool = safeJson<any>(app?.old_school_json);
  const family = safeJson<any>(app?.family_json);

  const toggleReveal = async () => {
    if (revealed) { setRevealData(null); setRevealError(null); return; }
    setRevealBusy(true); setRevealError(null);
    try {
      const d = await api<any>(`/api/bnr/students/${id}/admission?reveal=1`);
      setRevealData(d);
    } catch (e: any) {
      setRevealError(e?.message || "Could not reveal identifiers");
    } finally {
      setRevealBusy(false);
    }
  };

  const hasIds = ID_TYPES.some(t => shownIds?.[t]);

  return (
    <div id="s360-admission" className="scroll-mt-24 space-y-4">
      <Panel title="Admission & Application" subtitle="Linked admission application, counselling enquiry and the full admission record"
        actions={<Button size="sm" variant="outline" icon={Printer} onClick={() => setPrintOpen(true)}>Print Application Form</Button>}>
        <div className="grid gap-x-6 gap-y-4 lg:grid-cols-2">
          {/* Application */}
          <div>
            <div className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Application</div>
            {app ? (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[12.5px]">
                <KV k="Application no" v={<span className="font-mono">{app.application_no || "—"} </span>} />
                <KV k="Stage" v={<StatusChip status={app.stage || "—"} />} />
                <KV k="Source" v={app.source || "—"} />
                <KV k="Applied on" v={fmtDate(app.created_at)} />
                <KV k="Previous school" v={oldSchool?.name || enq?.current_school || "—"} />
                <KV k="Previous class" v={oldSchool?.previous_class || "—"} />
                <div className="col-span-2">
                  <KV k="Previous school address" v={oldSchool?.address || "—"} />
                </div>
                {family && (
                  <div className="col-span-2 grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-lx-border bg-lx-soft/60 p-3">
                    <KV k="Family — guardian" v={family.guardian_name || "—"} />
                    <KV k="Relation" v={family.relation || "—"} />
                    <KV k="Family phone" v={family.phone || "—"} />
                    <KV k="Family email" v={family.email || "—"} />
                    <div className="col-span-2"><KV k="Occupation" v={family.occupation || "—"} /></div>
                  </div>
                )}
              </dl>
            ) : (
              <EmptyState title="No linked application"
                description="This student was created directly (manual entry or bulk import) — no admission application is linked to the record." />
            )}
          </div>
          {/* Enquiry + admission snapshot */}
          <div className="space-y-4">
            <div>
              <div className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Enquiry</div>
              {enq ? (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[12.5px]">
                  <KV k="Enquiry no" v={<span className="font-mono">{enq.enquiry_no || "—"}</span>} />
                  <KV k="Status" v={<StatusChip status={enq.status || "—"} />} />
                  <KV k="Enquiry date" v={fmtDate(enq.enquiry_date)} />
                  <KV k="Source" v={enq.source || "—"} />
                </dl>
              ) : (
                <div className="rounded-xl border border-dashed border-lx-border bg-lx-soft/60 px-4 py-3 text-[12.5px] text-lx-ink">
                  No linked enquiry — the admission did not start from the BNR enquiry desk.
                </div>
              )}
            </div>
            <div>
              <div className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Admission snapshot</div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[12.5px]">
                <KV k="Admission no" v={<span className="font-mono">{s.admission_no || "—"}</span>} />
                <KV k="Admission date" v={fmtDate(s.admission_date)} />
                <KV k="Class" v={`${s.grade || "—"}${s.section ? `-${s.section}` : ""}`} />
                <KV k="Student type" v={s.student_type || "—"} />
                <KV k="Date of birth" v={fmtDate(s.dob)} />
                <KV k="Status" v={<StatusChip status={s.status || "—"} />} />
              </dl>
            </div>
          </div>
        </div>
      </Panel>

      <Panel title="Identifiers" subtitle="PEN · Aadhaar · APAAR · SACSID — masked by default, reveals are role-gated and audited"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {revealError && <span className="text-[11.5px] font-medium text-red-600">{revealError}</span>}
            {data.can_reveal ? (
              <Button size="sm" variant={revealed ? "outline" : "soft"} icon={revealed ? EyeOff : Eye} disabled={revealBusy} onClick={toggleReveal}>
                {revealBusy ? "Revealing…" : revealed ? "Hide" : "Reveal"}
              </Button>
            ) : (
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-500">Reveal requires School Admin / Principal / Registrar</span>
            )}
          </div>
        }>
        {hasIds ? (
          <div className="overflow-x-auto lx-scroll">
            <table className="w-full min-w-[520px] border-collapse text-left">
              <thead>
                <tr className="border-b border-lx-border">
                  <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Identifier</th>
                  <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Value</th>
                  <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">State</th>
                </tr>
              </thead>
              <tbody>
                {ID_TYPES.map(t => {
                  const v = shownIds?.[t];
                  return (
                    <tr key={t} className="border-b border-lx-border/50 last:border-0">
                      <td className="px-3 py-2.5 text-[12.5px] font-semibold text-lx-navy">{ID_LABELS[t]}</td>
                      <td className="px-3 py-2.5 font-mono text-[12.5px] tabular-nums text-lx-navy">
                        {v?.value || <span className="font-sans text-slate-400">Not on file</span>}
                      </td>
                      <td className="px-3 py-2.5">
                        {v ? (v.masked ? <StatusChip status="Locked" /> : <StatusChip status="Reviewed" />) : <span className="text-[11.5px] text-slate-400">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-2 text-[11px] text-slate-400">
              {revealed
                ? "Values are temporarily revealed for this session — the reveal is recorded in the audit trail. Prints always keep identifiers masked."
                : "Values are masked to the last 4 digits. Reveal (where permitted) is logged."}
            </p>
          </div>
        ) : (
          <EmptyState icon={ShieldCheck} title="No identifiers on file"
            description="PEN, Aadhaar, APAAR and SACS IDs are captured during the BNR admission flow — none are linked to this student yet." />
        )}
      </Panel>

      <DocPreview open={printOpen} onClose={() => setPrintOpen(false)}
        title={`Application for Admission — ${s.first_name || ""} ${s.last_name || ""}`.trim() || st?.name || "Student"}
        meta={[`Admission No. ${s.admission_no || "—"}`, s.grade ? `Class ${s.grade}${s.section ? `-${s.section}` : ""}` : "", "Identifiers always masked"]}
        pages={[<ApplicationFormPage key="app" adm={data} st={st} ex={ex} />]}
        footerNote="Government identifiers print masked by policy — the full values are available only to authorised staff inside the ERP and are never printed or exported." />
    </div>
  );
}

/** Printable application form (PRF-01) — all fields, identifiers ALWAYS masked. */
function ApplicationFormPage({ adm, st, ex }: { adm: any; st?: any; ex?: any }) {
  const s = adm?.student || {};
  const app = adm?.application || null;
  const enq = adm?.enquiry || null;
  const ids = adm?.identifiers || {};
  const oldSchool = safeJson<any>(app?.old_school_json);
  const family = safeJson<any>(app?.family_json);
  const addr = safeJson<any>(app?.address_json);
  const home = ex?.house_address
    || [addr?.line, addr?.city, addr?.state, addr?.pincode].filter(Boolean).join(", ")
    || null;
  const name = `${s.first_name || st?.name || ""} ${s.middle_name || ""} ${s.last_name || ""}`.replace(/\s+/g, " ").trim() || "—";
  const grid = "grid grid-cols-2 gap-x-10";
  const section = (t: string, children: React.ReactNode) => (
    <div className="mt-5">
      <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#3048B8]">{t}</div>
      <div className={cn(grid, "mt-1.5")}>{children}</div>
    </div>
  );
  return (
    <DocPage>
      <DocLetterhead docTitle="APPLICATION FOR ADMISSION"
        docMeta={[`Admission No. ${s.admission_no || "—"}`, `Class ${s.grade || "—"}${s.section ? `-${s.section}` : ""}`, `Date ${new Date().toISOString().slice(0, 10)}`]} />
      {section("Student details", <>
        <DocKV k="Student name" v={name} />
        <DocKV k="Date of birth" v={fmtDate(s.dob)} />
        <DocKV k="Gender" v={s.gender === "M" ? "Male" : s.gender === "F" ? "Female" : s.gender || "—"} />
        <DocKV k="Blood group" v={s.blood_group || "—"} />
        <DocKV k="Mother tongue" v={s.mother_tongue || "—"} />
        <DocKV k="Social category" v={s.social_category || "—"} />
        <DocKV k="Religion" v={s.religion || "—"} />
        <DocKV k="Nationality" v={s.nationality || "—"} />
      </>)}
      {section("Enrolment details", <>
        <DocKV k="Admission no" v={s.admission_no || "—"} />
        <DocKV k="Admission date" v={fmtDate(s.admission_date)} />
        <DocKV k="Class / Section" v={`${s.grade || "—"}${s.section ? `-${s.section}` : ""}`} />
        <DocKV k="Roll no" v={s.roll_no ?? "—"} />
        <DocKV k="Status" v={s.status || "—"} />
        <DocKV k="Student type" v={s.student_type || "—"} />
      </>)}
      {section("Guardian & contact", <>
        <DocKV k="Guardian" v={s.guardian || family?.guardian_name || "—"} />
        <DocKV k="Relation" v={s.relation || family?.relation || "—"} />
        <DocKV k="Phone" v={s.phone || family?.phone || "—"} />
        <DocKV k="Email" v={s.guardian_email || family?.email || "—"} />
        <div className="col-span-2"><DocKV k="Address" v={home || "—"} /></div>
        {family?.occupation ? <div className="col-span-2"><DocKV k="Guardian occupation" v={family.occupation} /></div> : null}
      </>)}
      {section("Previous school", <>
        <DocKV k="School name" v={oldSchool?.name || enq?.current_school || "—"} />
        <DocKV k="Previous class" v={oldSchool?.previous_class || "—"} />
        <div className="col-span-2"><DocKV k="School address" v={oldSchool?.address || "—"} /></div>
      </>)}
      {section("Application & enquiry trail", <>
        <DocKV k="Application no" v={app?.application_no || "—"} />
        <DocKV k="Stage" v={app?.stage || "—"} />
        <DocKV k="Source" v={app?.source || "—"} />
        <DocKV k="Applied on" v={app ? fmtDate(app.created_at) : "—"} />
        <DocKV k="Enquiry no" v={enq?.enquiry_no || "—"} />
        <DocKV k="Enquiry date" v={enq ? fmtDate(enq.enquiry_date) : "—"} />
      </>)}
      {section("Government identifiers (masked)", <>
        {ID_TYPES.map(t => (
          <DocKV key={t} k={t} v={ids?.[t]?.value || "Not on file"} />
        ))}
      </>)}
      <p className="mt-7 rounded-lg border border-[#DCE4F2] bg-[#F8FAFE] px-4 py-3 text-[11px] leading-relaxed text-[#172B55]">
        <b>Declaration:</b> I hereby declare that the information furnished above is true and correct to the best of my
        knowledge and belief. I understand that any false statement or suppression of facts may lead to cancellation of
        admission. Government identifiers are carried masked on this form as per school policy.
      </p>
      <DocSignatures slots={[
        { label: "Parent / Guardian" }, { label: "Admissions In-charge" }, { label: "Principal" },
      ]} />
      <DocFooter />
    </DocPage>
  );
}

/* ============================ certificates (PRF-03 · W10) ============================ */

const CERT_TYPE_TITLES: Record<string, string> = { STUDY: "Study Certificate", BONAFCIDE: "Bonafide Certificate", TC: "Transfer Certificate" };

export function StudentCertificatesSection({ id, st }: { id: number; st?: any }) {
  const tplQ = useApi<any>("/api/bnr/certificates/templates");
  const [type, setType] = React.useState("STUDY");
  const [motherName, setMotherName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [issueError, setIssueError] = React.useState<string | null>(null);
  const [issuedNote, setIssuedNote] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<{ cert: any; template: any } | null>(null);
  // Search by the student's first name: the API matches serial numbers and
  // "first_name last_name", so a full name that carries a middle name could
  // miss. The exact per-student filter happens client-side by student_id.
  const firstName = String(st?.name || "").trim().split(/\s+/)[0] || "";
  const recentPath = `/api/bnr/certificates?q=${encodeURIComponent(firstName)}`;
  const recentQ = useApi<any>(recentPath, [firstName]);
  const templates = (tplQ.data?.templates || []) as { type: string; title: string; prefix?: string }[];
  const recent = ((recentQ.data?.certificates || []) as any[]).filter(c => Number(c.student_id) === id);
  const activeTitle = templates.find(t => t.type === type)?.title || CERT_TYPE_TITLES[type] || "Certificate";

  const issue = async () => {
    setBusy(true); setIssueError(null); setIssuedNote(null);
    try {
      const merge: Record<string, string> = {};
      if (type === "STUDY" && motherName.trim()) merge.mother_name = motherName.trim();
      const d = await api<any>("/api/bnr/certificates", { method: "POST", body: JSON.stringify({ type, student_id: id, merge }) });
      const cert = d?.certificate;
      if (cert) {
        setPreview({ cert, template: templates.find(t => t.type === cert.type) || null });
        setIssuedNote(`${cert.serial_no} issued — preview opened below.`);
        recentQ.reload();
      }
    } catch (e: any) {
      setIssueError(e?.message || "Could not issue the certificate");
    } finally {
      setBusy(false);
    }
  };

  const reprint = async (certId: number) => {
    setIssueError(null);
    try {
      const d = await api<any>(`/api/bnr/certificates/${certId}`);
      if (d?.certificate) setPreview({ cert: d.certificate, template: d.template || null });
      else throw new Error("Certificate not found");
    } catch (e: any) {
      setIssueError(e?.message || "Could not load the certificate");
    }
  };

  return (
    <div id="s360-certificates" className="scroll-mt-24">
      <Panel title="Certificates" subtitle="Study · Bonafide · Transfer — serial-numbered, verifiable prints"
        actions={<StatusChip status={`${recent.length} issued`} />}>
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Issue */}
          <div className="space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Issue a certificate</div>
            <Field label="Certificate type">
              {tplQ.loading ? (
                <div className="flex h-9 items-center gap-2 text-[12.5px] text-lx-ink"><Loader2 className="h-3.5 w-3.5 animate-spin text-lx-primary" />Loading templates…</div>
              ) : tplQ.error ? (
                <ErrorState message={tplQ.error} onRetry={tplQ.reload} />
              ) : (
                <Select value={type} onChange={v => setType(v)} options={templates.map(t => ({ value: t.type, label: t.title }))} />
              )}
            </Field>
            {type === "STUDY" && (
              <Field label="Mother's name" hint="Optional merge field printed on the study certificate">
                <input className={inputCls} value={motherName} onChange={e => setMotherName(e.target.value)} placeholder="e.g. Kavita Shetty" />
              </Field>
            )}
            {issueError && <Banner tone="danger">{issueError}</Banner>}
            {issuedNote && <Banner tone="success">{issuedNote}</Banner>}
            <div className="flex flex-wrap items-center gap-3">
              <Button icon={busy ? Loader2 : Award} disabled={busy || tplQ.loading || !!tplQ.error || !templates.length} onClick={issue}>
                {busy ? "Issuing…" : `Issue ${activeTitle}`}
              </Button>
              <span className="max-w-xs text-[11px] leading-snug text-slate-400">
                Issuing is restricted to School Admin, Registrar and Principal — every issue is audited with serial, actor and timestamp.
              </span>
            </div>
          </div>
          {/* Recently issued */}
          <div>
            <div className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Recently issued for this student</div>
            {recentQ.loading && !recentQ.data ? <LoadingSkeleton rows={2} /> : recentQ.error ? (
              <ErrorState message={recentQ.error} onRetry={recentQ.reload} />
            ) : !recent.length ? (
              <EmptyState icon={Award} title="No certificates yet"
                description="Issue a Study, Bonafide or Transfer certificate — it appears here with its serial number, verification link and a reprint option." />
            ) : (
              <DataTable rows={recent} columns={[
                { key: "serial_no", label: "Serial no", render: r => <span className="font-mono text-[11.5px] font-semibold text-lx-navy">{r.serial_no}</span> },
                { key: "type", label: "Type", render: r => CERT_TYPE_TITLES[r.type] || r.type },
                { key: "issued_at", label: "Issued", render: r => <span className="whitespace-nowrap">{fmtDate(r.issued_at)}</span> },
                { key: "issued_by", label: "By" },
                { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
                { key: "actions", label: "", className: "text-right", render: r => (
                  <Button size="sm" variant="outline" icon={Printer} onClick={() => reprint(r.id)}>Reprint</Button>) },
              ]} />
            )}
          </div>
        </div>
      </Panel>

      <DocPreview open={!!preview} onClose={() => setPreview(null)}
        title={preview ? `${CERT_TYPE_TITLES[preview.cert.type] || preview.cert.type} — ${safeJson<any>(preview.cert.merge_json)?.student_name || st?.name || ""}` : "Certificate"}
        meta={preview ? [`Serial ${preview.cert.serial_no}`, `Issued ${fmtDate(preview.cert.issued_at)}`] : []}
        pages={preview ? [<CertificateDocPage key="cert" cert={preview.cert} template={preview.template} />] : []}
        footerNote="The verification link below the certificate body lets anyone confirm this serial number against the school's records — no login needed." />
    </div>
  );
}

/** Printable certificate (PRF-03/W10). Verification link + serial instead of a
 *  QR image: the school's QR service is restricted to finance verification
 *  URLs, so certificate prints carry the verification URL as text. */
function CertificateDocPage({ cert, template }: { cert: any; template: any }) {
  const merge = safeJson<any>(cert.merge_json) || {};
  const title = template?.title || CERT_TYPE_TITLES[cert.type] || "Certificate";
  const verifyUrl = typeof window !== "undefined"
    ? `${window.location.origin}/verify/certificate/${cert.verify_token}`
    : `/verify/certificate/${cert.verify_token}`;
  const father = merge.father_name || "—";
  const mother = merge.mother_name || "";
  const parents = mother ? `${father} and ${mother}` : father;
  const b = (t: string) => <b className="font-bold">{t}</b>;

  const body = cert.type === "STUDY" ? (
    <p className="mt-8 text-[13px] leading-[2.1] text-[#172B55]">
      This is to certify that {b(merge.student_name || "—")}, Admission No. {b(merge.admission_no || "—")}, son/daughter of {parents},
      is/was a bona fide student of Class {b(merge.class || "—")} of this school for the academic year {b(merge.academic_year || "—")}.
      The student was admitted to this school on {b(fmtDate(merge.admission_date))} and the date of birth as per school records
      is {b(fmtDate(merge.dob))}.
    </p>
  ) : cert.type === "BONAFCIDE" ? (
    <p className="mt-8 text-[13px] leading-[2.1] text-[#172B55]">
      This is to certify that {b(merge.student_name || "—")}, Admission No. {b(merge.admission_no || "—")}, is a bona fide student of
      Class {b(merge.class || "—")} of this school for the academic year {b(merge.academic_year || "—")}. This certificate is
      issued on request for official records.
    </p>
  ) : (
    <p className="mt-8 text-[13px] leading-[2.1] text-[#172B55]">
      This is to certify that {b(merge.student_name || "—")}, Admission No. {b(merge.admission_no || "—")}, was a student of
      Class {b(merge.class || "—")} of this school during the academic year {b(merge.academic_year || "—")}. The student was
      admitted on {b(fmtDate(merge.admission_date))} and left the school on {b(merge.leaving_date ? fmtDate(merge.leaving_date) : "—")}.
      We wish the student every success in future endeavours.
    </p>
  );

  return (
    <DocPage>
      <DocLetterhead docTitle={title.toUpperCase()} docMeta={[`Serial No. ${cert.serial_no}`, `Date ${fmtDate(cert.issued_at)}`]} />
      <div className="mt-5 text-center">
        <div className="text-[16px] font-bold uppercase tracking-[0.2em] text-[#172B55]">{title}</div>
        <div className="mx-auto mt-2 h-[3px] w-44 rounded bg-[#3048B8]" />
      </div>
      {body}
      <div className="mt-6 grid grid-cols-2 gap-x-10">
        <DocKV k="Student name" v={merge.student_name || "—"} />
        <DocKV k="Admission no" v={merge.admission_no || "—"} />
        <DocKV k="Class" v={merge.class || "—"} />
        <DocKV k="Academic year" v={merge.academic_year || "—"} />
        {cert.type === "STUDY" ? <>
          <DocKV k="Date of birth" v={fmtDate(merge.dob)} />
          <DocKV k="Father's name" v={merge.father_name || "—"} />
          <div className="col-span-2"><DocKV k="Mother's name" v={merge.mother_name || "—"} /></div>
        </> : null}
        {cert.type === "TC" ? <>
          <DocKV k="Admission date" v={fmtDate(merge.admission_date)} />
          <DocKV k="Leaving date" v={merge.leaving_date ? fmtDate(merge.leaving_date) : "—"} />
        </> : null}
      </div>
      <div className="mt-6 flex items-center justify-between gap-4 rounded-xl border border-[#B9C8EA] bg-[#F6F8FE] px-4 py-3">
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-8 w-8 shrink-0 text-lx-primary" aria-hidden />
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-lx-primary">Verify this certificate</div>
            <div className="text-[10.5px] text-[#5B6B8C]">Scan or visit — public verification, no login needed:</div>
            <div className="break-all text-[11px] font-semibold text-[#172B55]">{verifyUrl}</div>
          </div>
        </div>
        <div className="shrink-0 text-right text-[9.5px] leading-relaxed text-[#5B6B8C]">
          Serial {cert.serial_no}<br />Status: {cert.status}<br />Issued by {cert.issued_by}
        </div>
      </div>
      <DocSignatures slots={[{ label: "Class Teacher" }, { label: "Principal" }]} note="Affix school seal" />
      <DocFooter note={`Serial ${cert.serial_no} · computer-generated certificate of Silver Oak High School — verify online with the link above.`} />
    </DocPage>
  );
}
