"use client";
// AI Brief — Student_Directory_Student360_Architecture.pdf §10 + §14.
// Communication-side generation screen: student selector → "Building the brief from
// attendance, marks, fees and health records…" → "AI brief ready" toast → return
// to the selected student's profile. Deterministic, permission-aware, source-grounded.
import * as React from "react";
import { Sparkles, Search, Loader2, Check, ShieldCheck, Database, FileCheck, ArrowRight, BrainCircuit } from "lucide-react";
import { Panel, Button, StatusChip, EmptyState, Banner } from "../shared";
import { api, apiWithReconnect } from "@/lib/school/api";
import { toast } from "@/hooks/use-toast";
import { useApp } from "@/lib/school/store";
import { Hero } from "../shared";

const STAGES = [
  { icon: ShieldCheck, label: "Authorizing requester & school scope" },
  { icon: Database, label: "Retrieving attendance, marks, fees & permitted health" },
  { icon: BrainCircuit, label: "Composing factual sections with source dates" },
  { icon: FileCheck, label: "Validating output — no unsupported claims" },
];

export function StudentBriefView({ prefillId }: { prefillId?: number }) {
  const navigate = useApp(s => s.navigate);
  const user = useApp(s => s.user);
  const [q, setQ] = React.useState("");
  const [results, setResults] = React.useState<any[]>([]);
  const [student, setStudent] = React.useState<any | null>(null);
  const [stage, setStage] = React.useState(-1); // -1 idle, 0..3 building, 4 ready
  const [brief, setBrief] = React.useState<any | null>(null);
  const [reconnecting, setReconnecting] = React.useState(false);

  // student search
  React.useEffect(() => {
    let live = true;
    if (q.trim().length >= 2) {
      const t = setTimeout(() => api<any>(`/api/students?search=${encodeURIComponent(q)}&limit=8&status=Active`)
        .then(r => { if (live) setResults(r.students || []); }).catch(() => { }), 250);
      return () => { live = false; clearTimeout(t); };
    }
    setResults([]);
    return () => { live = false; };
  }, [q]);

  const generate = React.useCallback(async (s: any) => {
    setStudent(s); setBrief(null); setStage(0); setReconnecting(false);
    try {
      // staged progress — mirrors the authorize → retrieve → compose → validate flow
      const timers = [1, 2, 3].map(i => setTimeout(() => setStage(i), 550 * i));
      const r = await apiWithReconnect<any>(`/api/ai/student-brief/${s.id}`, {
        method: "POST", body: JSON.stringify({ actor_id: user?.id, actor_name: user?.name }),
      }, setReconnecting);
      timers.forEach(clearTimeout);
      if (r.ok === false) throw new Error(r.error);
      setStage(4); setBrief(r.brief);
      toast({ title: "AI brief ready", description: `${s.name} — saved to the student profile and audit log.` });
      setTimeout(() => navigate("students", "profile", { id: s.id }, ["Student Directory", s.name]), 1800);
    } catch (e: any) {
      setStage(-1);
      toast({ title: "Brief generation failed", description: e.message });
    }
  }, [navigate, user]);

  // prefill: auto-generate on arrival from a profile quick action
  React.useEffect(() => {
    if (prefillId && !student && stage === -1) {
      api<any>(`/api/students/${prefillId}`).then(r => {
        if (r.student && stage === -1 && !student) {
          setStudent({ id: r.student.id, name: r.student.name || `${r.student.first_name} ${r.student.last_name || ""}`, admission_no: r.student.admission_no, grade: r.student.grade, section: r.student.section });
          generate({ id: r.student.id, name: r.student.name || `${r.student.first_name} ${r.student.last_name || ""}` });
        }
      }).catch(() => { });
    }
  }, [prefillId]);

  const building = stage >= 0 && stage < 4;
  return (
    <div className="space-y-4">
      <Hero title="AI Brief" subtitle="Student briefing from attendance, marks, fees & health records" icon={Sparkles} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Select student" subtitle="Search by name or admission number">
          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search students…" aria-label="Search students"
                className="h-9 w-full rounded-lg border border-lx-border bg-white pl-8 pr-3 text-[12.5px] text-lx-navy shadow-sm placeholder:text-slate-400 focus:border-lx-primary focus:outline-none" />
            </div>
            <div className="max-h-[300px] space-y-1.5 overflow-y-auto lx-scroll">
              {results.map(s => (
                <button key={s.id} onClick={() => generate(s)}
                  className="flex w-full items-center justify-between rounded-xl border border-lx-border px-3 py-2 text-left text-[12.5px] hover:border-[#B9C8EA] hover:bg-lx-soft">
                  <span className="min-w-0"><b className="text-lx-navy">{s.name}</b>
                    <span className="block text-[11px] text-slate-500">{s.admission_no} · {s.grade} · {s.section}</span></span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-lx-primary" />
                </button>
              ))}
              {q.length >= 2 && !results.length && <EmptyState title="No students match" />}
            </div>
          </div>
        </Panel>

        <Panel title="Brief status" subtitle={student ? `${student.name}${student.admission_no ? ` · ${student.admission_no}` : ""}` : "Waiting for a student"}
          actions={student && !building ? <StatusChip status="AI brief ready" /> : null}>
          {reconnecting && (
            <Banner tone="warn" title="Reconnecting to the school database…">
              The brief will generate automatically the moment the connection returns — no need to re-enter anything.
            </Banner>
          )}
          {!student ? (
            <EmptyState icon={Sparkles} title="No student selected"
              description="Pick a student to build a staff brief. Facts carry source dates, missing data is labelled, and suggestions stay separated from facts — the brief never diagnoses or decides." />
          ) : building ? (
            <div className="space-y-3 py-2">
              <div className="flex items-center gap-2 text-[13px] font-medium text-lx-navy">
                <Loader2 className="h-4 w-4 animate-spin text-lx-ai" />
                Building the brief from attendance, marks, fees and health records…
              </div>
              <div className="space-y-2">
                {STAGES.map((s, i) => (
                  <div key={i} className="flex items-center gap-2.5 text-[12.5px]">
                    <span className={`flex h-6 w-6 items-center justify-center rounded-full border ${i < stage ? "border-emerald-200 bg-emerald-50 text-[#18A957]" : i === stage ? "border-violet-200 bg-violet-50 text-lx-ai" : "border-lx-border bg-white text-slate-400"}`}>
                      {i < stage ? <Check className="h-3.5 w-3.5" /> : <s.icon className="h-3.5 w-3.5" />}
                    </span>
                    <span className={i <= stage ? "text-lx-navy" : "text-slate-400"}>{s.label}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 text-[12.5px] leading-relaxed">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#18A957]"><Check className="h-4 w-4" />AI brief ready — returning to {student.name}&apos;s profile…</div>
              {brief && <>
                <p className="text-lx-ink">{brief.overview}</p>
                <div className="rounded-lg border border-lx-border bg-lx-soft/50 px-3 py-2 text-lx-navy">{brief.attendance?.fact}</div>
                <div className="rounded-lg border border-lx-border bg-lx-soft/50 px-3 py-2 text-lx-navy">{brief.academic?.fact}</div>
                <div className="rounded-lg border border-lx-border bg-lx-soft/50 px-3 py-2 text-lx-navy">{brief.fees?.fact}</div>
                <Button size="sm" variant="outline" onClick={() => navigate("students", "profile", { id: student.id }, ["Student Directory", student.name])}>Open student profile now →</Button>
              </>}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
