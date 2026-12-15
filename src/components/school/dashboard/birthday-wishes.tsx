"use client";
/* Birthday wishes — from the dashboard "Birthdays today" card. Pick who to wish, check the default message,
 * choose a card design (each card carries the person's name, from the school), and send. Class teachers are
 * told about their students' birthdays at the same time. */
import * as React from "react";
import { Cake, Send, Check, Printer, Users, GraduationCap, Bell, Loader2, X, PartyPopper, Settings2 } from "lucide-react";
import { api } from "@/lib/school/api";
import { printDocumentHtml } from "@/lib/school/print";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const THEMES: Record<string, { label: string; bg: string; ink: string; accent: string; deco: string }> = {
  confetti: { label: "Confetti", bg: "#FFF7ED", ink: "#7C2D12", accent: "#EA580C", deco: "confetti" },
  balloons: { label: "Balloons", bg: "#EEF2FF", ink: "#1E1B4B", accent: "#4F46E5", deco: "balloons" },
  classic: { label: "Classic", bg: "#0F1E45", ink: "#FFFFFF", accent: "#F5C451", deco: "stars" },
  garden: { label: "Garden", bg: "#ECFDF5", ink: "#064E3B", accent: "#059669", deco: "flowers" },
};
const esc = (s: string) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/** The birthday card as SVG — used for the on-screen preview and for printing. */
export function cardSvg(p: { name: string; line?: string; message: string; school: string; theme: string; age?: number | null }) {
  const t = THEMES[p.theme] || THEMES.confetti;
  const words = p.message.split(/\s+/); const lines: string[] = []; let cur = "";
  for (const w of words) { if ((cur + " " + w).trim().length > 58) { lines.push(cur.trim()); cur = w; } else cur += " " + w; }
  if (cur.trim()) lines.push(cur.trim());
  const deco: string[] = [];
  const rnd = (i: number) => ((i * 9301 + 49297) % 233280) / 233280;
  if (t.deco === "confetti") for (let i = 0; i < 46; i++) deco.push(`<rect x="${(rnd(i) * 600).toFixed(0)}" y="${(rnd(i + 99) * 120).toFixed(0)}" width="8" height="4" rx="1" fill="${["#F97316", "#FACC15", "#22C55E", "#3B82F6", "#EC4899"][i % 5]}" transform="rotate(${(rnd(i + 7) * 180).toFixed(0)} ${(rnd(i) * 600).toFixed(0)} ${(rnd(i + 99) * 120).toFixed(0)})" opacity=".85"/>`);
  if (t.deco === "balloons") [[60, 70, "#F472B6"], [110, 50, "#60A5FA"], [520, 60, "#FBBF24"], [565, 85, "#34D399"]].forEach(([x, y, c]) => deco.push(`<ellipse cx="${x}" cy="${y}" rx="24" ry="30" fill="${c}"/><path d="M${x} ${Number(y) + 30} q6 30 -4 60" stroke="${c}" fill="none" stroke-width="1.5"/>`));
  if (t.deco === "stars") for (let i = 0; i < 30; i++) deco.push(`<circle cx="${(rnd(i) * 600).toFixed(0)}" cy="${(rnd(i + 50) * 380).toFixed(0)}" r="${(rnd(i + 3) * 2 + 0.6).toFixed(1)}" fill="#F5C451" opacity=".7"/>`);
  if (t.deco === "flowers") [[50, 50], [560, 60], [70, 340], [540, 330]].forEach(([x, y], i) => { for (let k = 0; k < 6; k++) deco.push(`<ellipse cx="${x + Math.cos(k) * 12}" cy="${y + Math.sin(k) * 12}" rx="9" ry="5" fill="${i % 2 ? "#F9A8D4" : "#FDE68A"}" transform="rotate(${k * 60} ${x} ${y})"/>`); deco.push(`<circle cx="${x}" cy="${y}" r="5" fill="#059669"/>`); });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 380" width="100%" style="display:block;border-radius:14px">
  <rect width="600" height="380" rx="16" fill="${t.bg}"/>${deco.join("")}
  <rect x="18" y="18" width="564" height="344" rx="12" fill="none" stroke="${t.accent}" stroke-width="2" stroke-dasharray="2 6" opacity=".6"/>
  <text x="300" y="112" text-anchor="middle" font-family="Georgia,serif" font-size="20" fill="${t.accent}" letter-spacing="4">HAPPY BIRTHDAY</text>
  <text x="300" y="160" text-anchor="middle" font-family="Georgia,serif" font-size="38" font-weight="700" fill="${t.ink}">${esc(p.name)}</text>
  ${p.line ? `<text x="300" y="186" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="13" fill="${t.ink}" opacity=".75">${esc(p.line)}</text>` : ""}
  ${p.age ? `<circle cx="520" cy="130" r="30" fill="${t.accent}"/><text x="520" y="139" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="24" font-weight="700" fill="#fff">${p.age}</text>` : ""}
  ${lines.slice(0, 5).map((l, i) => `<text x="300" y="${222 + i * 20}" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="14" fill="${t.ink}">${esc(l)}</text>`).join("")}
  <text x="300" y="342" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="12" font-weight="700" fill="${t.accent}">— With love from ${esc(p.school)} —</text>
</svg>`;
}
const fill = (tpl: string, p: any, school: string) => String(tpl || "").replaceAll("{first_name}", p.first_name || p.name).replaceAll("{name}", p.name)
  .replaceAll("{school}", school).replaceAll("{class}", p.class || "").replaceAll("{age}", p.age ? String(p.age) : "");

export function BirthdayWishesModal({ onClose, onSent }: { onClose: () => void; onSent?: () => void }) {
  const [d, setD] = React.useState<any>(null); const [err, setErr] = React.useState("");
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [msgS, setMsgS] = React.useState(""); const [msgT, setMsgT] = React.useState("");
  const [theme, setTheme] = React.useState("confetti");
  const [channels, setChannels] = React.useState<Set<string>>(new Set(["app", "sms"]));
  const [inform, setInform] = React.useState(true);
  const [focus, setFocus] = React.useState<string>("");
  const [busy, setBusy] = React.useState(false); const [saving, setSaving] = React.useState(false);
  const [result, setResult] = React.useState<any>(null);
  const load = React.useCallback(() => api<any>("/api/birthdays/today").then(r => {
    setD(r); setMsgS(r.settings?.template || ""); setMsgT(r.settings?.staff_template || ""); setTheme(r.settings?.theme || "confetti"); setInform(r.settings?.auto_inform !== 0);
    const pending = [...r.students.filter((x: any) => !x.wished_at).map((x: any) => `student:${x.id}`), ...r.staff.filter((x: any) => !x.wished_at).map((x: any) => `staff:${x.id}`)];
    setSel(new Set(pending)); setFocus(pending[0] || (r.staff[0] ? `staff:${r.staff[0].id}` : r.students[0] ? `student:${r.students[0].id}` : ""));
  }).catch(e => setErr(e.message)), []);
  React.useEffect(() => { load(); }, [load]);
  React.useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);

  const people: any[] = d ? [...d.staff, ...d.students] : [];
  const byKey = (k: string) => people.find(p => `${p.kind}:${p.id}` === k);
  const fp = byKey(focus) || people[0];
  const previewMsg = fp ? fill(fp.kind === "staff" ? msgT : msgS, fp, d?.school || "our school") : "";
  const toggle = (k: string) => setSel(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const chosen = [...sel].map(byKey).filter(Boolean);
  const nStu = chosen.filter((p: any) => p.kind === "student").length; const nStaff = chosen.length - nStu;
  const teachers = new Set(chosen.filter((p: any) => p.kind === "student" && p.class_teacher_id).map((p: any) => p.class_teacher_id)).size;

  const send = async () => {
    setBusy(true);
    try {
      const r = await api<any>("/api/birthdays/wish", { method: "POST", body: JSON.stringify({
        student_ids: chosen.filter((p: any) => p.kind === "student").map((p: any) => p.id), staff_ids: chosen.filter((p: any) => p.kind === "staff").map((p: any) => p.id),
        message: msgS, staff_message: msgT, theme, channels: [...channels], inform_teachers: inform }) });
      setResult(r); toast({ title: "Birthday wishes sent 🎉", description: r.message }); load(); onSent?.();
    } catch (e: any) { toast({ title: "Could not send", description: e.message, variant: "destructive" }); } finally { setBusy(false); }
  };
  const saveDefaults = async () => {
    setSaving(true);
    try { const r = await api<any>("/api/birthdays/settings", { method: "PUT", body: JSON.stringify({ template: msgS, staff_template: msgT, theme, auto_inform: inform }) }); toast({ title: "Saved", description: r.message }); }
    catch (e: any) { toast({ title: "Could not save", description: e.message, variant: "destructive" }); } finally { setSaving(false); }
  };
  const printCards = () => {
    const list = chosen.length ? chosen : people;
    const html = `<style>@page{size:A5 landscape;margin:10mm}body{margin:0;font-family:Helvetica,Arial,sans-serif}.c{page-break-after:always;padding:6mm}</style>` +
      list.map((p: any) => `<div class="c">${cardSvg({ name: p.name, line: p.kind === "student" ? p.class : p.role, message: fill(p.kind === "staff" ? msgT : msgS, p, d.school), school: d.school, theme, age: p.kind === "student" ? p.age : null })}</div>`).join("");
    printDocumentHtml(html, "Birthday cards");
  };

  const Row = ({ p }: { p: any }) => {
    const k = `${p.kind}:${p.id}`;
    return (
      <div onClick={() => setFocus(k)} className={cn("flex cursor-pointer items-center gap-2.5 rounded-xl border px-2.5 py-2", focus === k ? "border-rose-300 bg-rose-50/60" : "border-lx-border hover:bg-slate-50")}>
        <input type="checkbox" aria-label={`Wish ${p.name}`} checked={sel.has(k)} onChange={() => toggle(k)} onClick={e => e.stopPropagation()} className="h-4 w-4 accent-rose-500" />
        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-bold", p.kind === "staff" ? "bg-indigo-50 text-indigo-600" : "bg-rose-50 text-rose-600")}>{p.name.charAt(0)}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold text-lx-navy">{p.name}</span>
          <span className="block truncate text-[11.5px] text-slate-500">{p.kind === "student" ? `${p.class}${p.age ? ` · turns ${p.age}` : ""}${p.class_teacher ? ` · CT ${p.class_teacher}` : ""}` : `${p.role}${p.age ? ` · turns ${p.age}` : ""}`}</span></span>
        {p.wished_at && <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700"><Check className="h-3 w-3" />Wished</span>}
      </div>
    );
  };
  const Chan = ({ k, label }: { k: string; label: string }) => (
    <button type="button" onClick={() => setChannels(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); if (!n.size) n.add("app"); return n; })}
      className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", channels.has(k) ? "border-rose-300 bg-rose-50 text-rose-700" : "border-lx-border text-slate-500 hover:bg-slate-50")}>{channels.has(k) && <Check className="mr-1 inline h-3 w-3" />}{label}</button>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Send birthday wishes">
      <div className="absolute inset-0 bg-lx-navy/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-lx-border px-5 py-3.5">
          <div><div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-rose-500"><PartyPopper className="h-3.5 w-3.5" />Birthdays today{d ? ` · ${people.length}` : ""}</div>
            <h2 className="text-[16px] font-bold text-lx-navy">Send birthday wishes from the school</h2>
            <p className="text-[12.5px] text-slate-500">Each person gets the message and a birthday card with their name. Class teachers are told about their students' birthdays.</p></div>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </header>
        {err ? <div className="p-8 text-center text-[13px] text-red-600">{err}</div> : !d ? <div className="flex items-center justify-center gap-2 p-16 text-[13px] text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Loading today's birthdays…</div> : !people.length ?
          <div className="p-12 text-center text-[13px] text-slate-500"><Cake className="mx-auto mb-2 h-8 w-8 text-rose-300" />No birthdays today.</div> : (
          <div className="lx-scroll grid flex-1 gap-4 overflow-y-auto p-4 lg:grid-cols-[330px_1fr]">
            <div className="space-y-3">
              <div className="flex items-center justify-between"><span className="text-[12px] font-bold text-lx-navy">{sel.size} of {people.length} selected</span>
                <span className="flex gap-2 text-[12px]"><button className="font-semibold text-lx-primary" onClick={() => setSel(new Set(people.filter(p => !p.wished_at).map(p => `${p.kind}:${p.id}`)))}>Select not yet wished</button><button className="text-slate-500" onClick={() => setSel(new Set())}>Clear</button></span></div>
              {d.staff.length > 0 && <div><div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400"><Users className="h-3.5 w-3.5" />Staff ({d.staff.length})</div><div className="space-y-1.5">{d.staff.map((p: any) => <Row key={`s${p.id}`} p={p} />)}</div></div>}
              {d.students.length > 0 && <div><div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400"><GraduationCap className="h-3.5 w-3.5" />Students ({d.students.length})</div><div className="space-y-1.5">{d.students.map((p: any) => <Row key={`p${p.id}`} p={p} />)}</div></div>}
            </div>
            <div className="space-y-3">
              <div className="rounded-xl bg-slate-100 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-500">Card preview · {fp?.name}</span>
                  <div className="flex gap-1">{Object.entries(THEMES).map(([k, t]) => <button key={k} onClick={() => setTheme(k)} className={cn("flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold", theme === k ? "border-lx-navy bg-white text-lx-navy" : "border-transparent text-slate-500 hover:bg-white")}><span className="h-3 w-3 rounded-full" style={{ background: t.accent }} />{t.label}</button>)}</div></div>
                {fp && <div className="mx-auto max-w-[560px]" dangerouslySetInnerHTML={{ __html: cardSvg({ name: fp.name, line: fp.kind === "student" ? fp.class : fp.role, message: previewMsg, school: d.school, theme, age: fp.kind === "student" ? fp.age : null }) }} />}
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <label className="block"><span className="mb-1 block text-[12px] font-semibold text-lx-navy">Message to students (sent to parents)</span>
                  <textarea className="h-28 w-full rounded-lg border border-lx-border px-3 py-2 text-[12.5px] focus:border-lx-primary focus:outline-none" value={msgS} onChange={e => setMsgS(e.target.value)} /></label>
                <label className="block"><span className="mb-1 block text-[12px] font-semibold text-lx-navy">Message to staff</span>
                  <textarea className="h-28 w-full rounded-lg border border-lx-border px-3 py-2 text-[12.5px] focus:border-lx-primary focus:outline-none" value={msgT} onChange={e => setMsgT(e.target.value)} /></label>
              </div>
              <div className="text-[11.5px] text-slate-500">Personalise with <code className="rounded bg-slate-100 px-1">{"{first_name}"}</code> <code className="rounded bg-slate-100 px-1">{"{class}"}</code> <code className="rounded bg-slate-100 px-1">{"{age}"}</code> <code className="rounded bg-slate-100 px-1">{"{school}"}</code></div>
              <div className="flex flex-wrap items-center gap-2"><span className="text-[12px] font-semibold text-lx-navy">Send by</span><Chan k="app" label="App notification" /><Chan k="sms" label="SMS" /><Chan k="whatsapp" label="WhatsApp" /><Chan k="email" label="Email" /></div>
              <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12.5px] text-amber-900">
                <input type="checkbox" checked={inform} onChange={e => setInform(e.target.checked)} className="mt-0.5 h-4 w-4 accent-amber-600" />
                <span><b className="flex items-center gap-1"><Bell className="h-3.5 w-3.5" />Inform class teachers</b>Each class teacher gets a notification listing their students who have a birthday today{nStu ? ` (${teachers} teacher${teachers === 1 ? "" : "s"} for the ${nStu} selected student${nStu === 1 ? "" : "s"})` : ""}.</span>
              </label>
              {result && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-900"><b>{result.message}</b>{result.skipped?.length ? <div className="mt-0.5 text-[11.5px]">Skipped: {result.skipped.join(", ")}</div> : null}</div>}
            </div>
          </div>)}
        <footer className="flex flex-wrap items-center gap-2 border-t border-lx-border px-5 py-3">
          {d?.can_send && people.length > 0 && <button onClick={saveDefaults} disabled={saving} className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-semibold text-slate-600 hover:bg-slate-100"><Settings2 className="h-4 w-4" />{saving ? "Saving…" : "Save as default message"}</button>}
          <span className="flex-1" />
          {people.length > 0 && <button onClick={printCards} className="flex items-center gap-1.5 rounded-lg border border-lx-border px-3 py-2 text-[12.5px] font-semibold text-lx-navy hover:bg-slate-50"><Printer className="h-4 w-4" />Print cards</button>}
          <button onClick={onClose} className="rounded-lg border border-lx-border px-3 py-2 text-[12.5px] font-semibold text-slate-600 hover:bg-slate-50">Close</button>
          {d?.can_send && people.length > 0 && <button onClick={send} disabled={busy || !sel.size} className="flex items-center gap-1.5 rounded-lg bg-rose-500 px-4 py-2 text-[12.5px] font-bold text-white hover:bg-rose-600 disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Send wishes{sel.size ? ` to ${[nStaff && `${nStaff} staff`, nStu && `${nStu} student${nStu === 1 ? "" : "s"}`].filter(Boolean).join(" + ")}` : ""}</button>}
        </footer>
      </div>
    </div>
  );
}
