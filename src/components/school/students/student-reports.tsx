"use client";
import { NLOC } from "@/lib/school/locale";
// Student Complete Reports & Records — the student's whole journey, grade by grade:
// score cards (with class rank), fee records, attendance reports, behaviour &
// achievements for EVERY grade the student has been in, plus the current-year
// timetable, a growth story chart and the one-click printable Journey Dossier.
import * as React from "react";
import { ClipboardList, CalendarCheck, Award, Printer, TrendingUp, BookOpen, ShieldAlert, Sparkles, ChevronRight, FileText, X } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { Panel, Button, StatusChip, EmptyState, useApi, LoadingSkeleton, KpiCard } from "../shared";
import { api, INR } from "@/lib/school/api";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { DocPage, DocPreview, DocKV } from "../doc-preview";

type Any = Record<string, any>;

/* ---------- Growth story: dual-line SVG (attendance % + academic %) ---------- */
function GrowthChart({ growth }: { growth: Any[] }) {
  const pts = growth.filter(g => g.attendance_rate != null || g.academic_percent != null);
  if (pts.length < 2) return null;
  const W = 640, H = 190, pad = 34;
  const x = (i: number) => pad + (i * (W - pad * 2)) / (pts.length - 1);
  const y = (v: number) => H - 26 - (v / 100) * (H - 58);
  const line = (key: string) => pts.map((p, i) => `${x(i)},${y(p[key] ?? 0)}`).join(" ");
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[190px] w-full min-w-[560px]" role="img" aria-label="Growth story chart">
        {[0, 25, 50, 75, 100].map(v => (
          <g key={v}>
            <line x1={pad} y1={y(v)} x2={W - pad} y2={y(v)} stroke="#E3E9F4" strokeWidth={v === 0 ? 1.2 : 0.7} strokeDasharray={v === 0 ? "none" : "3 3"} />
            <text x={pad - 6} y={y(v) + 3} textAnchor="end" className="fill-slate-400" style={{ fontSize: 8.5 }}>{v}%</text>
          </g>
        ))}
        <polyline points={line("attendance_rate")} fill="none" stroke="#18A957" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        <polyline points={line("academic_percent")} fill="none" stroke="#3048B8" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        {pts.map((p, i) => (
          <g key={i}>
            {p.attendance_rate != null && <circle cx={x(i)} cy={y(p.attendance_rate)} r="3.2" fill="#fff" stroke="#18A957" strokeWidth="1.8" />}
            {p.academic_percent != null && <circle cx={x(i)} cy={y(p.academic_percent)} r="3.2" fill="#fff" stroke="#3048B8" strokeWidth="1.8" />}
            <text x={x(i)} y={H - 10} textAnchor="middle" className="fill-slate-500" style={{ fontSize: 9, fontWeight: 600 }}>{p.grade}</text>
          </g>
        ))}
      </svg>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-4 text-[11px]">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#18A957]" />Attendance %</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#3048B8]" />Academic %</span>
      </div>
    </div>
  );
}

