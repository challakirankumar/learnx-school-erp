"use client";
import { DLOC } from "@/lib/school/locale";
// Universal document share dialog (LearnX-Lesson-Plan-Architecture §17): share any
// generated document — lesson plan, question paper, worksheet, timetable — with any
// teacher or student. Search by name, filter by grade / subject / role, or pick
// grade+subject to list exactly that grade's subject teachers. Multi-select, then share:
//   • Teachers & staff → in-app notification with a deep link that opens the document.
//   • Students → routed to their guardian via the consent-aware communication log
//     (WhatsApp tab previews the SMS text; Email tab previews the email).
// WhatsApp / Email channel tabs show a live preview of the message exactly as the
// recipient will see it — title, curriculum context and a view link (per the spec).
import * as React from "react";
import { Modal, Button, SearchInput, Select, inputCls, Field } from "./shared";
import { useApp } from "@/lib/school/store";
import { api } from "@/lib/school/api";
import { Users, GraduationCap, Send, Check, X, Loader2, Mail, MessageSquare, Search, Sparkles, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";

export type ShareTarget = { kind: "user" | "student"; id?: number; student_id?: number; name: string; role?: string; ctx?: string; code?: string; reachable?: boolean; phone?: string; guardian_email?: string; guardian?: string };
export type ShareContext = { board?: string; grade?: string; subject?: string; chapter?: string; periods?: number; periodMinutes?: number; summary?: string };

export function ShareDialog({ open, onClose, docTitle, docSubtitle, docKind = "lesson_plan", refId, module = "academics", view = "lesson-plan", params, context }:
  {
    open: boolean; onClose: () => void; docTitle: string; docSubtitle?: string; docKind?: string; refId?: number;
    module?: string; view?: string; params?: Record<string, any>; context?: ShareContext;
  }) {
  const [q, setQ] = React.useState("");
  const [role, setRole] = React.useState("");
  const [gradeId, setGradeId] = React.useState("");
  const [subjectId, setSubjectId] = React.useState("");
  const [channel, setChannel] = React.useState<"WhatsApp" | "Email">("WhatsApp");
  const [data, setData] = React.useState<{ users: ShareTarget[]; students: ShareTarget[] } | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [selected, setSelected] = React.useState<Map<string, ShareTarget>>(new Map());
  const [result, setResult] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  const [gradesList, setGradesList] = React.useState<any[]>([]);
  const [subjectsList, setSubjectsList] = React.useState<any[]>([]);

  React.useEffect(() => {
    if (!open) return;
    api<any>("/api/academics/grades").then(g => setGradesList(g?.grades || [])).catch(() => { });
  }, [open]);

  React.useEffect(() => {
    setSubjectsList([]);
    if (!open || !gradeId) return;
    api<any>("/api/academics/sections").then(s => {
      const sec = (s?.sections || []).find((x: any) => String(x.grade_id) === String(gradeId));
      if (sec) void api<any>(`/api/academics/sections/${sec.id}`).then(d => setSubjectsList(d?.subjects || []));
    }).catch(() => { });
  }, [open, gradeId]);

  // reset on open
  React.useEffect(() => {
    if (open) { setQ(""); setRole(""); setGradeId(""); setSubjectId(""); setSelected(new Map()); setResult(null); setChannel("WhatsApp"); }
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    setLoading(true);
    const t = setTimeout(() => {
      const p = new URLSearchParams();
      if (q.trim()) p.set("q", q.trim());
      if (role) p.set("role", role);
      if (gradeId) p.set("grade_id", gradeId);
      if (subjectId) p.set("subject_id", subjectId);
      api<{ users: ShareTarget[]; students: ShareTarget[] }>(`/api/comms/share-recipients?${p.toString()}`)
        .then(d => { setData(d); setLoading(false); })
        .catch(() => { setData({ users: [], students: [] }); setLoading(false); });
    }, 250);
    return () => clearTimeout(t);
  }, [open, q, role, gradeId, subjectId]);

  const toggle = (t: ShareTarget) => {
    const key = t.kind === "user" ? `u${t.id}` : `s${t.student_id}`;
    setSelected(prev => {
      const next = new Map(prev);
      if (next.has(key)) next.delete(key); else next.set(key, t);
      return next;
    });
  };
  const isSelected = (t: ShareTarget) => selected.has(t.kind === "user" ? `u${t.id}` : `s${t.student_id}`);

  const share = async () => {
    if (!selected.size) return;
    setSending(true); setResult(null);
    try {
      const recipients = [...selected.values()].map(t => t.kind === "user"
        ? { kind: "user", id: t.id, name: t.name }
        : { kind: "student", id: t.student_id, student_id: t.student_id, name: t.name, reachable: t.reachable, phone: t.phone, guardian_email: t.guardian_email });
      const r = await api<{ message: string }>("/api/comms/share-document", {
        method: "POST",
        body: JSON.stringify({
          kind: docKind, ref_id: refId, title: docTitle, subtitle: docSubtitle,
          module, view, params: params || (refId ? { id: refId, open: String(refId) } : undefined),
          channel: channel === "Email" ? "Email" : "SMS", // WhatsApp preview = SMS delivery (no WA provider configured)
          recipients,
        }),
      });
      setResult(r.message);
      setSelected(new Map());
    } catch (e: any) {
      setResult(e.message || "Share failed");
    } finally { setSending(false); }
  };

  const users = data?.users || [], students = data?.students || [];
  const sel = [...selected.values()];
  const staffOnly = sel.length > 0 && sel.every(t => t.kind === "user");
  const studentSelected = sel.some(t => t.kind === "student");

  /* ---------- live message preview (channel-specific, per §17) ---------- */
  const ctxLines = [
    context?.board && context?.grade && context?.subject ? `${context.board} · ${context.grade} · ${context.subject}` : docSubtitle,
    context?.chapter ? `Chapter: ${context.chapter}` : null,
    context?.periods ? `${context.periods} periods × ${context.periodMinutes || "—"} min · 5E structured plan` : null,
    context?.summary || null,
  ].filter(Boolean) as string[];
  const viewLink = `learnx.app/${module}/${view}${refId ? `?id=${refId}` : ""}`;

  const PreviewPane = (
    <div className="space-y-2.5">
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Live preview</span>
        <span className="text-[10.5px] text-slate-400">— as the recipient sees it</span>
      </div>
      {/* Channel tabs: WhatsApp / Email */}
      <div className="flex items-center gap-1.5">
        {(["WhatsApp", "Email"] as const).map(c => (
          <button key={c} onClick={() => setChannel(c)}
            className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-medium transition-colors",
              channel === c ? "border-lx-primary bg-lx-selected text-lx-primary" : "border-lx-border bg-white text-lx-ink hover:border-[#B9C8EA]")}>
            {c === "WhatsApp" ? <MessageSquare className="h-3 w-3" /> : <Mail className="h-3 w-3" />}{c}
          </button>
        ))}
      </div>
      {channel === "WhatsApp" ? (
        <div className="rounded-xl border border-[#D6E8D3] bg-[#E7F3E4] p-3">
          <div className="mx-auto max-w-[95%] space-y-1.5 rounded-xl rounded-tr-sm bg-white px-3 py-2.5 shadow-sm">
            <div className="flex items-center gap-1.5 border-b border-slate-100 pb-1.5 text-[10.5px] font-bold text-emerald-700">
              <Sparkles className="h-3 w-3" /> Silver Oak High School <span className="font-normal text-slate-400">· via LearnX</span>
            </div>
            <div className="text-[12.5px] font-semibold text-lx-navy">{docTitle}</div>
            {ctxLines.map((l, i) => <div key={i} className="text-[11.5px] leading-snug text-slate-600">{l}</div>)}
            <div className="flex items-center gap-1 pt-1 text-[11.5px] font-semibold text-emerald-700">
              <ExternalLink className="h-3 w-3" /> Open in LearnX
            </div>
            <div className="text-right text-[9.5px] text-slate-400">{new Date().toLocaleTimeString(DLOC(), { hour: "2-digit", minute: "2-digit" })} ✓✓</div>
          </div>
          <p className="mt-2 px-1 text-[10.5px] leading-snug text-slate-500">
            Teachers receive this as an in-app notification with an Open deep link; parents of selected students receive the same text as a consent-checked SMS.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-lx-border bg-white p-3">
          <div className="border-b border-slate-100 pb-2">
            <div className="text-[10.5px] text-slate-400">To: selected recipients · Silver Oak High School</div>
            <div className="mt-0.5 text-[12.5px] font-semibold text-lx-navy">Subject: {docTitle}{docSubtitle ? ` — ${docSubtitle}` : ""}</div>
          </div>
          <div className="space-y-1.5 pt-2 text-[11.5px] leading-relaxed text-slate-600">
            <p>Dear Teacher / Parent,</p>
            <p>A {docKind === "lesson_plan" ? "lesson plan" : docKind === "timetable" ? "timetable" : "document"} has been shared with you:</p>
            <p className="font-semibold text-lx-navy">{docTitle}</p>
            {ctxLines.map((l, i) => <p key={i}>{l}</p>)}
            <p>Open it in LearnX: <span className="font-semibold text-lx-primary underline">{viewLink}</span></p>
            <p className="text-slate-400">— Silver Oak High School · sent via LearnX ERP</p>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <Modal open={open} onClose={onClose} title={`Share “${docTitle.length > 40 ? docTitle.slice(0, 40) + "…" : docTitle}”`} eyebrow="Share document"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="text-[12px] text-slate-500">{selected.size} selected{studentSelected ? " · students/parents use the guardian channel" : ""}</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onClose}>Close</Button>
            <Button icon={sending ? Loader2 : Send} disabled={!selected.size || sending} onClick={share}>
              {sending ? "Sharing…" : staffOnly ? `Send to Teachers (${selected.size})` : `Share with ${selected.size || ""} ${selected.size === 1 ? "person" : "people"}`}
            </Button>
          </div>
        </div>
      } wide>
      <div className="grid gap-4 lg:grid-cols-[1fr_290px]">
        {/* Left: filters + recipients */}
        <div className="min-w-0 space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <SearchInput value={q} onChange={setQ} placeholder="Search teachers, students…" />
            <Select value={role} onChange={setRole} placeholder="All roles" className="w-full"
              options={[{ value: "Teacher", label: "Teachers" }, { value: "HOD", label: "HODs" }, { value: "Principal", label: "Principal" }, { value: "School Admin", label: "School Admin" }, { value: "Student", label: "Students & parents" }]} />
            <Select value={gradeId} onChange={v => { setGradeId(v); setSubjectId(""); }} placeholder="All grades" className="w-full"
              options={gradesList.map(g => ({ value: String(g.id), label: g.name }))} />
            <Select value={subjectId} onChange={setSubjectId} placeholder={gradeId ? "All subjects" : "Pick a grade first"} className={cn("w-full", !gradeId && "opacity-60")}
              options={subjectsList.map(s => ({ value: String(s.id), label: s.name }))} />
          </div>
          {gradeId && subjectId && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[12px] text-blue-800">
              Showing the <b>{subjectsList.find(s => String(s.id) === subjectId)?.name}</b> teachers of <b>{gradesList.find(g => String(g.id) === gradeId)?.name}</b> — pick as many as you need.
            </div>
          )}
          {loading ? <div className="py-8 text-center text-[13px] text-lx-ink"><Loader2 className="mr-2 inline h-4 w-4 animate-spin text-lx-primary" />Searching people…</div> : (
            <div className="lx-scroll max-h-[46vh] space-y-4 overflow-y-auto pr-1">
              {users.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500"><Users className="h-3.5 w-3.5" />Teachers & staff</div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {users.map(u => {
                      const s = isSelected(u);
                      return (
                        <button key={`u${u.id}`} onClick={() => toggle(u)}
                          className={cn("flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-all",
                            s ? "border-lx-primary bg-lx-selected" : "border-lx-border bg-white hover:border-[#B9C8EA] hover:bg-lx-soft")}>
                          <span className="min-w-0">
                            <span className="block truncate text-[13px] font-semibold text-lx-navy">{u.name}</span>
                            <span className="block truncate text-[11px] text-slate-400">{u.role}{u.code ? ` · ${u.code}` : ""}</span>
                          </span>
                          <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-md border", s ? "border-lx-primary bg-lx-primary text-white" : "border-slate-300 bg-white text-transparent")}>
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {students.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500"><GraduationCap className="h-3.5 w-3.5" />Students — shared with their parents</div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {students.map(s => {
                      const sel = isSelected(s);
                      return (
                        <button key={`s${s.student_id}`} onClick={() => toggle(s)}
                          className={cn("flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-all",
                            sel ? "border-lx-primary bg-lx-selected" : "border-lx-border bg-white hover:border-[#B9C8EA] hover:bg-lx-soft")}>
                          <span className="min-w-0">
                            <span className="block truncate text-[13px] font-semibold text-lx-navy">{s.name}</span>
                            <span className="block truncate text-[11px] text-slate-400">{s.ctx} · {s.guardian || "guardian"}{s.reachable ? "" : " · no reachable contact"}</span>
                          </span>
                          <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-md border", sel ? "border-lx-primary bg-lx-primary text-white" : "border-slate-300 bg-white text-transparent")}>
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {!users.length && !students.length && (
                <div className="rounded-xl border border-dashed border-lx-border bg-lx-soft/60 px-4 py-8 text-center text-[12.5px] text-slate-500">
                  <Search className="mx-auto mb-2 h-5 w-5 text-slate-300" />
                  No people match — clear a filter or type a different name.
                </div>
              )}
            </div>
          )}
          {result && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12.5px] text-emerald-800">{result}</div>
          )}
        </div>
        {/* Right: channel tabs + live message preview */}
        <div className="min-w-0 border-lx-border/70 lg:border-l lg:pl-4">{PreviewPane}</div>
      </div>
    </Modal>
  );
}
