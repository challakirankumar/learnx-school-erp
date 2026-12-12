"use client";
// ID Card Generator — Student_Directory_Student360_Architecture.pdf §8.
// Three-column workspace: front form · back form · live preview (Front/Back toggle)
// with Save-to-profile / Download PNG / Print / Send + durable issuance history.
import * as React from "react";
import {
  ArrowLeft, Upload, Save, Download, Printer, Send, IdCard, Loader2, ImageIcon, QrCode,
} from "lucide-react";
import { Panel, Button, Field, inputCls, StatusChip, EmptyState, TabBar } from "../shared";
import { DocPage, DocPreview } from "../doc-preview";
import { api } from "@/lib/school/api";
import { toast } from "@/hooks/use-toast";
import { useApp } from "@/lib/school/store";
import { cn } from "@/lib/utils";

type Any = Record<string, any>;

/* ---------- Card visual (shared by preview, print and history) ---------- */
export function CardFace({ face, front, back, school, qrSrc, compact }: { face: "front" | "back"; front: Any; back: Any; school: Any; qrSrc?: string | null; compact?: boolean }) {
  const initials = String(front.name || "?").split(" ").map((x: string) => x[0]).slice(0, 2).join("").toUpperCase();
  const s = compact ? 0.78 : 1;
  return (
    <div className="mx-auto overflow-hidden rounded-[12px] border border-slate-300 bg-white" style={{ width: 344 * s, boxShadow: "0 2px 6px rgba(0,0,0,0.10)" }}>
      <div className="flex items-center justify-between bg-gradient-to-r from-[#3048B8] to-[#1e2f7a] px-4 py-2.5 text-white">
        <div>
          <div className="text-[13px] font-bold tracking-wide">{school["school.name"] || "Silver Oak High School"}</div>
          <div className="text-[8.5px] text-white/75">{school["school.affiliation_no"] ? `Affiliation ${school["school.affiliation_no"]} · ` : "Affiliated to CBSE · "}Session {school["school.session"] || "2026-27"}</div>
        </div>
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15 text-[11px] font-bold">SOHS</span>
      </div>
      {face === "front" ? (
        <div className="flex gap-4 px-4 py-4">
          <div className="flex flex-col items-center gap-2">
            {front.photo
              ? <img src={front.photo} alt="Student" className="h-[74px] w-[74px] rounded-full border-[3px] border-[#3048B8]/25 object-cover" />
              : <span className="flex h-[74px] w-[74px] items-center justify-center rounded-full border-[3px] border-[#3048B8]/25 bg-[#EEF2FF] text-[22px] font-bold text-[#3048B8]">{initials}</span>}
            {front.roll_no ? <span className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-[9px] font-bold text-[#3048B8]">ROLL NO {front.roll_no}</span> : null}
          </div>
          <div className="min-w-0 flex-1 space-y-[5px] py-0.5 text-[10.5px] text-slate-700">
            <div className="text-[14px] font-bold leading-tight text-[#172B55]">{front.name || "—"}</div>
            <div className="text-[10px] font-semibold text-[#3048B8]">Class {front.grade || "—"} · Section {front.section || "—"}</div>
            {[["Student code", front.code], ["Date of birth", front.dob], ["Blood group", front.blood_group || "—"],
              ["House address", front.house_address || "—"], ["Valid till", front.valid_till || "—"]].map(([k, v]) => (
              <div key={k as string} className="flex gap-1.5"><span className="inline-block w-[86px] shrink-0 font-semibold text-slate-400">{k}</span><span className="min-w-0 flex-1 truncate font-medium">{v || "—"}</span></div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-[5px] px-4 py-4 text-[10.5px] text-slate-700">
          {[["Guardian", back.guardian_name], ["Guardian mobile", back.guardian_mobile], ["Guardian email", back.guardian_email],
            ["Emergency contact", back.emergency_contact], ["Bus route", back.bus_route], ["Allergies", back.allergies]].map(([k, v]) => (
            <div key={k as string} className="flex gap-1.5"><span className="inline-block w-[100px] shrink-0 font-semibold text-slate-400">{k}</span><span className="min-w-0 flex-1 font-medium">{v || "—"}</span></div>
          ))}
          <div className="flex items-end justify-between pt-2">
            <div className="text-[8px] leading-snug text-slate-500">{school["school.address"] || "School office"}<br />{school["school.phone"] || ""}<br />If found, please return to the school office</div>
            {qrSrc
              ? <img src={qrSrc} alt="Verification QR" className="h-[72px] w-[72px]" />
              : <div className="flex h-[72px] w-[72px] flex-col items-center justify-center rounded-md border border-dashed border-slate-300 text-center text-[7px] leading-tight text-slate-400">QR generated<br />on issue</div>}
          </div>
        </div>
      )}
      {face === "front" && (
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2">
          <div className="text-[7.5px] leading-tight text-slate-500">Valid till {front.valid_till || "—"} · Session {school["school.session"] || "2026-27"}<br />If found, please return to the school office</div>
          <div className="flex items-center gap-2">
            <div className="h-[18px] w-[52px]" style={{ backgroundImage: "repeating-linear-gradient(0deg,#172B55 0 2px,#fff 2px 3px,#3048B8 3px 5px,#fff 5px 6px)" }} />
            <div className="h-[26px] w-[26px] shrink-0 rounded-[4px] bg-[#172B55]" />
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Canvas painter — real PNG export (no page screenshots) ---------- */
async function paintCardToBlob(face: "front" | "back", front: Any, back: Any, school: Any, qrImg: HTMLImageElement | null): Promise<Blob> {
  const S = 3, W = 344 * S, H = 216 * S;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  const r = 12 * S;
  ctx.beginPath(); ctx.moveTo(r, 0); ctx.arcTo(W, 0, W, H, r); ctx.arcTo(W, H, 0, H, r); ctx.arcTo(0, H, 0, 0, r); ctx.arcTo(0, 0, W, 0, r); ctx.closePath(); ctx.clip();
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
  // header band
  const grad = ctx.createLinearGradient(0, 0, W, 0); grad.addColorStop(0, "#3048B8"); grad.addColorStop(1, "#1e2f7a");
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, 46 * S);
  ctx.fillStyle = "#fff"; ctx.font = `bold ${13 * S}px Arial, sans-serif`; ctx.textBaseline = "middle";
  ctx.fillText(String(school["school.name"] || "Silver Oak High School"), 16 * S, 16 * S);
  ctx.font = `${8.5 * S}px Arial, sans-serif`; ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.fillText(`${school["school.affiliation_no"] ? `Affiliation ${school["school.affiliation_no"]} · ` : "Affiliated to CBSE · "}Session ${school["school.session"] || "2026-27"}`, 16 * S, 32 * S);
  const badgeW = 44 * S; ctx.fillStyle = "rgba(255,255,255,0.15)";
  ctx.beginPath(); ctx.roundRect(W - badgeW - 12 * S, 8 * S, badgeW, 30 * S, 8); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = `bold ${11 * S}px Arial, sans-serif`; ctx.textAlign = "center"; ctx.fillText("SOHS", W - badgeW / 2 - 12 * S, 23 * S); ctx.textAlign = "left";
  const row = (k: string, v: string, x: number, y: number, wk = 86) => {
    ctx.font = `600 ${10.5 * S}px Arial, sans-serif`; ctx.fillStyle = "#94A3B8"; ctx.fillText(k, x, y);
    ctx.font = `500 ${10.5 * S}px Arial, sans-serif`; ctx.fillStyle = "#334155"; ctx.fillText(String(v || "—"), x + wk * S, y);
  };
  if (face === "front") {
    // photo
    const pcx = 16 * S + 37 * S, pcy = 60 * S + 37 * S, pr = 37 * S;
    ctx.save(); ctx.beginPath(); ctx.arc(pcx, pcy, pr, 0, Math.PI * 2); ctx.clip();
    if (front.photo) { try { ctx.drawImage(await img(front.photo), pcx - pr, pcy - pr, pr * 2, pr * 2); } catch { /* ignore */ } }
    else { ctx.fillStyle = "#EEF2FF"; ctx.fillRect(pcx - pr, pcy - pr, pr * 2, pr * 2); ctx.fillStyle = "#3048B8"; ctx.font = `bold ${22 * S}px Arial, sans-serif`; ctx.textAlign = "center"; ctx.fillText(String(front.name || "?").split(" ").map((x: string) => x[0]).slice(0, 2).join("").toUpperCase(), pcx, pcy); ctx.textAlign = "left"; }
    ctx.restore();
    ctx.beginPath(); ctx.arc(pcx, pcy, pr + 2 * S, 0, Math.PI * 2); ctx.strokeStyle = "rgba(48,72,184,0.25)"; ctx.lineWidth = 3 * S; ctx.stroke();
    const tx = 100 * S;
    ctx.fillStyle = "#172B55"; ctx.font = `bold ${14 * S}px Arial, sans-serif`; ctx.fillText(String(front.name || "—"), tx, 66 * S);
    ctx.fillStyle = "#3048B8"; ctx.font = `600 ${10 * S}px Arial, sans-serif`; ctx.fillText(`Class ${front.grade || "—"} · Section ${front.section || "—"}`, tx, 82 * S);
    row("Student code", front.code, tx, 100 * S); row("Date of birth", front.dob, tx, 114 * S);
    row("Blood group", front.blood_group, tx, 128 * S); row("House address", front.house_address, tx, 142 * S, 96);
    row("Valid till", front.valid_till, tx, 156 * S);
    if (front.roll_no) { ctx.fillStyle = "#EEF2FF"; ctx.beginPath(); ctx.roundRect(16 * S, 148 * S, 74 * S, 16 * S, 8); ctx.fill(); ctx.fillStyle = "#3048B8"; ctx.font = `bold ${9 * S}px Arial, sans-serif`; ctx.textAlign = "center"; ctx.fillText(`ROLL NO ${front.roll_no}`, 16 * S + 37 * S, 156 * S); ctx.textAlign = "left"; }
    // footer
    const fy = H - 16 * S;
    ctx.strokeStyle = "#E2E8F0"; ctx.lineWidth = S; ctx.beginPath(); ctx.moveTo(0, fy - 12 * S); ctx.lineTo(W, fy - 12 * S); ctx.stroke();
    ctx.fillStyle = "#64748B"; ctx.font = `${7.5 * S}px Arial, sans-serif`;
    ctx.fillText(`Valid till ${front.valid_till || "—"} · Session ${school["school.session"] || "2026-27"}`, 16 * S, fy - 4 * S);
    ctx.fillText("If found, please return to the school office", 16 * S, fy + 5 * S);
    for (let i = 0; i < 26; i++) { ctx.fillStyle = i % 4 < 2 ? "#172B55" : (i % 4 === 2 ? "#3048B8" : "#fff"); ctx.fillRect(W - 68 * S + i * (1.8 * S), fy - 10 * S, 1.8 * S, 18 * S); }
    ctx.fillStyle = "#172B55"; ctx.beginPath(); ctx.roundRect(W - 26 * S, fy - 10 * S, 14 * S, 18 * S, 3); ctx.fill();
  } else {
    row("Guardian", back.guardian_name, 16 * S, 66 * S, 100); row("Guardian mobile", back.guardian_mobile, 16 * S, 84 * S, 100);
    row("Guardian email", back.guardian_email, 16 * S, 102 * S, 100); row("Emergency contact", back.emergency_contact, 16 * S, 120 * S, 100);
    row("Bus route", back.bus_route, 16 * S, 138 * S, 100); row("Allergies", back.allergies, 16 * S, 156 * S, 100);
    ctx.fillStyle = "#64748B"; ctx.font = `${8 * S}px Arial, sans-serif`;
    ctx.fillText(String(school["school.address"] || "School office"), 16 * S, 186 * S);
    if (qrImg) {
      const qs = 66 * S; ctx.drawImage(qrImg, W - qs - 14 * S, H - qs - 18 * S, qs, qs);
      ctx.fillStyle = "#94A3B8"; ctx.font = `${7 * S}px Arial, sans-serif`; ctx.textAlign = "center";
      ctx.fillText("Scan to verify", W - qs / 2 - 14 * S, H - 12 * S); ctx.textAlign = "left";
    } else { ctx.strokeStyle = "#CBD5E1"; ctx.setLineDash([4 * S, 4 * S]); ctx.strokeRect(W - 80 * S, H - 84 * S, 66 * S, 66 * S); ctx.setLineDash([]); }
  }
  return await new Promise<Blob>(res => cv.toBlob(b => res(b!), "image/png"));
}
function img(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

/* ---------- Workspace ---------- */
export function IdCardGenerator({ id }: { id: number }) {
  const navigate = useApp(s => s.navigate);
  const [d, setD] = React.useState<Any | null>(null);
  const [err, setErr] = React.useState("");
  const [face, setFace] = React.useState<"front" | "back">("front");
  const [front, setFront] = React.useState<Any>({});
  const [back, setBack] = React.useState<Any>({});
  const [cards, setCards] = React.useState<Any[]>([]);
  const [printOpen, setPrintOpen] = React.useState(false);
  const [sendOpen, setSendOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const load = React.useCallback(async () => {
    try {
      const r = await api<any>(`/api/students/${id}/360`);
      if (r.ok === false) throw new Error(r.error);
      setD(r);
      const st = r.student, ex = r.extras || {};
      setFront({
        photo: ex.photo || null, name: st.name, code: st.admission_no, grade: st.grade, section: st.section,
        roll_no: st.roll_no, blood_group: st.blood_group, dob: st.dob,
        house_address: ex.house_address || "", valid_till: ex.valid_till || "31 Mar 2027",
      });
      setBack({
        guardian_name: st.guardian, guardian_mobile: st.guardian_phone, guardian_email: st.guardian_email,
        emergency_contact: ex.emergency_contact || "", bus_route: r.transport?.assigned ? r.transport.route : "Not assigned",
        allergies: ex.allergies || "None on file",
      });
      const c = await api<any>(`/api/students/${id}/id-cards`);
      setCards(c.cards || []);
    } catch (e: any) { setErr(e.message || "Failed to load"); }
  }, [id]);
  React.useEffect(() => { load(); }, [load]);

  const school = d?.school || {};
  const latestCard = cards[0] || null;
  const qrSrc = latestCard ? `/api/idcard/qr?card=${latestCard.id}&w=160` : null;
  const setF = (k: string, v: any) => setFront(p => ({ ...p, [k]: v }));
  const setB = (k: string, v: any) => setBack(p => ({ ...p, [k]: v }));

  const onPhoto = (f: File | null) => {
    if (!f) return;
    if (!["image/jpeg", "image/png"].includes(f.type)) return toast({ title: "Photo must be a JPG or PNG file" });
    if (f.size > 2 * 1024 * 1024) return toast({ title: "Photo exceeds the 2 MB limit", description: `This file is ${(f.size / 1024 / 1024).toFixed(1)} MB.` });
    const rd = new FileReader();
    rd.onload = () => setF("photo", String(rd.result));
    rd.readAsDataURL(f);
  };

  const save = async () => {
    setBusy("save");
    try {
      const nameParts = String(front.name || "").trim().split(/\s+/);
      const r = await api<any>(`/api/students/${id}/profile`, {
        method: "PATCH",
        body: JSON.stringify({
          student: { first_name: nameParts[0], last_name: nameParts.slice(1).join(" ") || null, blood_group: front.blood_group, dob: front.dob },
          guardian: { full_name: back.guardian_name, phone: back.guardian_mobile, email: back.guardian_email },
          extras: { house_address: front.house_address, valid_till: front.valid_till, emergency_contact: back.emergency_contact, allergies: back.allergies, photo: front.photo },
        }),
      });
      if (r.ok === false) throw new Error(r.error);
      toast({ title: "Details saved to profile", description: "Editable card values now live on the student record. Issue & send from the actions below to record a card version." });
      await load();
    } catch (e: any) { toast({ title: "Save failed", description: e.message }); }
    finally { setBusy(null); }
  };

  const issue = async (): Promise<Any> => {
    const r = await api<any>(`/api/students/${id}/id-cards`, { method: "POST", body: JSON.stringify({ front, back }) });
    if (r.ok === false) throw new Error(r.error);
    return r;
  };

  const download = async () => {
    setBusy("download");
    try {
      let qrImg: HTMLImageElement | null = null;
      if (latestCard) { try { qrImg = await img(`/api/idcard/qr?card=${latestCard.id}&fmt=png&w=240`); } catch { /* placeholder */ } }
      const blob = await paintCardToBlob(face, front, back, school, qrImg);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `id-card-${front.code || id}-${face}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast({ title: `ID card (${face}) downloaded as PNG` });
    } catch (e: any) { toast({ title: "Download failed", description: e.message }); }
    finally { setBusy(null); }
  };

  const doSend = async (channels: string[]) => {
    setBusy("send");
    try {
      const issued = await issue();
      const r = await api<any>(`/api/students/${id}/id-cards/${issued.id}/send`, { method: "POST", body: JSON.stringify({ channels }) });
      if (r.ok === false) throw new Error(r.error);
      toast({ title: `Card #${issued.id} sent`, description: r.message });
      setSendOpen(false);
      await load();
    } catch (e: any) { toast({ title: "Send failed", description: e.message }); }
    finally { setBusy(null); }
  };

  if (err) return <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">{err}</div>;
  if (!d) return <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-lx-ink"><Loader2 className="h-4 w-4 animate-spin text-lx-primary" />Loading ID Card Generator…</div>;

  return (
    <div className="space-y-4">
      {/* header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-lx-border bg-white px-4 py-3 shadow-[0_1px_2px_rgba(23,43,85,0.04)]">
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="outline" size="sm" icon={ArrowLeft} onClick={() => navigate("students", "profile", { id }, d.student.name)}>Back to profile</Button>
          <div className="min-w-0">
            <h1 className="truncate text-[17px] font-bold text-lx-navy">ID Card Generator — {d.student.name}</h1>
            <div className="text-[12px] text-lx-ink">{d.student.admission_no} · {d.student.grade} · {d.student.section} · Roll {d.student.roll_no ?? "—"}</div>
          </div>
        </div>
        <StatusChip status={d.student.status} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        {/* FRONT FORM */}
        <Panel title="Front of card" subtitle="Auto-filled from the student profile; editable">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              {front.photo
                ? <img src={front.photo} alt="Student" className="h-16 w-16 rounded-full border-2 border-[#3048B8]/25 object-cover" />
                : <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#EEF2FF] text-[18px] font-bold text-[#3048B8]">{String(front.name || "?").split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</span>}
              <div className="min-w-0 flex-1">
                <button onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-lx-border bg-white px-3 py-2 text-[12px] font-semibold text-lx-navy shadow-sm hover:border-[#B9C8EA]">
                  <Upload className="h-3.5 w-3.5 text-lx-primary" />Upload photo (JPG/PNG · max 2 MB)
                </button>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png" className="hidden" onChange={e => onPhoto(e.target.files?.[0] || null)} />
                {front.photo && <button className="ml-2 text-[11.5px] font-medium text-red-500" onClick={() => setF("photo", null)}>Remove</button>}
              </div>
            </div>
            <Field label="Student name" required><input className={inputCls} value={front.name || ""} onChange={e => setF("name", e.target.value)} /></Field>
            <Field label="Student code" required hint="Admission number — permanent"><input className={inputCls} value={front.code || ""} onChange={e => setF("code", e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Grade"><input className={inputCls} value={front.grade || ""} onChange={e => setF("grade", e.target.value)} /></Field>
              <Field label="Section"><input className={inputCls} value={front.section || ""} onChange={e => setF("section", e.target.value)} /></Field>
              <Field label="Roll no."><input className={inputCls} value={front.roll_no ?? ""} onChange={e => setF("roll_no", e.target.value)} /></Field>
              <Field label="Blood group"><input className={inputCls} value={front.blood_group || ""} onChange={e => setF("blood_group", e.target.value)} /></Field>
            </div>
            <Field label="Date of birth"><input type="date" className={inputCls} value={front.dob || ""} onChange={e => setF("dob", e.target.value)} /></Field>
            <Field label="House address"><textarea className={inputCls + " min-h-[52px]"} value={front.house_address || ""} onChange={e => setF("house_address", e.target.value)} /></Field>
            <Field label="Valid till"><input className={inputCls} value={front.valid_till || ""} onChange={e => setF("valid_till", e.target.value)} placeholder="31 Mar 2027" /></Field>
          </div>
        </Panel>

        {/* BACK FORM */}
        <Panel title="Back of card" subtitle="Guardian & safety details + verification QR">
          <div className="space-y-3">
            <Field label="Guardian name"><input className={inputCls} value={back.guardian_name || ""} onChange={e => setB("guardian_name", e.target.value)} /></Field>
            <Field label="Guardian mobile"><input className={inputCls} value={back.guardian_mobile || ""} onChange={e => setB("guardian_mobile", e.target.value)} /></Field>
            <Field label="Guardian email"><input className={inputCls} value={back.guardian_email || ""} onChange={e => setB("guardian_email", e.target.value)} /></Field>
            <Field label="Emergency contact"><input className={inputCls} value={back.emergency_contact || ""} onChange={e => setB("emergency_contact", e.target.value)} placeholder="Name · phone" /></Field>
            <Field label="Bus route"><input className={inputCls} value={back.bus_route || ""} onChange={e => setB("bus_route", e.target.value)} /></Field>
            <Field label="Allergies" hint="Medical-adjacent — printed for safety"><input className={inputCls} value={back.allergies || ""} onChange={e => setB("allergies", e.target.value)} /></Field>
            <div className="flex items-start gap-2.5 rounded-xl border border-violet-200 bg-violet-50/60 px-3 py-2.5 text-[11.5px] leading-relaxed text-violet-900">
              <QrCode className="mt-0.5 h-4 w-4 shrink-0" />
              The QR code encodes an opaque verification token (never personal data). Scanning it opens the public verification page and confirms the card — no PII is embedded.
            </div>
          </div>
        </Panel>

        {/* LIVE PREVIEW + ACTIONS + HISTORY */}
        <div className="space-y-4">
          <Panel title="Live preview" subtitle="Every edit updates the card instantly"
            actions={<TabBar tabs={[{ key: "front", label: "Front" }, { key: "back", label: "Back" }]} value={face} onChange={v => setFace(v as "front" | "back")} />}>
            <div className="py-2"><CardFace face={face} front={front} back={back} school={school} qrSrc={qrSrc} /></div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button icon={Save} onClick={save} disabled={!!busy}>{busy === "save" ? "Saving…" : "Save details to profile"}</Button>
              <Button variant="outline" icon={Download} onClick={download} disabled={!!busy}>{busy === "download" ? "Rendering…" : "Download as PNG"}</Button>
              <Button variant="outline" icon={Printer} onClick={() => setPrintOpen(true)}>Print ID Card</Button>
              <Button variant="soft" icon={Send} onClick={() => setSendOpen(true)} disabled={!!busy}>{busy === "send" ? "Sending…" : "Send to Student & Parent"}</Button>
            </div>
          </Panel>

          <Panel title="Saved ID cards" subtitle="Durable issuance history with snapshots">
            {cards.length ? (
              <div className="space-y-1.5">
                {cards.map(c => (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-lx-border px-3 py-2 text-[12px]">
                    <span className="min-w-0">
                      <b className="text-lx-navy">#{c.id} · {c.issued_at?.slice(0, 16).replace("T", " ")}</b>
                      <span className="block text-[11px] text-slate-500">by {c.issued_by} · grade at issue {c.grade_at_issue}{c.valid_till ? ` · valid till ${c.valid_till}` : ""}</span>
                      <span className="mt-0.5 flex flex-wrap gap-1">
                        {(c.channels || []).length ? c.channels.map((ch: Any, i: number) => (
                          <StatusChip key={i} status={`${ch.channel}: ${ch.status}`} />
                        )) : <span className="text-[11px] text-slate-400">Channels: — (not sent yet)</span>}
                      </span>
                    </span>
                    <span className="flex shrink-0 gap-1.5">
                      <a href={`/api/idcard/qr?card=${c.id}&w=240`} target="_blank" rel="noreferrer"><Button size="sm" variant="ghost" icon={ImageIcon}>QR</Button></a>
                      <Button size="sm" variant="outline" icon={Printer} onClick={() => {
                        setFront(c.snapshot.front); setBack(c.snapshot.back); setFace("front");
                        setTimeout(() => setPrintOpen(true), 60);
                      }}>Print</Button>
                    </span>
                  </div>
                ))}
              </div>
            ) : <EmptyState icon={IdCard} title="No ID cards issued yet" description="“Send to Student & Parent” issues the card — a snapshot with issuer, timestamp and delivery channels is recorded here." />}
          </Panel>
        </div>
      </div>

      {/* Print — only the card prints */}
      <DocPreview open={printOpen} onClose={() => setPrintOpen(false)} title={`ID Card — ${front.name}`}
        meta={[String(front.code || ""), `${front.grade} · ${front.section}`, face === "front" ? "Front" : "Back"]}
        pages={[
          <DocPage key="front"><div className="py-8"><CardFace face="front" front={front} back={back} school={school} qrSrc={qrSrc} /></div></DocPage>,
          <DocPage key="back"><div className="py-8"><CardFace face="back" front={front} back={back} school={school} qrSrc={qrSrc} /></div></DocPage>,
        ]}
        footerNote="Print / Save as PDF outputs ONLY the card (both faces, one per page). Use the segmented toggle on the workspace for single-face exports." />

      {/* Send channels */}
      <SendChannels open={sendOpen} onClose={() => setSendOpen(false)} onSend={doSend} busy={!!busy} student={d.student} />
    </div>
  );
}

function SendChannels({ open, onClose, onSend, busy, student }: { open: boolean; onClose: () => void; onSend: (c: string[]) => void; busy: boolean; student: Any }) {
  const [chans, setChans] = React.useState<string[]>(["In-app", "Email", "SMS"]);
  const ALL = [
    { k: "In-app", desc: `Student portal account (${student.admission_no ? "creates/uses" : ""} admission-no login)` },
    { k: "Email", desc: student.guardian_email || "no guardian email on file" },
    { k: "SMS", desc: student.guardian_phone || "no guardian phone on file" },
  ];
  return (
    <div className={cn("fixed inset-0 z-50 flex items-center justify-center p-4", !open && "hidden")} role="dialog" aria-modal="true" aria-label="Send ID card">
      <div className="absolute inset-0 bg-lx-navy/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="border-b border-lx-border px-5 py-3.5 text-[15px] font-semibold text-lx-navy">Send to Student & Parent</div>
        <div className="space-y-2.5 px-5 py-4">
          <p className="text-[12.5px] leading-relaxed text-lx-ink">Issuing records a card snapshot (issuer, timestamp, grade) and delivers it on the selected channels. Per-channel outcomes are stored on the card.</p>
          {ALL.map(c => {
            const on = chans.includes(c.k);
            return (
              <button key={c.k} onClick={() => setChans(p => on ? p.filter(x => x !== c.k) : [...p, c.k])}
                className={cn("flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-colors", on ? "border-lx-primary bg-lx-selected" : "border-lx-border bg-white hover:bg-lx-soft")}>
                <span><b className="text-[12.5px] text-lx-navy">{c.k}</b><span className="block text-[11px] text-slate-500">{c.desc}</span></span>
                {on && <Send className="h-4 w-4 text-lx-primary" />}
              </button>
            );
          })}
        </div>
        <div className="flex justify-end gap-2 border-t border-lx-border bg-lx-soft px-5 py-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button icon={Send} onClick={() => onSend(chans)} disabled={busy || !chans.length}>{busy ? "Sending…" : `Issue & send (${chans.length})`}</Button>
        </div>
      </div>
    </div>
  );
}