/* ---------- Weekly timetable grid ---------- */
const DAY_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export function WeeklyTimetableGrid({ timetable, compact }: { timetable: Any; compact?: boolean }) {
  if (!timetable?.slots?.length) return <EmptyState icon={CalendarCheck} title="No timetable published for this section" />;
  const days = DAY_ORDER.filter(d => timetable.days.includes(d));
  const cell = (day: string, period: number) => timetable.slots.find((s: Any) => s.day === day && Number(s.period) === period);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[540px] border-collapse text-[11px]">
        <thead>
          <tr>
            <th className="border border-lx-border bg-lx-soft px-2 py-1.5 text-left font-semibold text-lx-navy">Period</th>
            {days.map(d => <th key={d} className="border border-lx-border bg-lx-soft px-2 py-1.5 font-semibold text-lx-navy">{d.slice(0, 3)}</th>)}
          </tr>
        </thead>
        <tbody>
          {timetable.periods.map((p: number) => (
            <tr key={p}>
              <td className="border border-lx-border bg-lx-soft/60 px-2 py-1 text-center font-bold text-lx-navy">{p}</td>
              {days.map(d => {
                const s = cell(d, p);
                return (
                  <td key={d} className={cn("border border-lx-border px-2 py-1 align-top", s ? "bg-white" : "bg-slate-50/50")}>
                    {s ? <span><b className="text-lx-navy">{s.subject}</b>{!compact && <span className="block text-[9.5px] text-slate-400">{s.start_time}–{s.end_time}{s.teacher ? ` · ${s.teacher}` : ""}</span>}</span> : <span className="text-slate-300">—</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- One report card (per exam) ---------- */
function ScoreCardReport({ sc, onPrint }: { sc: Any; onPrint: (sc: Any) => void }) {
  return (
    <div className="rounded-xl border border-lx-border bg-white p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-[13px] font-bold text-lx-navy">{sc.exam}</div>
          <div className="mt-0.5 text-[11px] text-slate-400">{sc.term} · {sc.exam_date}{sc.published ? "" : " · draft"}</div>
        </div>
        <div className="flex items-center gap-2">
          {sc.percent != null && (
            <span className={cn("rounded-lg px-2.5 py-1 text-[13px] font-bold",
              sc.percent >= 75 ? "bg-emerald-50 text-emerald-700" : sc.percent >= 60 ? "bg-blue-50 text-lx-primary" : sc.percent >= 45 ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-600")}>
              {sc.percent}%
            </span>
          )}
          <Button size="sm" variant="ghost" icon={Printer} onClick={() => onPrint(sc)}>Print</Button>
        </div>
      </div>
      <table className="mt-2.5 w-full text-[11.5px]">
        <thead>
          <tr className="border-b border-lx-border text-left text-[10px] uppercase tracking-wide text-slate-400">
            <th className="py-1">Subject</th><th className="py-1 text-right">Score</th><th className="py-1 text-right">Grade</th>
          </tr>
        </thead>
        <tbody>
          {sc.subjects.map((s: Any) => (
            <tr key={s.subject_id} className="border-b border-lx-border/40 last:border-0">
              <td className="py-1 font-medium text-lx-navy">{s.subject}</td>
              <td className="py-1 text-right text-lx-ink">{s.score}/{s.max_score}</td>
              <td className="py-1 text-right"><StatusChip status={s.grade} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
        {sc.rank != null && <span>Class rank <b className="text-lx-navy">#{sc.rank}</b> of {sc.class_size}</span>}
        {sc.class_avg != null && <span>Class average <b className="text-lx-navy">{sc.class_avg}%</b></span>}
        {sc.best && <span>Best: <b className="text-lx-navy">{sc.best}</b></span>}
        {sc.focus && <span>Focus: <b className="text-lx-navy">{sc.focus}</b></span>}
      </div>
    </div>
  );
}

/* ---------- Journey Dossier (printable, multi-page) — the wow ---------- */
function JourneyDossier({ open, onClose, data }: { open: boolean; onClose: () => void; data: Any }) {
  const st = data.student;
  const journey = data.journey || [];
  const totalInvoiced = journey.reduce((a, j) => a + (j.fees?.invoiced || 0), 0);
  const totalPaid = journey.reduce((a, j) => a + (j.fees?.paid || 0), 0);
  const totalOutstanding = journey.reduce((a, j) => a + (j.fees?.outstanding || 0), 0);
  const totalPoints = journey.reduce((a, j) => a + (j.behaviour?.points || 0), 0);
  const totalIncidents = journey.reduce((a, j) => a + (j.behaviour?.incidents || 0), 0);
  const totalCommendations = journey.reduce((a, j) => a + (j.behaviour?.commendations?.length || 0), 0);
  return (
    <DocPreview open={open} onClose={onClose} title="Student Journey Dossier"
      meta={[st.name, st.admission_no, `${journey[journey.length - 1]?.grade || ""} → ${st.grade}`]}
      footerNote="Generated by LearnX · Silver Oak High School — consolidated from attendance, marks, fees and behaviour records."
      pages={[
        <DocPage key="cover">
          <div className="flex items-start justify-between border-b-2 border-[#1D2C83] pb-4">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#3048B8]">Silver Oak High School</div>
              <div className="mt-1 text-[24px] font-black leading-tight text-[#172B55]">Student Journey Dossier</div>
              <div className="mt-0.5 text-[12px] text-slate-500">Complete all-grade report — every record the school holds</div>
            </div>
            <div className="text-right text-[11px] text-slate-500">
              <div className="font-bold text-[#172B55]">{st.name}</div>
              <div>{st.admission_no}</div>
              <div>{st.grade} · Section {st.section}</div>
              <div>Class teacher: {st.class_teacher || "—"}</div>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-x-10 gap-y-1">
            <DocKV k="Admission No." v={st.admission_no} />
            <DocKV k="Enrolled since" v={st.admission_date || "—"} />
            <DocKV k="Current class" v={`${st.grade} · Section ${st.section}`} />
            <DocKV k="Journey covered" v={`${journey[journey.length - 1]?.grade || "—"} → ${st.grade} (${journey.length} year${journey.length === 1 ? "" : "s"})`} />
            <DocKV k="Fees invoiced (all years)" v={INR(totalInvoiced)} />
            <DocKV k="Fees paid (all years)" v={INR(totalPaid)} />
            <DocKV k="Outstanding balance" v={<b className={totalOutstanding > 0 ? "text-red-600" : "text-emerald-700"}>{INR(totalOutstanding)}</b>} />
            <DocKV k="House points earned" v={`${totalPoints} (${totalCommendations} commendation${totalCommendations === 1 ? "" : "s"})`} />
            <DocKV k="Discipline incidents" v={String(totalIncidents)} />
            <DocKV k="Report generated" v={new Date().toLocaleString(NLOC())} />
          </div>
          <div className="mt-6">
            <div className="mb-2 text-[12px] font-bold uppercase tracking-wide text-[#172B55]">Journey at a glance</div>
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-[#EDF3FF] text-left text-[10px] uppercase tracking-wide text-[#3048B8]">
                  <th className="border border-slate-200 px-2 py-1.5">Academic Year</th>
                  <th className="border border-slate-200 px-2 py-1.5">Grade</th>
                  <th className="border border-slate-200 px-2 py-1.5">Academic %</th>
                  <th className="border border-slate-200 px-2 py-1.5">Attendance</th>
                  <th className="border border-slate-200 px-2 py-1.5">Fees</th>
                  <th className="border border-slate-200 px-2 py-1.5">Behaviour</th>
                </tr>
              </thead>
              <tbody>
                {journey.map((j: Any) => (
                  <tr key={j.academic_year_id} className="odd:bg-slate-50/50">
                    <td className="border border-slate-200 px-2 py-1.5 font-semibold text-[#172B55]">{j.academic_year}</td>
                    <td className="border border-slate-200 px-2 py-1.5">{j.grade}{j.is_current ? " (current)" : ""}</td>
                    <td className="border border-slate-200 px-2 py-1.5">{j.academic_percent != null ? `${j.academic_percent}%` : "—"}</td>
                    <td className="border border-slate-200 px-2 py-1.5">{j.attendance ? `${j.attendance.rate}%` : "—"}</td>
                    <td className="border border-slate-200 px-2 py-1.5">{j.fees ? `${INR(j.fees.invoiced)}${j.fees.outstanding > 0 ? ` · ${INR(j.fees.outstanding)} due` : " · clear"}` : "—"}</td>
                    <td className="border border-slate-200 px-2 py-1.5">{(j.behaviour?.incidents || 0) > 0 ? `${j.behaviour.incidents} incident(s)` : "Clean"}{j.behaviour?.points ? ` · +${j.behaviour.points} pts` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DocPage>,
        ...journey.filter((j: Any) => j.score_cards?.length || j.attendance || j.fees).map((j: Any, idx: number) => (
          <DocPage key={`yr-${j.academic_year_id}`}>
            <div className="flex items-center justify-between border-b border-slate-300 pb-2">
              <div className="text-[15px] font-black text-[#172B55]">{j.grade} · {j.academic_year}</div>
              <div className="text-[10px] text-slate-400">{st.name} · {st.admission_no} · page {idx + 2}</div>
            </div>
            {j.score_cards?.length ? (
              <>
                <div className="mt-3 mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#3048B8]">Score cards</div>
                {j.score_cards.map((sc: Any) => (
                  <div key={sc.exam_id} className="mb-3">
                    <div className="mb-1 flex items-baseline justify-between">
                      <span className="text-[12px] font-bold text-[#172B55]">{sc.exam}</span>
                      <span className="text-[11px] text-slate-500">{sc.percent}% {sc.rank ? `· Rank #${sc.rank}/${sc.class_size}` : ""} {sc.class_avg != null ? `· class avg ${sc.class_avg}%` : ""}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-x-3 gap-y-0.5 sm:grid-cols-4">
                      {sc.subjects.map((s: Any) => (
                        <div key={s.subject_id} className="flex justify-between border-b border-slate-100 py-0.5 text-[10.5px]">
                          <span className="text-slate-600">{s.subject}</span>
                          <span className="font-semibold text-[#172B55]">{s.score}/{s.max_score} · {s.grade}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </>
            ) : null}
            <div className="mt-3 grid grid-cols-2 gap-x-8">
              <div>
                <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#3048B8]">Attendance</div>
                {j.attendance ? (
                  <div className="space-y-0.5">
                    <DocKV k="Rate" v={`${j.attendance.rate}%`} />
                    <DocKV k="Present / Total" v={`${j.attendance.present} / ${j.attendance.total}`} />
                    <DocKV k="Absent" v={String(j.attendance.absent)} />
                    <DocKV k="Late" v={String(j.attendance.late)} />
                  </div>
                ) : <div className="text-[11px] text-slate-400">No register for this year</div>}
              </div>
              <div>
                <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#3048B8]">Fees & behaviour</div>
                <div className="space-y-0.5">
                  <DocKV k="Invoiced" v={j.fees ? INR(j.fees.invoiced) : "—"} />
                  <DocKV k="Paid" v={j.fees ? INR(j.fees.paid) : "—"} />
                  <DocKV k="Outstanding" v={j.fees ? INR(j.fees.outstanding) : "—"} />
                  <DocKV k="Incidents / notes" v={`${j.behaviour?.incidents || 0} / ${j.behaviour?.notes || 0}`} />
                  <DocKV k="House points" v={`+${j.behaviour?.points || 0}`} />
                </div>
              </div>
            </div>
          </DocPage>
        )),
      ]} />
  );
}

/* ---------- Main section ---------- */
export function StudentCompleteReports({ id, name }: { id: number; name?: string }) {
  const { data, loading, error, reload } = useApi<Any>(`/api/students/${id}/all-reports`);
  const [gradeIdx, setGradeIdx] = React.useState(0);
  const [dossier, setDossier] = React.useState(false);
  const [scoreCardPrint, setScoreCardPrint] = React.useState<Any | null>(null);

  if (loading && !data) return <LoadingSkeleton rows={5} />;
  if (error) return <Panel title="Complete Reports & Records"><EmptyState icon={ClipboardList} title="Could not load reports" description={error} /></Panel>;
  if (!data) return null;

  const journey: Any[] = data.journey || [];
  if (!journey.length) return null;
  const sel = journey[Math.min(gradeIdx, journey.length - 1)];
  const hasHistory = journey.some(j => j.score_cards?.length || j.attendance || j.fees);

  return (
    <Panel
      title="Complete Reports & Records"
      subtitle={`The whole journey — every grade, every report${data.student?.class_teacher ? ` · class teacher ${data.student.class_teacher}` : ""}`}
      actions={<Button size="sm" variant="primary" icon={Sparkles} onClick={() => setDossier(true)}>Print Journey Dossier</Button>}
    >
      {!hasHistory && <EmptyState icon={ClipboardList} title="No historical records yet" description="Reports appear here as the student moves through grades." />}
      {hasHistory && (
        <>
          {/* growth strip */}
          <div className="rounded-xl border border-lx-border bg-gradient-to-r from-lx-soft/70 to-white p-3">
            <div className="mb-1 flex items-center gap-2 text-[12px] font-semibold text-lx-navy"><TrendingUp className="h-4 w-4 text-lx-primary" />Growth story — attendance & academics across years</div>
            <GrowthChart growth={data.growth || []} />
          </div>

          {/* grade stepper */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {[...journey].reverse().map((j, i) => {
              const idx = journey.length - 1 - i;
              return (
                <React.Fragment key={j.academic_year_id}>
                  {i > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-300" />}
                  <button onClick={() => setGradeIdx(idx)}
                    className={cn("rounded-lg border px-3 py-1.5 text-left transition-all",
                      idx === gradeIdx ? "border-lx-primary bg-lx-primary text-white shadow-sm" : "border-lx-border bg-white text-lx-navy hover:border-[#B9C8EA] hover:bg-lx-soft/50")}>
                    <span className="block text-[12.5px] font-bold leading-tight">{j.grade}</span>
                    <span className={cn("block text-[10px]", idx === gradeIdx ? "text-white/75" : "text-slate-400")}>{j.academic_year}{j.is_current ? " · current" : ""}</span>
                  </button>
                </React.Fragment>
              );
            })}
          </div>

          {/* selected grade summary */}
          <div className="mt-3 grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard label="Academic %" value={sel.academic_percent != null ? `${sel.academic_percent}%` : "—"} icon={BookOpen} tone="bg-violet-50 text-lx-ai"
              context={sel.score_cards?.length ? `${sel.score_cards.length} exam(s) this year` : "No exams on record"} />
            <KpiCard label="Attendance" value={sel.attendance ? `${sel.attendance.rate}%` : "—"} icon={CalendarCheck} tone="bg-emerald-50 text-lx-positive"
              context={sel.attendance ? `${sel.attendance.present} present / ${sel.attendance.total} · ${sel.attendance.absent} absent · ${sel.attendance.late} late` : "No register"} />
            <KpiCard label="Fees (this year)" value={sel.fees ? INR(sel.fees.invoiced) : "—"} icon={IndianRupee} tone="bg-amber-50 text-lx-attention"
              context={sel.fees ? (sel.fees.outstanding > 0 ? `${INR(sel.fees.outstanding)} outstanding` : "Fully paid") : "No invoices"} />
            <KpiCard label="Behaviour" value={sel.behaviour ? `${sel.behaviour.incidents} incident${sel.behaviour.incidents === 1 ? "" : "s"}` : "—"} icon={ShieldAlert} tone="bg-red-50 text-red-600"
              context={sel.behaviour ? `+${sel.behaviour.points} house points · ${sel.behaviour.commendations.length} commendation(s)` : ""} />
          </div>

          {/* report sections for the selected grade */}
          <div className="mt-4 grid gap-3.5 lg:grid-cols-2">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-[12.5px] font-bold text-lx-navy"><BookOpen className="h-4 w-4 text-lx-primary" />Score Card Reports</div>
              {sel.score_cards?.length
                ? sel.score_cards.map((sc: Any) => <ScoreCardReport key={sc.exam_id} sc={sc} onPrint={setScoreCardPrint} />)
                : <EmptyState icon={BookOpen} title={`No exam records for ${sel.grade}`} description="Score cards appear once marks are published for this year." />}
            </div>
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-[12.5px] font-bold text-lx-navy"><IndianRupee className="h-4 w-4 text-lx-primary" />Fee Records</div>
              {sel.fees ? (
                <div className="rounded-xl border border-lx-border bg-white p-3.5">
                  <table className="w-full text-[11.5px]">
                    <thead>
                      <tr className="border-b border-lx-border text-left text-[10px] uppercase tracking-wide text-slate-400">
                        <th className="py-1">Invoice</th><th className="py-1">Term</th><th className="py-1 text-right">Amount</th><th className="py-1 text-right">Balance</th><th className="py-1 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sel.fees.invoices.map((inv: Any) => (
                        <tr key={inv.invoice_no} className="border-b border-lx-border/40 last:border-0">
                          <td className="py-1 font-medium text-lx-navy">{inv.invoice_no}<span className="block text-[10px] text-slate-400">due {inv.due_date}</span></td>
                          <td className="py-1 text-lx-ink">{inv.term}</td>
                          <td className="py-1 text-right text-lx-ink">{INR(inv.net_amount)}</td>
                          <td className={cn("py-1 text-right font-semibold", inv.balance > 0 ? "text-red-600" : "text-lx-positive")}>{INR(inv.balance)}</td>
                          <td className="py-1 text-right"><StatusChip status={inv.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[11px]">
                    <div className="rounded-lg bg-lx-soft/60 px-2 py-1.5"><div className="text-slate-400">Invoiced</div><b className="text-lx-navy">{INR(sel.fees.invoiced)}</b></div>
                    <div className="rounded-lg bg-lx-soft/60 px-2 py-1.5"><div className="text-slate-400">Paid</div><b className="text-lx-positive">{INR(sel.fees.paid)}</b></div>
                    <div className="rounded-lg bg-lx-soft/60 px-2 py-1.5"><div className="text-slate-400">Outstanding</div><b className={sel.fees.outstanding > 0 ? "text-red-600" : "text-lx-positive"}>{INR(sel.fees.outstanding)}</b></div>
                  </div>
                </div>
              ) : <EmptyState icon={IndianRupee} title={`No fee records for ${sel.grade}`} />}

              <div className="flex items-center gap-2 text-[12.5px] font-bold text-lx-navy"><CalendarCheck className="h-4 w-4 text-lx-primary" />Attendance Report</div>
              {sel.attendance ? (
                <div className="rounded-xl border border-lx-border bg-white p-3.5">
                  <div className="grid grid-cols-5 gap-2 text-center">
                    {[["Rate", `${sel.attendance.rate}%`, "text-lx-positive"], ["Present", sel.attendance.present, "text-lx-navy"], ["Absent", sel.attendance.absent, "text-red-600"], ["Late", sel.attendance.late, "text-amber-600"], ["Half-day", sel.attendance.half_day, "text-slate-600"]].map(([l, v, c]) => (
                      <div key={l as string} className="rounded-lg bg-lx-soft/60 px-1.5 py-2">
                        <div className="text-[9.5px] uppercase tracking-wide text-slate-400">{l}</div>
                        <div className={cn("text-[14px] font-bold", c as string)}>{v}</div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 text-[11px] text-slate-500">Register: {sel.attendance.total} marked day(s) in {sel.academic_year}.</div>
                </div>
              ) : <EmptyState icon={CalendarCheck} title={`No attendance register for ${sel.grade}`} />}

              <div className="flex items-center gap-2 text-[12.5px] font-bold text-lx-navy"><Award className="h-4 w-4 text-lx-primary" />Behaviour & Achievements</div>
              <div className="rounded-xl border border-lx-border bg-white p-3.5">
                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="rounded-full bg-red-50 px-2.5 py-1 font-semibold text-red-600">{sel.behaviour?.incidents || 0} incidents</span>
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-700">{sel.behaviour?.notes || 0} notes / uniform checks</span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-lx-positive">+{sel.behaviour?.points || 0} house points</span>
                </div>
                {sel.behaviour?.commendations?.length ? (
                  <div className="mt-2 space-y-1">
                    {sel.behaviour.commendations.map((c: Any) => (
                      <div key={c.id} className="flex items-center justify-between rounded-lg border border-lx-border px-2.5 py-1.5 text-[11.5px]">
                        <span><b className="text-lx-navy">+{c.points} · {c.category}</b>{c.badge_title ? <span className="text-slate-500"> · badge “{c.badge_title}”</span> : null}</span>
                        <span className="text-[10.5px] text-slate-400">{c.created_at?.slice(0, 10)}</span>
                      </div>
                    ))}
                  </div>
                ) : <div className="mt-2 text-[11px] text-slate-400">No commendations this year.</div>}
              </div>
            </div>
          </div>

          {/* timetable for the current academic year */}
          <div className="mt-4">
            <div className="mb-2 flex items-center gap-2 text-[12.5px] font-bold text-lx-navy"><CalendarCheck className="h-4 w-4 text-lx-primary" />Timetable — {journey[0]?.academic_year} ({journey[0]?.grade} · Section {data.student?.section})</div>
            <div className="rounded-xl border border-lx-border bg-white p-3"><WeeklyTimetableGrid timetable={data.timetable} /></div>
          </div>
        </>
      )}

      {dossier && <JourneyDossier open={dossier} onClose={() => setDossier(false)} data={data} />}
      {scoreCardPrint && (
        <DocPreview open onClose={() => setScoreCardPrint(null)} title="Score Card"
          meta={[data.student?.name, data.student?.admission_no, `${sel.grade} · ${sel.academic_year}`]}
          footerNote="Generated by LearnX · Silver Oak High School"
          pages={[
            <DocPage key="sc">
              <div className="flex items-start justify-between border-b-2 border-[#1D2C83] pb-4">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#3048B8]">Silver Oak High School</div>
                  <div className="mt-1 text-[22px] font-black text-[#172B55]">Score Card — {scoreCardPrint.exam}</div>
                  <div className="mt-0.5 text-[12px] text-slate-500">{sel.grade} · {sel.academic_year} · {scoreCardPrint.exam_date}</div>
                </div>
                <div className="text-right text-[11px] text-slate-500">
                  <div className="font-bold text-[#172B55]">{data.student?.name}</div>
                  <div>{data.student?.admission_no}</div>
                  <div>Section {data.student?.section}</div>
                </div>
              </div>
              <div className="mt-5">
                <table className="w-full border-collapse text-[12px]">
                  <thead>
                    <tr className="bg-[#EDF3FF] text-left text-[10.5px] uppercase tracking-wide text-[#3048B8]">
                      <th className="border border-slate-200 px-2.5 py-2">Subject</th>
                      <th className="border border-slate-200 px-2.5 py-2 text-right">Max</th>
                      <th className="border border-slate-200 px-2.5 py-2 text-right">Score</th>
                      <th className="border border-slate-200 px-2.5 py-2 text-right">Grade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scoreCardPrint.subjects.map((s: Any) => (
                      <tr key={s.subject_id} className="odd:bg-slate-50/50">
                        <td className="border border-slate-200 px-2.5 py-1.5 font-semibold text-[#172B55]">{s.subject}</td>
                        <td className="border border-slate-200 px-2.5 py-1.5 text-right">{s.max_score}</td>
                        <td className="border border-slate-200 px-2.5 py-1.5 text-right font-bold">{s.score}</td>
                        <td className="border border-slate-200 px-2.5 py-1.5 text-right">{s.grade}</td>
                      </tr>
                    ))}
                    <tr className="bg-[#EDF3FF] font-bold text-[#172B55]">
                      <td className="border border-slate-200 px-2.5 py-2">Total</td>
                      <td className="border border-slate-200 px-2.5 py-2 text-right">{scoreCardPrint.subjects.reduce((a: number, s: Any) => a + s.max_score, 0)}</td>
                      <td className="border border-slate-200 px-2.5 py-2 text-right">{scoreCardPrint.subjects.reduce((a: number, s: Any) => a + s.score, 0)}</td>
                      <td className="border border-slate-200 px-2.5 py-2 text-right">{scoreCardPrint.percent}%</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-3 text-[11.5px]">
                <div className="rounded-lg border border-slate-200 px-3 py-2"><div className="text-[10px] uppercase text-slate-400">Percentage</div><b className="text-[#172B55]">{scoreCardPrint.percent}%</b></div>
                <div className="rounded-lg border border-slate-200 px-3 py-2"><div className="text-[10px] uppercase text-slate-400">Class rank</div><b className="text-[#172B55]">{scoreCardPrint.rank ? `#${scoreCardPrint.rank} of ${scoreCardPrint.class_size}` : "—"}</b></div>
                <div className="rounded-lg border border-slate-200 px-3 py-2"><div className="text-[10px] uppercase text-slate-400">Class average</div><b className="text-[#172B55]">{scoreCardPrint.class_avg ?? "—"}%</b></div>
              </div>
            </DocPage>,
          ]} />
      )}
    </Panel>
  );
}
