"use client";
// Assignment Studio — set, attach, preview, edit, share and check homework for every class.
// Teachers see the classes and subjects they teach; "Shared with me" holds colleagues' work that can be
// copied into their own class; administrators can view every class; parents and students see their own
// class's published work, read-only.
import * as React from "react";
import {
  Plus, Search, Eye, PencilLine, Share2, Copy, Trash2, Paperclip, Upload, FileText, ImageIcon, FileSpreadsheet, Download, X, Users, CalendarDays,
  CheckCircle2, Clock, AlertTriangle, Loader2, Send, ClipboardList, BookOpen, ChevronRight, Inbox, UserCheck, Sparkles,
} from "lucide-react";
import { api, apiUrl } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { cn } from "@/lib/utils";
import { ScanButton } from "@/components/school/scan";
import { useApi, Hero, Button } from "../shared";

/* ───────── look ───────── */
const card = "rounded-[20px] border border-[#E4E8F1] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-14px_rgba(15,26,63,0.12)]";
const input = "h-10 w-full rounded-xl border border-[#D5DCEA] bg-white px-3 text-[13.5px] text-[#0B1020] focus:border-[#2F57E4] focus:outline-none focus:ring-2 focus:ring-[#E0E7FF]";
function Btn({ kind = "primary", icon: I, busy, children, className, size = "md", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "outline" | "ghost" | "danger" | "success"; icon?: any; busy?: boolean; size?: "sm" | "md" }) {
  const k = { primary: "bg-[#0E1A3F] text-white hover:bg-[#1B2B6E] shadow-sm", outline: "border border-[#D5DCEA] bg-white text-[#172B55] hover:bg-[#F7F9FD]", ghost: "text-[#2B47B8] hover:bg-[#EEF2FF]", danger: "border border-red-200 bg-white text-red-700 hover:bg-red-50", success: "bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm" }[kind];
  return <button {...p} disabled={p.disabled || busy} className={cn("inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45", size === "sm" ? "h-8 rounded-lg px-2.5 text-[12.5px]" : "h-10 rounded-xl px-4 text-[13.5px]", k, className)}>
    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : I ? <I className="h-4 w-4" /> : null}{children}</button>;
}
const KIND_TONE: Record<string, string> = { Homework: "bg-[#EAF0FF] text-[#2343B0]", Classwork: "bg-sky-50 text-sky-700", Project: "bg-violet-50 text-violet-700", Worksheet: "bg-amber-50 text-amber-800", Practice: "bg-emerald-50 text-emerald-700", Reading: "bg-rose-50 text-rose-700" };
const fmt = (d?: string | null) => { if (!d) return "—"; const x = new Date(d + "T00:00:00"); return x.toLocaleDateString("en-GB", { day: "numeric", month: "short" }); };
const kb = (n: number) => n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
const fileIcon = (m: string) => m?.startsWith("image/") ? ImageIcon : /sheet|excel|csv/.test(m) ? FileSpreadsheet : FileText;
const toB64 = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(f); });
async function fileBlobUrl(id: number) {
  const token = localStorage.getItem("learnx_token");
  const res = await fetch(apiUrl(`/api/hw/files/${id}`), { headers: token ? { authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error("Could not open the file");
  return URL.createObjectURL(await res.blob());
}
async function downloadFile(f: any) { const u = await fileBlobUrl(f.id); const a = document.createElement("a"); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); }

function Overlay({ title, sub, onClose, children, footer, size = "lg" }: { title: React.ReactNode; sub?: React.ReactNode; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; size?: "md" | "lg" | "xl" }) {
  React.useEffect(() => { const h = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-[#0B1020]/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className={cn("relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-[22px] bg-white shadow-2xl", size === "md" ? "max-w-lg" : size === "lg" ? "max-w-3xl" : "max-w-5xl")}>
        <header className="flex items-start justify-between gap-3 border-b border-[#EEF1F7] px-5 py-4">
          <div className="min-w-0"><h2 className="text-[17px] font-bold tracking-[-0.01em] text-[#0B1020]">{title}</h2>{sub && <div className="mt-0.5 text-[12.5px] text-[#5B677E]">{sub}</div>}</div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </header>
        <div className="lx-scroll flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[#EEF1F7] bg-[#FAFBFD] px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}
function Toast({ msg, tone, onDone }: { msg: string; tone: "ok" | "err"; onDone: () => void }) {
  React.useEffect(() => { const t = setTimeout(onDone, 4200); return () => clearTimeout(t); }, [msg, onDone]);
  return <div role="status" className={cn("fixed bottom-5 right-5 z-[60] flex max-w-sm items-start gap-2 rounded-xl px-4 py-3 text-[13px] font-medium text-white shadow-xl", tone === "ok" ? "bg-[#0E1A3F]" : "bg-red-600")}>{tone === "ok" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}{msg}</div>;
}

/* ───────── main ───────── */
export function AssignmentStudio() {
  const routeId = useApp(s => s.route.params?.id);
  const meta = useApi<any>("/api/hw/meta");
  const m = meta.data;
  const [scope, setScope] = React.useState<"mine" | "shared" | "all">("mine");
  const [q, setQ] = React.useState(""); const [section, setSection] = React.useState(""); const [subject, setSubject] = React.useState(""); const [status, setStatus] = React.useState("");
  const qs = `scope=${scope}${section ? `&section_id=${section}` : ""}${subject ? `&subject_id=${subject}` : ""}${status ? `&status=${status}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  const list = useApi<any>(m ? `/api/hw?${qs}` : null, [qs, !!m]);
  const [toast, setToast] = React.useState<{ msg: string; tone: "ok" | "err" } | null>(null);
  const say = (msg: string, tone: "ok" | "err" = "ok") => setToast({ msg, tone });
  const [editing, setEditing] = React.useState<any | null>(null);
  const [viewing, setViewing] = React.useState<number | null>(routeId ? Number(routeId) : null);
  const [sharing, setSharing] = React.useState<any | null>(null);
  const [copying, setCopying] = React.useState<any | null>(null);
  if (meta.error) return <div className={cn(card, "p-6 text-[13.5px] text-red-700")}>{meta.error}</div>;
  if (!m) return <div className="h-80 animate-pulse rounded-[20px] bg-[#EEF1F7]" />;
  const family = m.family; const k = list.data?.kpis;
  const rows: any[] = list.data?.assignments ?? [];
  const canCreate = !family && (m.admin || m.teaching.length > 0);
  const remove = async (a: any) => { if (!window.confirm(`Delete “${a.title}”? Learners will no longer see it.`)) return; try { await api(`/api/hw/${a.id}`, { method: "DELETE" }); say("Assignment deleted."); list.reload(); } catch (e: any) { say(e.message, "err"); } };

  return (
    <div className="space-y-5">
      <Hero icon={family ? BookOpen : ClipboardList} title={family ? "Homework" : "Assignment Studio"}
        subtitle={family ? "Everything set for your class, with files to open and due dates." : "Set work with files, preview it as learners see it, share it with colleagues who teach the same subject, and check submissions."}
        action={canCreate ? <Button icon={Plus} onClick={() => setEditing({})}>New assignment</Button> : undefined} />

      {!family && k && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[["Active", k.active, "Published and open", ClipboardList], ["Due this week", k.due_week, "Next 7 days", CalendarDays], ["To check", k.to_check, "Submitted, not marked", UserCheck], ["Drafts", k.drafts, "Not yet sent", PencilLine], ["Shared with me", k.shared_with_me, "From colleagues", Share2]].map(([l, v, h, I]: any) => (
            <div key={l} className="rounded-2xl border border-[#E4E8F1] bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-[#6B7790]"><I className="h-3.5 w-3.5" />{l}</div>
              <div className="mt-0.5 text-[24px] font-bold tabular-nums tracking-[-0.02em] text-[#0B1020]">{v ?? 0}</div>
              <div className="text-[11.5px] text-[#8090AE]">{h}</div>
            </div>))}
        </div>
      )}

      {/* filters */}
      <div className={cn(card, "flex flex-wrap items-center gap-2 p-2.5")}>
        {!family && <div className="inline-flex rounded-xl bg-[#F1F4FB] p-1">
          {([["mine", m.admin ? "My assignments" : "My classes"], ["shared", "Shared with me"], ...(m.admin ? [["all", "All classes"]] : [])] as [typeof scope, string][]).map(([key, label]) => (
            <button key={key} onClick={() => setScope(key)} className={cn("h-8 rounded-lg px-3 text-[13px] font-semibold transition-colors", scope === key ? "bg-white text-[#0E1A3F] shadow-sm" : "text-[#5B677E] hover:text-[#0E1A3F]")}>{label}</button>))}
        </div>}
        <div className="relative min-w-[200px] flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8090AE]" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search assignments" aria-label="Search assignments" className={cn(input, "pl-9")} /></div>
        {!family && <>
          <select value={section} onChange={e => setSection(e.target.value)} aria-label="Class" className={cn(input, "w-auto min-w-[140px]")}><option value="">All classes</option>{m.sections.map((s: any) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
          <select value={subject} onChange={e => setSubject(e.target.value)} aria-label="Subject" className={cn(input, "w-auto min-w-[140px]")}><option value="">All subjects</option>{m.subjects.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <select value={status} onChange={e => setStatus(e.target.value)} aria-label="Status" className={cn(input, "w-auto")}><option value="">Any status</option><option value="Published">Published</option><option value="Draft">Draft</option></select>
        </>}
      </div>

      {/* list */}
      {list.loading && !list.data ? <div className="grid gap-3 md:grid-cols-2">{[0, 1, 2, 3].map(i => <div key={i} className="h-44 animate-pulse rounded-[20px] bg-[#EEF1F7]" />)}</div>
        : rows.length === 0 ? (
          <div className={cn(card, "flex flex-col items-center px-6 py-14 text-center")}>
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F1F4FB] text-[#1B2B6E]"><Inbox className="h-6 w-6" /></span>
            <h3 className="mt-3 text-[16px] font-bold text-[#0B1020]">{scope === "shared" ? "Nothing shared with you yet" : family ? "No homework right now" : "No assignments here yet"}</h3>
            <p className="mt-1 max-w-md text-[13px] text-[#5B677E]">{scope === "shared" ? "When a colleague who teaches the same subject shares an assignment, it appears here — copy it into your class in one click." : family ? "New homework from your teachers will appear here." : "Create one in a minute: pick the class and subject, add instructions and files, then publish."}</p>
            {canCreate && scope !== "shared" && <Btn className="mt-4" icon={Plus} onClick={() => setEditing({})}>New assignment</Btn>}
          </div>
        ) : (
          <div className="grid gap-3.5 md:grid-cols-2">
            {rows.map(a => {
              const pct = a.students ? Math.round((a.submitted / a.students) * 100) : 0;
              return (
                <article key={a.id} className={cn(card, "flex flex-col p-4 transition-shadow hover:shadow-[0_14px_30px_-16px_rgba(14,26,63,0.35)]")}>
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F1F4FB] text-[#1B2B6E]"><BookOpen className="h-[18px] w-[18px]" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", KIND_TONE[a.kind] || KIND_TONE.Homework)}>{a.kind}</span>
                        {a.status === "Draft" && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">Draft</span>}
                        {a.overdue && <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700">Past due</span>}
                        {!a.mine && !family && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700">by {a.teacher || "colleague"}</span>}
                        {family && <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", a.my_status === "Graded" ? "bg-emerald-50 text-emerald-700" : a.my_status ? "bg-[#EAF0FF] text-[#2343B0]" : "bg-slate-100 text-slate-500")}>{a.my_status === "Graded" ? `Checked${a.my_score != null ? ` · ${a.my_score}${a.max_marks != null ? `/${a.max_marks}` : ""}` : ""}` : a.my_status === "Late" ? "Handed in late" : a.my_status ? "Handed in" : "Not handed in"}</span>}
                      </div>
                      <h3 className="mt-1 line-clamp-2 text-[15px] font-bold leading-snug text-[#0B1020]">{a.title}</h3>
                      <div className="mt-0.5 text-[12.5px] text-[#5B677E]">{a.class_label} · {a.subject}</div>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-[#3D4A6B]">
                    <span className={cn("inline-flex items-center gap-1", a.overdue && "text-red-700")}><Clock className="h-3.5 w-3.5" />{a.due_date ? `Due ${fmt(a.due_date)}` : "No due date"}</span>
                    {a.max_marks != null && <span>{a.max_marks} marks</span>}
                    {a.files > 0 && <span className="inline-flex items-center gap-1"><Paperclip className="h-3.5 w-3.5" />{a.files} file{a.files === 1 ? "" : "s"}</span>}
                    {a.shares > 0 && a.mine && <span className="inline-flex items-center gap-1"><Share2 className="h-3.5 w-3.5" />Shared with {a.shares}</span>}
                  </div>
                  {!family && a.status === "Published" && <div className="mt-3">
                    <div className="flex items-center justify-between text-[11.5px] text-[#6B7790]"><span>{a.submitted} of {a.students} submitted</span><span>{a.graded} checked</span></div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#EEF1F7]"><div className="h-full rounded-full bg-[linear-gradient(90deg,#1B2B6E,#C8A24A)]" style={{ width: `${pct}%` }} /></div>
                  </div>}
                  <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-[#F0F2F7] pt-3 mt-4">
                    <Btn size="sm" kind="outline" icon={Eye} onClick={() => setViewing(a.id)}>{family ? "Open" : "Preview"}</Btn>
                    {!family && (a.mine || m.admin) && <Btn size="sm" kind="outline" icon={PencilLine} onClick={() => setEditing(a)}>Edit</Btn>}
                    {!family && (a.mine || m.admin) && <Btn size="sm" kind="outline" icon={Share2} onClick={() => setSharing(a)}>Share</Btn>}
                    {!family && !a.mine && m.teaching.length > 0 && <Btn size="sm" kind="outline" icon={Copy} onClick={() => setCopying(a)}>Copy to my class</Btn>}
                    {!family && (a.mine || m.admin) && <button onClick={() => remove(a)} aria-label="Delete" className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      {list.data && list.data.total > rows.length && <p className="text-center text-[12.5px] text-[#6B7790]">Showing {rows.length} of {list.data.total} — narrow with the filters above.</p>}

      {editing && <Editor meta={m} item={editing} onClose={() => setEditing(null)} onSaved={(msg, id) => { setEditing(null); say(msg); list.reload(); if (id) setViewing(id); }} onError={e => say(e, "err")} />}
      {viewing && <Viewer id={viewing} onClose={() => setViewing(null)} onEdit={a => { setViewing(null); setEditing(a); }} onShare={a => { setViewing(null); setSharing(a); }} onChanged={() => list.reload()} say={say} family={family} />}
      {sharing && <ShareDialog item={sharing} onClose={() => setSharing(null)} onDone={msg => { setSharing(null); say(msg); list.reload(); }} say={say} />}
      {copying && <CopyDialog item={copying} meta={m} onClose={() => setCopying(null)} onDone={(msg, id) => { setCopying(null); say(msg); setScope("mine"); list.reload(); setEditing({ id }); }} say={say} />}
      {toast && <Toast msg={toast.msg} tone={toast.tone} onDone={() => setToast(null)} />}
    </div>
  );
}

/* ───────── create / edit ───────── */
function Editor({ meta, item, onClose, onSaved, onError }: { meta: any; item: any; onClose: () => void; onSaved: (msg: string, id?: number) => void; onError: (e: string) => void }) {
  const isNew = !item.id;
  const full = useApi<any>(item.id ? `/api/hw/${item.id}` : null);
  const today = new Date().toISOString().slice(0, 10);
  const firstPair = meta.teaching[0];
  const [f, setF] = React.useState<any>({ title: "", kind: "Homework", section_id: firstPair?.section_id ?? "", subject_id: firstPair?.subject_id ?? "", description: "", assigned_date: today, due_date: "", max_marks: "" });
  const [files, setFiles] = React.useState<any[]>([]); const [pending, setPending] = React.useState<File[]>([]);
  const [busy, setBusy] = React.useState<string | null>(null); const [drag, setDrag] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { const a = full.data?.assignment; if (a) { setF({ title: a.title, kind: a.kind, section_id: a.section_id, subject_id: a.subject_id, description: a.description || "", assigned_date: a.assigned_date || today, due_date: a.due_date || "", max_marks: a.max_marks ?? "", status: a.status }); setFiles(full.data.files); } }, [full.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const pairValue = `${f.section_id}:${f.subject_id}`;
  const addFiles = (list: FileList | File[]) => { const arr = Array.from(list); const big = arr.filter(x => x.size > 8 * 1024 * 1024); if (big.length) onError(`${big[0].name} is over 8 MB.`); setPending(p => [...p, ...arr.filter(x => x.size <= 8 * 1024 * 1024)].slice(0, 10)); };
  const save = async (status: "Draft" | "Published") => {
    if (!f.title.trim()) { onError("Give the assignment a title."); return; }
    setBusy(status);
    try {
      const body = JSON.stringify({ ...f, status, max_marks: f.max_marks === "" ? null : Number(f.max_marks) });
      const r = isNew ? await api<any>("/api/hw", { method: "POST", body }) : await api<any>(`/api/hw/${item.id}`, { method: "PUT", body });
      const id = r.id ?? item.id;
      for (const file of pending) await api(`/api/hw/${id}/files`, { method: "POST", body: JSON.stringify({ name: file.name, data: await toB64(file) }) });
      onSaved(status === "Draft" ? "Saved as a draft — only you can see it." : isNew ? "Assignment published to the class." : "Changes saved.", id);
    } catch (e: any) { onError(e.message); } finally { setBusy(null); }
  };
  const removeSaved = async (fid: number) => { try { await api(`/api/hw/${item.id}/files/${fid}`, { method: "DELETE" }); setFiles(x => x.filter(y => y.id !== fid)); } catch (e: any) { onError(e.message); } };
  const pairs = meta.admin ? null : meta.teaching;
  return (
    <Overlay title={isNew ? "New assignment" : "Edit assignment"} sub={isNew ? "Learners see it once you publish. Save a draft to finish later." : f.status === "Draft" ? "Draft — not visible to learners yet." : "Published — learners see your changes straight away."} onClose={onClose}
      footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn kind="outline" busy={busy === "Draft"} onClick={() => save("Draft")}>Save draft</Btn><Btn icon={Send} busy={busy === "Published"} onClick={() => save("Published")}>{isNew || f.status === "Draft" ? "Publish" : "Save changes"}</Btn></>}>
      {!isNew && !full.data ? <div className="h-60 animate-pulse rounded-xl bg-[#EEF1F7]" /> : (
        <div className="space-y-4">
          <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-[#3D4A6B]">Title</span>
            <input className={input} value={f.title} onChange={e => set("title", e.target.value)} maxLength={160} placeholder="e.g. Fractions — practice set 3" autoFocus /></label>
          <div><span className="mb-1.5 block text-[12.5px] font-semibold text-[#3D4A6B]">Type</span>
            <div className="flex flex-wrap gap-1.5">{meta.kinds.map((kd: string) => <button key={kd} type="button" onClick={() => set("kind", kd)} className={cn("h-9 rounded-xl border px-3.5 text-[13px] font-semibold transition-colors", f.kind === kd ? "border-[#0E1A3F] bg-[#0E1A3F] text-white" : "border-[#D5DCEA] bg-white text-[#3D4A6B] hover:bg-[#F7F9FD]")}>{kd}</button>)}</div></div>
          {pairs ? (
            <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-[#3D4A6B]">Class and subject</span>
              <select className={input} value={pairValue} onChange={e => { const [s, sub] = e.target.value.split(":"); setF((x: any) => ({ ...x, section_id: Number(s), subject_id: Number(sub) })); }}>
                {pairs.map((p: any) => <option key={`${p.section_id}:${p.subject_id}`} value={`${p.section_id}:${p.subject_id}`}>{p.label}</option>)}
              </select></label>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-[#3D4A6B]">Class</span><select className={input} value={f.section_id} onChange={e => set("section_id", Number(e.target.value))}><option value="">Choose…</option>{meta.sections.map((s: any) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
              <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-[#3D4A6B]">Subject</span><select className={input} value={f.subject_id} onChange={e => set("subject_id", Number(e.target.value))}><option value="">Choose…</option>{meta.subjects.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            </div>
          )}
          <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-[#3D4A6B]">Instructions for learners</span>
            <textarea rows={6} value={f.description} onChange={e => set("description", e.target.value)} placeholder={"What to do, step by step.\ne.g. 1. Read pages 42–45.\n2. Answer questions 1–10 in your notebook.\n3. Bring it on Friday."}
              className="w-full rounded-xl border border-[#D5DCEA] bg-white px-3 py-2.5 text-[13.5px] leading-relaxed focus:border-[#2F57E4] focus:outline-none focus:ring-2 focus:ring-[#E0E7FF]" /></label>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-[#3D4A6B]">Set on</span><input type="date" className={input} value={f.assigned_date} onChange={e => set("assigned_date", e.target.value)} /></label>
            <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-[#3D4A6B]">Due on</span><input type="date" className={input} value={f.due_date} min={f.assigned_date} onChange={e => set("due_date", e.target.value)} /></label>
            <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-[#3D4A6B]">Marks (optional)</span><input type="number" min={0} className={input} value={f.max_marks} onChange={e => set("max_marks", e.target.value)} placeholder="e.g. 20" /></label>
          </div>
          <div>
            <span className="mb-1.5 block text-[12.5px] font-semibold text-[#3D4A6B]">Files</span>
            <div onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
              onClick={() => fileRef.current?.click()} role="button" tabIndex={0} onKeyDown={e => e.key === "Enter" && fileRef.current?.click()}
              className={cn("flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors", drag ? "border-[#2F57E4] bg-[#F5F8FF]" : "border-[#D5DCEA] hover:border-[#9FB0DA] hover:bg-[#FAFBFE]")}>
              <Upload className="h-6 w-6 text-[#1B2B6E]" />
              <div className="mt-1.5 text-[13.5px] font-semibold text-[#0B1020]">Drop files here or click to upload</div>
              <div className="text-[12px] text-[#6B7790]">Worksheets, PDFs, pictures, Word or Excel · up to 10 files, 8 MB each</div>
            </div>
            <input ref={fileRef} type="file" multiple className="hidden" onChange={e => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,image/*" />
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-[12px] text-[#6B7790]">Have it on paper?
              <ScanButton onFiles={fl => addFiles(fl)} output="pdf" label="Scan pages with camera" name="worksheet" title="Scan a worksheet or question paper" hint="Photograph each page in order. The pages are cleaned up and joined into one PDF for your class." /></div>
            {(files.length > 0 || pending.length > 0) && <ul className="mt-2 space-y-1.5">
              {files.map(x => { const I = fileIcon(x.mime); return <li key={x.id} className="flex items-center gap-2.5 rounded-xl border border-[#E4E8F1] px-3 py-2"><I className="h-4 w-4 text-[#1B2B6E]" /><span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[#0B1020]">{x.name}</span><span className="text-[11.5px] text-[#8090AE]">{kb(x.size)}</span><button onClick={() => removeSaved(x.id)} aria-label={`Remove ${x.name}`} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-4 w-4" /></button></li>; })}
              {pending.map((x, i) => { const I = fileIcon(x.type); return <li key={i} className="flex items-center gap-2.5 rounded-xl border border-dashed border-[#C8A24A] bg-[#FFFCF3] px-3 py-2"><I className="h-4 w-4 text-[#8A6A1F]" /><span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[#0B1020]">{x.name}</span><span className="text-[11.5px] text-[#8A6A1F]">uploads on save · {kb(x.size)}</span><button onClick={() => setPending(p => p.filter((_, j) => j !== i))} aria-label={`Remove ${x.name}`} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-4 w-4" /></button></li>; })}
            </ul>}
          </div>
        </div>
      )}
    </Overlay>
  );
}

/* ───────── preview + submissions ───────── */
function Viewer({ id, onClose, onEdit, onShare, onChanged, say, family }: { id: number; onClose: () => void; onEdit: (a: any) => void; onShare: (a: any) => void; onChanged: () => void; say: (m: string, t?: "ok" | "err") => void; family: boolean }) {
  const d = useApi<any>(`/api/hw/${id}`);
  const [tab, setTab] = React.useState<"student" | "work">("student");
  const [open, setOpen] = React.useState<{ f: any; url: string } | null>(null);
  React.useEffect(() => () => { if (open) URL.revokeObjectURL(open.url); }, [open]);
  const a = d.data?.assignment;
  const show = async (f: any) => { try { setOpen({ f, url: await fileBlobUrl(f.id) }); } catch (e: any) { say(e.message, "err"); } };
  return (
    <Overlay size="xl" onClose={onClose} title={a ? a.title : "Loading…"} sub={a ? `${a.class_label} · ${a.subject} · set by ${a.teacher || "—"}` : undefined}
      footer={a && d.data.can.edit ? <><Btn kind="outline" icon={Share2} onClick={() => onShare(a)}>Share</Btn><Btn icon={PencilLine} onClick={() => onEdit(a)}>Edit</Btn></> : undefined}>
      {!a ? <div className="h-72 animate-pulse rounded-xl bg-[#EEF1F7]" /> : (
        <div className="space-y-4">
          {!family && <div className="inline-flex rounded-xl bg-[#F1F4FB] p-1">
            {([["student", "What learners see"], ["work", `Submissions · ${a.submitted}/${a.students}`]] as const).map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={cn("h-8 rounded-lg px-3 text-[13px] font-semibold", tab === k ? "bg-white text-[#0E1A3F] shadow-sm" : "text-[#5B677E]")}>{l}</button>)}
          </div>}
          {tab === "student" ? (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
              <div className="rounded-2xl border border-[#E4E8F1] bg-[#FCFCFE] p-5">
                <div className="flex flex-wrap items-center gap-1.5"><span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", KIND_TONE[a.kind] || KIND_TONE.Homework)}>{a.kind}</span>{a.status === "Draft" && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">Draft — learners can't see this yet</span>}</div>
                <h3 className="mt-2 text-[20px] font-bold tracking-[-0.02em] text-[#0B1020]">{a.title}</h3>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-[#3D4A6B]"><span>Set {fmt(a.assigned_date)}</span><span className={cn(a.overdue && "font-semibold text-red-700")}>{a.due_date ? `Due ${fmt(a.due_date)}` : "No due date"}</span>{a.max_marks != null && <span>{a.max_marks} marks</span>}</div>
                <div className="mt-4 whitespace-pre-wrap text-[14px] leading-relaxed text-[#1E293B]">{a.description || <span className="text-[#8090AE]">No written instructions.</span>}</div>
                {open && <div className="mt-4 overflow-hidden rounded-xl border border-[#D5DCEA] bg-white">
                  <div className="flex items-center justify-between gap-2 border-b border-[#EEF1F7] px-3 py-2"><span className="truncate text-[13px] font-semibold text-[#0B1020]">{open.f.name}</span><button onClick={() => setOpen(null)} className="rounded p-1 text-slate-400 hover:bg-slate-100" aria-label="Close file"><X className="h-4 w-4" /></button></div>
                  {open.f.mime?.startsWith("image/") ? <img src={open.url} alt={open.f.name} className="max-h-[520px] w-full object-contain" />
                    : open.f.mime === "application/pdf" || open.f.mime?.startsWith("text/") ? <iframe src={open.url} title={open.f.name} className="h-[520px] w-full" />
                    : <div className="p-6 text-center text-[13px] text-[#5B677E]">This file type opens in its own app. <button onClick={() => downloadFile(open.f)} className="font-semibold text-[#2B47B8] underline">Download it</button>.</div>}
                </div>}
              </div>
              <aside className="space-y-3">
                <div className="rounded-2xl border border-[#E4E8F1] p-4"><div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#6B7790]">Files</div>
                  {d.data.files.length === 0 ? <p className="mt-1.5 text-[13px] text-[#6B7790]">No files attached.</p> : <ul className="mt-2 space-y-1.5">{d.data.files.map((f: any) => { const I = fileIcon(f.mime); return (
                    <li key={f.id} className="flex items-center gap-2 rounded-xl border border-[#EEF1F7] px-2.5 py-2"><I className="h-4 w-4 shrink-0 text-[#1B2B6E]" /><button onClick={() => show(f)} className="min-w-0 flex-1 truncate text-left text-[13px] font-semibold text-[#0B1020] hover:text-[#2B47B8]">{f.name}</button>
                      <button onClick={() => downloadFile(f).catch(e => say(e.message, "err"))} aria-label={`Download ${f.name}`} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-[#1B2B6E]"><Download className="h-4 w-4" /></button></li>); })}</ul>}
                </div>
                {family && d.data.mine && <HandIn a={a} mine={d.data.mine} canSubmit={d.data.can.submit} onChanged={() => { d.reload(); onChanged(); }} say={say} />}
                {!family && <div className="rounded-2xl border border-[#E4E8F1] p-4"><div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#6B7790]">Shared with</div>
                  {d.data.shares.length === 0 ? <p className="mt-1.5 text-[13px] text-[#6B7790]">Only you{d.data.can.edit ? " — use Share to send it to colleagues." : "."}</p> : <ul className="mt-2 space-y-1">{d.data.shares.map((s: any) => <li key={s.teacher_id} className="text-[13px] text-[#0B1020]">{s.name} <span className="text-[11.5px] text-[#8090AE]">· {fmt(String(s.at).slice(0, 10))}</span></li>)}</ul>}
                </div>}
              </aside>
            </div>
          ) : <Submissions a={a} rows={d.data.submissions} canGrade={d.data.can.grade} onChanged={() => { d.reload(); onChanged(); }} say={say} />}
        </div>
      )}
    </Overlay>
  );
}

function Submissions({ a, rows, canGrade, onChanged, say }: { a: any; rows: any[]; canGrade: boolean; onChanged: () => void; say: (m: string, t?: "ok" | "err") => void }) {
  const [edit, setEdit] = React.useState<Record<number, { score: string; feedback: string }>>({});
  const [busy, setBusy] = React.useState<number | null>(null);
  const saveRow = async (r: any, status: string) => {
    const e = edit[r.student_id] || { score: r.score ?? "", feedback: r.feedback ?? "" };
    setBusy(r.student_id);
    try { await api(`/api/hw/${a.id}/submissions/${r.student_id}`, { method: "PUT", body: JSON.stringify({ status, score: e.score === "" ? null : Number(e.score), feedback: e.feedback }) }); onChanged(); }
    catch (x: any) { say(x.message, "err"); } finally { setBusy(null); }
  };
  const tone = (s?: string) => s === "Graded" ? "bg-emerald-50 text-emerald-700" : s === "Late" ? "bg-amber-50 text-amber-800" : s === "Submitted" ? "bg-[#EAF0FF] text-[#2343B0]" : "bg-slate-100 text-slate-500";
  return (
    <div className="overflow-hidden rounded-2xl border border-[#E4E8F1]">
      <div className="lx-scroll max-h-[520px] overflow-auto">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead className="sticky top-0 bg-[#F7F9FD] text-left text-[11px] font-bold uppercase tracking-[0.08em] text-[#5B677E]"><tr><th className="px-4 py-2.5">Learner</th><th className="px-2 py-2.5">Status</th><th className="px-2 py-2.5">Score{a.max_marks != null ? ` / ${a.max_marks}` : ""}</th><th className="px-2 py-2.5">Feedback</th><th className="px-4 py-2.5 text-right">Action</th></tr></thead>
          <tbody>
            {rows.map(r => { const e = edit[r.student_id] || { score: r.score ?? "", feedback: r.feedback ?? "" }; const setE = (k: string, v: string) => setEdit(x => ({ ...x, [r.student_id]: { ...e, [k]: v } })); return (
              <tr key={r.student_id} className="border-t border-[#F0F2F7]">
                <td className="px-4 py-2"><div className="font-semibold text-[#0B1020]">{r.name}</div><div className="text-[11.5px] text-[#8090AE]">{r.admission_no}</div>
                  {(r.files?.length > 0 || r.note) && <div className="mt-1 flex flex-wrap gap-1">{(r.files || []).map((f: any) => <button key={f.id} onClick={() => openSubFile(f).catch(e => say(e.message, "err"))} className="inline-flex max-w-[180px] items-center gap-1 rounded-md bg-[#EEF2FF] px-1.5 py-0.5 text-[11px] font-semibold text-[#2343B0] hover:underline"><Paperclip className="h-3 w-3 shrink-0" /><span className="truncate">{f.name}</span></button>)}{r.note && <span title={r.note} className="max-w-[200px] truncate rounded-md bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-600">“{r.note}”</span>}</div>}</td>
                <td className="px-2 py-2"><span className={cn("rounded-full px-2 py-0.5 text-[11.5px] font-semibold", tone(r.status))}>{r.status === "Graded" ? "Checked" : r.status || "Not submitted"}</span></td>
                <td className="px-2 py-2"><input disabled={!canGrade} value={e.score} onChange={x => setE("score", x.target.value)} inputMode="decimal" className="h-9 w-20 rounded-lg border border-[#D5DCEA] px-2 text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E0E7FF] disabled:bg-transparent" aria-label={`Score for ${r.name}`} /></td>
                <td className="px-2 py-2"><input disabled={!canGrade} value={e.feedback} onChange={x => setE("feedback", x.target.value)} maxLength={500} placeholder={canGrade ? "Well done…" : ""} className="h-9 w-full min-w-[180px] rounded-lg border border-[#D5DCEA] px-2.5 focus:outline-none focus:ring-2 focus:ring-[#E0E7FF] disabled:bg-transparent" aria-label={`Feedback for ${r.name}`} /></td>
                <td className="px-4 py-2 text-right">{canGrade && <div className="inline-flex gap-1.5">
                  {!r.status && <Btn size="sm" kind="outline" busy={busy === r.student_id} onClick={() => saveRow(r, "Submitted")}>Received</Btn>}
                  <Btn size="sm" kind="success" busy={busy === r.student_id} onClick={() => saveRow(r, "Graded")}>{r.status === "Graded" ? "Update" : "Mark checked"}</Btn></div>}</td>
              </tr>); })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

async function openSubFile(f: any) {
  const token = localStorage.getItem("learnx_token");
  const res = await fetch(apiUrl(`/api/hw/sub-files/${f.id}`), { headers: token ? { authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error("Could not open the file");
  const u = URL.createObjectURL(await res.blob()); window.open(u, "_blank", "noopener"); setTimeout(() => URL.revokeObjectURL(u), 60000);
}

/* ───────── the learner hands work in ───────── */
function HandIn({ a, mine, canSubmit, onChanged, say }: { a: any; mine: any; canSubmit: boolean; onChanged: () => void; say: (m: string, t?: "ok" | "err") => void }) {
  const [pending, setPending] = React.useState<File[]>([]);
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const ref = React.useRef<HTMLInputElement>(null);
  const files: any[] = mine.files || [];
  const status = mine.status as string | null;
  const add = (list: FileList) => { const arr = Array.from(list); const big = arr.find(x => x.size > 8 * 1024 * 1024); if (big) say(`${big.name} is over 8 MB.`, "err"); setPending(p => [...p, ...arr.filter(x => x.size <= 8 * 1024 * 1024)].slice(0, Math.max(0, 6 - files.length))); };
  const submit = async () => {
    setBusy(true);
    try {
      const enc = await Promise.all(pending.map(async f => ({ name: f.name, data: await toB64(f) })));
      const r = await api<any>(`/api/hw/${a.id}/submit`, { method: "POST", body: JSON.stringify({ files: enc, note }) });
      setPending([]); setNote(""); say(r.status === "Late" ? "Handed in (after the due date)." : "Handed in — your teacher can see it now."); onChanged();
    } catch (e: any) { say(e.message, "err"); } finally { setBusy(false); }
  };
  const removeFile = async (fid: number) => { try { await api(`/api/hw/${a.id}/submit/files/${fid}`, { method: "DELETE" }); onChanged(); } catch (e: any) { say(e.message, "err"); } };
  return (
    <div className="rounded-2xl border border-[#E4E8F1] p-4">
      <div className="flex items-center justify-between gap-2"><div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#6B7790]">Your work</div>
        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", status === "Graded" ? "bg-emerald-50 text-emerald-700" : status ? "bg-[#EAF0FF] text-[#2343B0]" : "bg-slate-100 text-slate-500")}>{status === "Graded" ? "Checked" : status === "Late" ? "Handed in late" : status ? "Handed in" : "Not handed in"}</span></div>
      {status === "Graded" && <div className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-[13px] text-emerald-900">{mine.score != null && <div className="text-[18px] font-bold">{mine.score}{a.max_marks != null ? ` / ${a.max_marks}` : ""}</div>}{mine.feedback ? <div><b>Feedback:</b> {mine.feedback}</div> : <div>Your teacher has checked this.</div>}</div>}
      {files.length > 0 && <ul className="mt-2 space-y-1.5">{files.map(f => { const I = fileIcon(f.mime); return (
        <li key={f.id} className="flex items-center gap-2 rounded-xl border border-[#EEF1F7] px-2.5 py-1.5"><I className="h-4 w-4 shrink-0 text-[#1B2B6E]" />
          <button onClick={() => openSubFile(f).catch(e => say(e.message, "err"))} className="min-w-0 flex-1 truncate text-left text-[12.5px] font-semibold text-[#0B1020] hover:text-[#2B47B8]">{f.name}</button>
          {canSubmit && <button onClick={() => removeFile(f.id)} aria-label={`Remove ${f.name}`} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-3.5 w-3.5" /></button>}</li>); })}</ul>}
      {mine.note && <p className="mt-2 text-[12.5px] text-[#3D4A6B]">Your note: “{mine.note}”</p>}
      {canSubmit ? (
        <div className="mt-3 space-y-2">
          <button onClick={() => ref.current?.click()} className="flex w-full items-center gap-2 rounded-xl border-2 border-dashed border-[#D5DCEA] px-3 py-3 text-left text-[13px] font-semibold text-[#0B1020] hover:border-[#9FB0DA] hover:bg-[#FAFBFE]"><Upload className="h-4 w-4 text-[#1B2B6E]" />Add photos or files</button>
          <input ref={ref} type="file" multiple accept="image/*,.pdf,.doc,.docx,.ppt,.pptx,.txt" className="hidden" onChange={e => { if (e.target.files) add(e.target.files); e.target.value = ""; }} />
          <ScanButton className="w-full" onFiles={fl => add(fl as any)} output="pdf" label="Scan notebook pages into one PDF" name="homework" title="Scan your work" />
          {pending.map((f, i) => <div key={i} className="flex items-center gap-2 rounded-lg border border-dashed border-[#C8A24A] bg-[#FFFCF3] px-2.5 py-1.5 text-[12.5px]"><span className="min-w-0 flex-1 truncate">{f.name}</span><span className="text-[11px] text-[#8A6A1F]">{kb(f.size)}</span><button onClick={() => setPending(p => p.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}><X className="h-3.5 w-3.5 text-slate-400" /></button></div>)}
          <textarea rows={2} value={note} onChange={e => setNote(e.target.value)} maxLength={1000} placeholder="A note for your teacher (optional)" className="w-full rounded-xl border border-[#D5DCEA] px-3 py-2 text-[13px] focus:border-[#2F57E4] focus:outline-none focus:ring-2 focus:ring-[#E0E7FF]" />
          <Btn className="w-full" icon={Send} busy={busy} disabled={!pending.length && !note.trim() && !files.length} onClick={submit}>{status ? "Update hand-in" : "Hand in"}</Btn>
        </div>
      ) : !status && <p className="mt-2 text-[12.5px] text-[#6B7790]">The student hands this in from their own account.</p>}
    </div>
  );
}

/* ───────── share ───────── */
function ShareDialog({ item, onClose, onDone, say }: { item: any; onClose: () => void; onDone: (m: string) => void; say: (m: string, t?: "ok" | "err") => void }) {
  const d = useApi<any>(`/api/hw/${item.id}/co-teachers`);
  const [pick, setPick] = React.useState<number[]>([]); const [note, setNote] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const teachers: any[] = d.data?.teachers ?? [];
  const go = async () => { setBusy(true); try { const r = await api<any>(`/api/hw/${item.id}/share`, { method: "POST", body: JSON.stringify({ teacher_ids: pick, note }) }); onDone(`Shared with ${r.shared} teacher${r.shared === 1 ? "" : "s"} — they've been notified.`); } catch (e: any) { say(e.message, "err"); } finally { setBusy(false); } };
  const unshare = async (tid: number) => { try { await api(`/api/hw/${item.id}/share/${tid}`, { method: "DELETE" }); d.reload(); } catch (e: any) { say(e.message, "err"); } };
  return (
    <Overlay size="md" onClose={onClose} title="Share with colleagues" sub={d.data ? `Teachers of ${d.data.subject} in ${d.data.grade}. They can preview it and copy it into their own class.` : "Finding colleagues…"}
      footer={<><Btn kind="outline" onClick={onClose}>Close</Btn><Btn icon={Share2} busy={busy} disabled={!pick.length} onClick={go}>Share{pick.length ? ` with ${pick.length}` : ""}</Btn></>}>
      {!d.data ? <div className="h-40 animate-pulse rounded-xl bg-[#EEF1F7]" /> : teachers.length === 0 ? (
        <div className="rounded-xl border border-[#E4E8F1] bg-[#FAFBFD] p-4 text-[13px] text-[#5B677E]">No other teacher teaches {d.data.subject} in {d.data.grade} yet.</div>
      ) : (
        <div className="space-y-3">
          <ul className="space-y-1.5">
            {teachers.map(t => (
              <li key={t.id}>
                {t.shared ? (
                  <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2.5"><CheckCircle2 className="h-4 w-4 text-emerald-600" /><span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold text-[#0B1020]">{t.name}</span><span className="block truncate text-[12px] text-[#5B677E]">Already shared · teaches {t.classes}</span></span><button onClick={() => unshare(t.id)} className="text-[12px] font-semibold text-red-600 hover:underline">Stop sharing</button></div>
                ) : (
                  <label className={cn("flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors", pick.includes(t.id) ? "border-[#0E1A3F] bg-[#F5F8FF]" : "border-[#E4E8F1] hover:bg-[#FAFBFE]")}>
                    <input type="checkbox" checked={pick.includes(t.id)} onChange={e => setPick(p => e.target.checked ? [...p, t.id] : p.filter(x => x !== t.id))} className="h-4 w-4 rounded border-slate-300" />
                    <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold text-[#0B1020]">{t.name}{t.same_class && <span className="ml-1.5 rounded bg-[#EAF0FF] px-1.5 py-0.5 text-[10.5px] font-bold text-[#2343B0]">same class</span>}</span><span className="block truncate text-[12px] text-[#5B677E]">{t.role} · teaches {t.classes}</span></span>
                  </label>
                )}
              </li>
            ))}
          </ul>
          <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-[#3D4A6B]">Note (optional)</span><input className={input} value={note} onChange={e => setNote(e.target.value)} maxLength={300} placeholder="e.g. Worked well with my class — feel free to use it." /></label>
        </div>
      )}
    </Overlay>
  );
}

function CopyDialog({ item, meta, onClose, onDone, say }: { item: any; meta: any; onClose: () => void; onDone: (m: string, id: number) => void; say: (m: string, t?: "ok" | "err") => void }) {
  const options = meta.teaching.filter((p: any) => p.subject_id === item.subject_id);
  const [sec, setSec] = React.useState<number | "">(options[0]?.section_id ?? ""); const [busy, setBusy] = React.useState(false);
  const go = async () => { setBusy(true); try { const r = await api<any>(`/api/hw/${item.id}/copy`, { method: "POST", body: JSON.stringify({ section_id: sec }) }); onDone("Copied into your class as a draft — check the dates, then publish.", r.id); } catch (e: any) { say(e.message, "err"); } finally { setBusy(false); } };
  return (
    <Overlay size="md" onClose={onClose} title="Copy to my class" sub={`“${item.title}” · ${item.subject}`} footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn icon={Copy} busy={busy} disabled={!sec} onClick={go}>Copy as draft</Btn></>}>
      {options.length === 0 ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-[13px] text-amber-900">You don&apos;t teach {item.subject} in any class, so there is nowhere to copy it.</div> : (
        <div className="space-y-2">{options.map((p: any) => (
          <label key={p.section_id} className={cn("flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5", sec === p.section_id ? "border-[#0E1A3F] bg-[#F5F8FF]" : "border-[#E4E8F1] hover:bg-[#FAFBFE]")}>
            <input type="radio" name="sec" checked={sec === p.section_id} onChange={() => setSec(p.section_id)} className="h-4 w-4" /><span className="text-[13.5px] font-semibold text-[#0B1020]">{p.label}</span></label>))}
          <p className="pt-1 text-[12px] text-[#6B7790]">Instructions and files are copied. Your copy starts as a draft, so nothing reaches learners until you publish.</p>
        </div>
      )}
    </Overlay>
  );
}
