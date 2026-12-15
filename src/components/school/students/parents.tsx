"use client";
import { DLOC } from "@/lib/school/locale";
// Parent Accounts — one record per family (guardians sharing a phone number):
// contact and bio data, every child with grade/section/house/attendance/fees/wallet,
// invoices and payments across children, communication log, PTMs, consent, and
// the parent-portal login (create, reset password, change login email, suspend).
import * as React from "react";
import { Contact, Users, KeyRound, Mail, Phone, MessageCircle, Wallet, ShieldCheck, Ban, Pencil, Send, CheckCircle2, Copy, GraduationCap, Receipt, CalendarClock, History, UserPlus, Save } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { useApp } from "@/lib/school/store";
import { api, INR } from "@/lib/school/api";
import {
  Hero, KpiCard, Panel, DataTable, Pager, StatusChip, Button, Select, SearchInput, EmptyState, ErrorState, useApi,
  LoadingSkeleton, Modal, Field, inputCls, Banner, TabBar,
} from "../shared";
import { cn } from "@/lib/utils";
import { EditableCard } from "../edit-kit";
import { StudentFeeAccount } from "../finance/fee-account";

type Any = Record<string, any>;
const initials = (n?: string) => (n || "?").split(" ").map(x => x[0]).slice(0, 2).join("").toUpperCase();
const fmtD = (d?: string | null) => (d ? new Date(d.replace(" ", "T")).toLocaleDateString(DLOC(), { day: "numeric", month: "short", year: "numeric" }) : "—");

export function ParentAccounts() {
  const navigate = useApp(s => s.navigate);
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState("");
  const [filter, setFilter] = React.useState("");
  const [grade, setGrade] = React.useState("");
  const facets = useApi<Any>("/api/students/facets");
  const q = useApi<Any>(`/api/parents?page=${page}&limit=15&search=${encodeURIComponent(search)}&filter=${filter}${grade ? `&grade_id=${grade}` : ""}`, [page, search, filter, grade]);
  const k = q.data?.kpis || {};
  return (
    <div className="space-y-4">
      <Hero title="Parent Accounts" subtitle="Families, their children, fees and parent-portal access in one place" icon={Contact} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Families" value={k.families ?? "—"} icon={Users} />
        <KpiCard label="Portal logins active" value={k.portal_active ?? "—"} icon={ShieldCheck} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Families with dues" value={k.with_dues ?? "—"} icon={IndianRupee} tone="bg-amber-50 text-lx-attention" />
        <KpiCard label="More than one child" value={k.multi_child ?? "—"} icon={GraduationCap} tone="bg-violet-50 text-lx-ai" />
      </div>
      <Panel title="All families">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <SearchInput value={search} onChange={v => { setSearch(v); setPage(1); }} placeholder="Parent, phone, email, child or admission no…" className="w-72" />
          <Select value={grade} onChange={v => { setGrade(v); setPage(1); }} placeholder="All grades" options={(facets.data?.grades || []).map((g: Any) => ({ value: String(g.id), label: g.name }))} />
          <Select value={filter} onChange={v => { setFilter(v); setPage(1); }} placeholder="All families" options={[{ value: "dues", label: "With dues" }, { value: "multi", label: "More than one child" }]} />
        </div>
        {q.loading && !q.data ? <LoadingSkeleton rows={6} /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : (
          <>
            <DataTable rows={q.data?.parents || []} rowKey={r => r.id} onRowClick={r => navigate("students", "parent", { id: r.id }, r.full_name)}
              columns={[
                { key: "full_name", label: "Parent", render: r => (
                  <span className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-lx-selected text-[11px] font-bold text-lx-primary">{initials(r.full_name)}</span>
                    <span><span className="font-semibold text-lx-navy">{r.full_name}</span><span className="block text-[11px] text-slate-400">{r.relation || "Guardian"}{r.occupation ? ` · ${r.occupation}` : ""}</span></span>
                  </span>) },
                { key: "phone", label: "Contact", render: r => <span><span className="block">{r.phone || "—"}</span><span className="text-[11px] text-slate-400">{r.email || "No email"}</span></span> },
                { key: "children", label: "Children", render: r => <span><b>{r.children}</b> <span className="text-[11px] text-slate-500">{r.child_names}</span></span> },
                { key: "due", label: "Fees due", render: r => <span className={cn("font-semibold tabular-nums", r.due > 0 ? "text-amber-700" : "text-emerald-700")}>{r.due > 0 ? INR(r.due) : "Clear"}</span> },
                { key: "portal", label: "Portal", render: r => r.portal ? <StatusChip status={r.portal.status} /> : <span className="text-[11px] text-slate-400">No login</span> },
              ]} empty={<EmptyState title="No families match" />} />
            <div className="mt-3"><Pager page={page} total={q.data?.total || 0} limit={15} onPage={setPage} unit="families" /></div>
          </>
        )}
      </Panel>
    </div>
  );
}

const PARENT_EDITORS = ["School Admin", "Principal", "Registrar", "Accounts", "School Super Admin", "Co-ordinator"];

// Bio data edits in place; the PATCH updates every guardian row of the family and
// the linked portal login, so the change shows on each child's profile too.
function ParentBio({ d, id, canEdit, onSaved }: { d: Any; id: number; canEdit: boolean; onSaved: () => void }) {
  const p = d.parent, ex = d.extras || {};
  const save = (body: Any) => api(`/api/parents/${id}`, { method: "PATCH", body: JSON.stringify(body) }).then(onSaved);
  const saveEx = (c: Any) => save({ extras: c });
  const REL = ["Father", "Mother", "Guardian", "Grandparent", "Uncle", "Aunt", "Sibling", "Other"].map(v => ({ value: v, label: v }));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <EditableCard title="Primary guardian" subtitle="Updates every child of this family and the portal login" canEdit={canEdit} columns={2}
        values={{ ...p }} onSave={save} fields={[
          { key: "full_name", label: "Name", required: true }, { key: "relation", label: "Relation", type: "select", options: REL },
          { key: "phone", label: "Mobile", type: "tel", required: true }, { key: "email", label: "Email", type: "email" },
          { key: "occupation", label: "Occupation" },
          { key: "civil_id", label: "ID (Civil / Aadhaar)", readOnly: true, render: v => v ? "•••• " + String(v).slice(-4) : "—" },
        ]} />
      <EditableCard title="Contact preferences" canEdit={canEdit} columns={2} values={{ ...ex, whatsapp: ex.whatsapp || "" }} onSave={saveEx} fields={[
        { key: "alt_phone", label: "Alternate phone", type: "tel" }, { key: "whatsapp", label: "WhatsApp", type: "tel", placeholder: p.phone },
        { key: "preferred_channel", label: "Preferred channel", type: "select", options: ["WhatsApp", "SMS", "Email", "Call", "App"].map(v => ({ value: v, label: v })) },
        { key: "language", label: "Language" }, { key: "annual_income", label: "Annual income" },
        { key: "address", label: "Home address", type: "textarea", full: true },
      ]} />
      <EditableCard title="Second guardian / emergency" canEdit={canEdit} columns={2} values={ex} onSave={saveEx} fields={[
        { key: "second_name", label: "Name" }, { key: "second_relation", label: "Relation", type: "select", options: REL },
        { key: "second_phone", label: "Mobile", type: "tel" }, { key: "second_email", label: "Email", type: "email" },
        { key: "second_occupation", label: "Occupation" },
      ]} />
      <EditableCard title="Office notes" canEdit={canEdit} columns={2} values={ex} onSave={saveEx} fields={[
        { key: "notes", label: "Notes (internal)", type: "textarea", full: true, placeholder: "Custody, pickup permissions, special instructions…" },
      ]} />
    </div>
  );
}

// Each child's full fee account (collect, discount, waiver, due date, instalments,
// reminders) — the same one Fee Management and Student 360 use.
function ParentFees({ d, onChanged }: { d: Any; onChanged: () => void }) {
  const kids: Any[] = d.children || [];
  const [cid, setCid] = React.useState<number | null>(kids.find(k => k.due > 0)?.id ?? kids[0]?.id ?? null);
  if (!kids.length) return <EmptyState title="No children linked" icon={Receipt} />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-semibold text-slate-500">Child:</span>
        {kids.map(k => (
          <button key={k.id} onClick={() => setCid(k.id)} className={cn("rounded-full border px-3 py-1.5 text-[12.5px] font-semibold",
            cid === k.id ? "border-lx-primary bg-lx-primary text-white" : "border-lx-border bg-white text-lx-navy hover:bg-lx-soft")}>
            {k.name}<span className={cn("ml-1.5 text-[11px]", cid === k.id ? "text-white/80" : k.due > 0 ? "text-amber-700" : "text-emerald-700")}>{k.due > 0 ? INR(k.due) : "clear"}</span>
          </button>
        ))}
        <span className="ml-auto text-[12px] text-slate-500">Family due <b className="text-amber-700">{INR(d.totals?.due ?? kids.reduce((a, k) => a + (k.due || 0), 0))}</b></span>
      </div>
      {cid && <StudentFeeAccount key={cid} id={cid} onChanged={onChanged} />}
    </div>
  );
}

export function ParentProfile({ id }: { id: number }) {
  const navigate = useApp(s => s.navigate);
  const me = useApp(s => s.user) as any;
  const canEdit = PARENT_EDITORS.includes(me?.role);
  const q = useApi<Any>(`/api/parents/${id}`, [id]);
  const [tab, setTab] = React.useState("children");
  const [dlg, setDlg] = React.useState<string | null>(null);
  const [secret, setSecret] = React.useState<Any | null>(null);
  const [msg, setMsg] = React.useState<{ tone: "success" | "danger"; t: string } | null>(null);
  if (q.loading && !q.data) return <LoadingSkeleton rows={6} />;
  if (q.error && !q.data) return <ErrorState message={q.error} onRetry={q.reload} />;
  const d = q.data!; const p = d.parent, ex = d.extras || {}, portal = d.portal;
  const portalAct = async (body: Any, ok: string) => {
    setMsg(null);
    try {
      const r = await api<Any>(`/api/parents/${id}/portal`, { method: "POST", body: JSON.stringify(body) });
      if (r.temp_password) setSecret({ email: r.email || portal?.email || p.email, password: r.temp_password });
      setMsg({ tone: "success", t: ok }); q.reload();
    } catch (e: any) { setMsg({ tone: "danger", t: e.message }); }
  };
  const wa = (p.phone || "").replace(/[^\d]/g, "");
  return (
    <div className="space-y-4">
      {/* hero */}
      <div className="relative overflow-hidden rounded-[20px] bg-gradient-to-r from-[#1D2C83] via-[#2440AE] to-[#2D52DA] px-5 py-5 text-white shadow-[0_14px_36px_rgba(29,44,131,0.28)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/15 text-[20px] font-bold">{initials(p.full_name)}</span>
            <div>
              <h1 className="text-[22px] font-bold leading-tight">{p.full_name}</h1>
              <div className="mt-1 flex flex-wrap gap-x-3 text-[12.5px] text-white/85">
                <span>{p.relation || "Guardian"}{p.occupation ? ` · ${p.occupation}` : ""}</span><span>{p.phone || "No phone"}</span><span>{p.email || "No email"}</span>
              </div>
              <div className="mt-1 text-[11.5px] text-white/70">{d.children.length} child{d.children.length === 1 ? "" : "ren"} · prefers {ex.preferred_channel || "WhatsApp"}{ex.language ? ` · ${ex.language}` : ""}</div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10.5px] uppercase tracking-wide text-white/60">Parent portal</div>
            {portal ? <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-bold", portal.status === "Active" ? "bg-[#18A957]" : "bg-red-500")}>{portal.status.toUpperCase()}</span>
              : <span className="rounded-full bg-white/15 px-3 py-1 text-[11.5px] font-bold">NO LOGIN</span>}
            {portal && <div className="mt-1 text-[11px] text-white/75">{portal.email}</div>}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-white/20 pt-4">
          {p.phone && <a href={`tel:${p.phone.replace(/\s/g, "")}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/95 px-3 text-[12.5px] font-semibold text-lx-navy"><Phone className="h-4 w-4" />Call</a>}
          {wa && <a href={`https://wa.me/${wa.length === 10 ? "91" + wa : wa}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#18A957] px-3 text-[12.5px] font-semibold text-white"><MessageCircle className="h-4 w-4" />WhatsApp</a>}
          <button onClick={() => setDlg("message")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-[12.5px] font-semibold hover:bg-white/25"><Send className="h-4 w-4" />Send message</button>
          <button onClick={() => setDlg("edit")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-[12.5px] font-semibold hover:bg-white/25"><Pencil className="h-4 w-4" />Edit details</button>
          {!portal && <button onClick={() => setDlg("create")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-[12.5px] font-semibold hover:bg-white/25"><UserPlus className="h-4 w-4" />Create portal login</button>}
          {portal && <button onClick={() => portalAct({ mode: "reset" }, "Password reset — the parent has been signed out everywhere and told by SMS.")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-[12.5px] font-semibold hover:bg-white/25"><KeyRound className="h-4 w-4" />Reset password</button>}
          {portal && <button onClick={() => setDlg("email")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-[12.5px] font-semibold hover:bg-white/25"><Mail className="h-4 w-4" />Change login email</button>}
          {portal && (portal.status === "Active"
            ? <button onClick={() => portalAct({ mode: "suspend" }, "Portal login suspended.")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#D65E6A]/25 px-3 text-[12.5px] font-semibold text-[#ffd0d6] hover:bg-[#D65E6A]/40"><Ban className="h-4 w-4" />Suspend login</button>
            : <button onClick={() => portalAct({ mode: "activate" }, "Portal login re-activated.")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-[12.5px] font-semibold hover:bg-white/25"><ShieldCheck className="h-4 w-4" />Re-activate login</button>)}
        </div>
      </div>

      {msg && <Banner tone={msg.tone}>{msg.t}</Banner>}
      {secret && (
        <Banner tone="info" title="One-time password — share it securely, it will not be shown again">
          <div className="flex flex-wrap items-center gap-3 text-[13px]"><span>Login <b>{secret.email}</b></span><span>Password <code className="rounded bg-white px-2 py-0.5 font-bold">{secret.password}</code></span>
            <Button size="sm" variant="outline" icon={Copy} onClick={() => navigator.clipboard?.writeText(`${secret.email} / ${secret.password}`)}>Copy</Button>
            <Button size="sm" variant="ghost" onClick={() => setSecret(null)}>Hide</Button></div>
        </Banner>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Fees due (all children)" value={INR(d.totals.due)} icon={IndianRupee} tone="bg-amber-50 text-lx-attention" />
        <KpiCard label="Fees paid" value={INR(d.totals.paid)} icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Wallet balances" value={INR(d.totals.wallet)} icon={Wallet} tone="bg-violet-50 text-lx-ai" />
        <KpiCard label="Last portal sign-in" value={<span className="text-[15px]">{d.logins?.[0] ? fmtD(d.logins[0].last_used_at || d.logins[0].created_at) : "Never"}</span>} icon={KeyRound} />
      </div>

      <TabBar value={tab} onChange={setTab} tabs={[
        { key: "children", label: "Children", count: d.children.length }, { key: "bio", label: "Bio data & contacts" },
        { key: "fees", label: "Fees & payments" }, { key: "comms", label: "Messages & meetings" }, { key: "access", label: "Portal & audit" },
      ]} />

      {tab === "children" && (
        <div className="grid gap-3 md:grid-cols-2">
          {d.children.map((c: Any) => (
            <button key={c.id} onClick={() => navigate("students", "profile", { id: c.id }, c.name)} className="rounded-2xl border border-lx-border bg-white p-4 text-left transition-shadow hover:shadow-md">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-lx-selected text-[13px] font-bold text-lx-primary">{initials(c.name)}</span>
                <div className="min-w-0 flex-1"><div className="truncate text-[14px] font-bold text-lx-navy">{c.name}</div><div className="text-[11.5px] text-slate-500">{c.admission_no} · {c.grade} · Section {c.section}{c.roll_no ? ` · Roll ${c.roll_no}` : ""}</div></div>
                {c.house && <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold" style={{ background: (c.house_color || "#ccc") + "22", color: c.house_color }}><span className="h-2 w-2 rounded-full" style={{ background: c.house_color }} />{c.house}</span>}
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                {[["Attendance", c.attendance != null ? `${c.attendance}%` : "—"], ["Last exam", c.last_percent != null ? `${c.last_percent}%` : "—"], ["Fees due", c.due > 0 ? INR(c.due) : "Clear"], ["Wallet", c.wallet != null ? INR(c.wallet) : "—"]].map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-lx-soft/60 px-1.5 py-1.5"><div className="text-[9.5px] font-semibold uppercase text-slate-400">{k}</div><div className={cn("text-[12.5px] font-bold", k === "Fees due" && c.due > 0 ? "text-amber-700" : "text-lx-navy")}>{v}</div></div>
                ))}
              </div>
              <div className="mt-2 text-[11px] text-slate-500">Class teacher {c.class_teacher || "—"} · <StatusChip status={c.status} /></div>
            </button>
          ))}
        </div>
      )}

      {tab === "bio" && <ParentBio d={d} id={id} canEdit={canEdit} onSaved={q.reload} />}

      {tab === "fees" && <ParentFees d={d} onChanged={q.reload} />}

      {tab === "comms" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Messages sent to this family" actions={<Button size="sm" icon={Send} onClick={() => setDlg("message")}>New message</Button>}>
            {d.comms.length ? <div className="space-y-1.5">{d.comms.map((c: Any) => (
              <div key={c.id} className="rounded-lg border border-lx-border px-3 py-2 text-[12px]"><div className="flex justify-between"><b className="text-lx-navy">{c.channel}</b><span className="text-slate-400">{fmtD(c.sent_at)} · {c.status}</span></div><div className="text-lx-ink">{c.detail}</div></div>))}</div>
              : <EmptyState title="No messages yet" icon={MessageCircle} />}
          </Panel>
          <Panel title="Parent-teacher meetings">
            {d.ptm.length ? <div className="space-y-1.5">{d.ptm.map((m: Any, i: number) => (
              <div key={i} className="flex items-center justify-between rounded-lg border border-lx-border px-3 py-2 text-[12px]"><span><CalendarClock className="mr-1.5 inline h-4 w-4 text-lx-primary" />{fmtD(m.event_date)} {m.start_time} · {m.child}</span><span className="text-slate-500">{m.mode} · {m.meeting_status}</span></div>))}</div>
              : <EmptyState title="No meetings booked" icon={CalendarClock} />}
            {d.consent?.length > 0 && <div className="mt-3 text-[11.5px] text-slate-500">Consent: {d.consent.map((c: Any) => `${c.channel} ${c.dnd ? "DND" : c.consented ? "allowed" : "not allowed"}`).join(" · ")}</div>}
          </Panel>
        </div>
      )}

      {tab === "access" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Portal login">
            {portal ? (
              <dl className="grid grid-cols-2 gap-3 text-[12.5px]">
                {[["Login email", portal.email], ["Status", portal.status], ["Created", fmtD(portal.created_at)], ["Sign-ins on record", String(d.logins.length)]].map(([k, v]) => (
                  <div key={k}><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{k}</dt><dd className="mt-0.5 font-medium text-lx-navy">{v}</dd></div>))}
              </dl>
            ) : <EmptyState title="No portal login yet" description="Create one so the family can see attendance, results, fees and messages." action={<Button size="sm" icon={UserPlus} onClick={() => setDlg("create")}>Create login</Button>} />}
            {d.logins.length > 0 && <ul className="mt-3 space-y-1 text-[11.5px] text-slate-500">{d.logins.map((l: Any, i: number) => <li key={i}><History className="mr-1 inline h-3 w-3" />Signed in {fmtD(l.created_at)}{l.last_used_at ? ` · last active ${fmtD(l.last_used_at)}` : ""}</li>)}</ul>}
          </Panel>
          <Panel title="Changes to this account">
            {d.audit.length ? <ul className="space-y-1.5 text-[12px]">{d.audit.map((a: Any, i: number) => <li key={i} className="rounded-lg border border-lx-border px-3 py-1.5"><b className="text-lx-navy">{a.action.replace(/_/g, " ").toLowerCase()}</b> <span className="text-slate-500">by {a.actor_name} · {fmtD(a.created_at)}</span></li>)}</ul>
              : <EmptyState title="No changes recorded" icon={History} />}
          </Panel>
        </div>
      )}

      {dlg === "edit" && <EditParentDialog d={d} id={id} onClose={() => setDlg(null)} onDone={() => { setDlg(null); setMsg({ tone: "success", t: "Details saved." }); q.reload(); }} />}
      {dlg === "message" && <MessageDialog p={p} id={id} onClose={() => setDlg(null)} onDone={(t) => { setDlg(null); setMsg({ tone: "success", t }); q.reload(); }} />}
      {(dlg === "create" || dlg === "email") && <LoginDialog mode={dlg} p={p} portal={portal} onClose={() => setDlg(null)} onSubmit={async (b) => { await portalAct(b, dlg === "create" ? "Portal login created." : "Login email changed."); setDlg(null); }} />}
    </div>
  );
}

function EditParentDialog({ d, id, onClose, onDone }: { d: Any; id: number; onClose: () => void; onDone: () => void }) {
  const p = d.parent, ex = d.extras || {};
  const [f, setF] = React.useState<Any>({ full_name: p.full_name || "", relation: p.relation || "", phone: p.phone || "", email: p.email || "", occupation: p.occupation || "" });
  const [e, setE] = React.useState<Any>({ address: ex.address || "", alt_phone: ex.alt_phone || "", whatsapp: ex.whatsapp || "", preferred_channel: ex.preferred_channel || "WhatsApp", language: ex.language || "",
    annual_income: ex.annual_income || "", second_name: ex.second_name || "", second_relation: ex.second_relation || "", second_phone: ex.second_phone || "", second_email: ex.second_email || "", second_occupation: ex.second_occupation || "", notes: ex.notes || "" });
  const [err, setErr] = React.useState("");
  const save = async () => { setErr(""); try { await api(`/api/parents/${id}`, { method: "PATCH", body: JSON.stringify({ ...f, extras: e }) }); onDone(); } catch (x: any) { setErr(x.message); } };
  const I = (o: Any, set: (v: Any) => void, k: string, l: string) => <Field label={l}><input className={inputCls} value={o[k]} onChange={ev => set({ ...o, [k]: ev.target.value })} /></Field>;
  return (
    <Modal open onClose={onClose} title="Edit parent details" eyebrow="Updates every child of this family" wide footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button icon={Save} onClick={save}>Save</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 grid gap-3 sm:grid-cols-3">
        {I(f, setF, "full_name", "Full name")}{I(f, setF, "relation", "Relation")}{I(f, setF, "occupation", "Occupation")}
        {I(f, setF, "phone", "Mobile")}{I(f, setF, "email", "Email")}{I(e, setE, "alt_phone", "Alternate phone")}
        {I(e, setE, "whatsapp", "WhatsApp number")}
        <Field label="Preferred channel"><select className={inputCls} value={e.preferred_channel} onChange={ev => setE({ ...e, preferred_channel: ev.target.value })}>{["WhatsApp", "SMS", "Email", "Phone call"].map(x => <option key={x}>{x}</option>)}</select></Field>
        {I(e, setE, "language", "Preferred language")}
        <div className="sm:col-span-2">{I(e, setE, "address", "Home address")}</div>{I(e, setE, "annual_income", "Annual income (optional)")}
        {I(e, setE, "second_name", "Second guardian name")}{I(e, setE, "second_relation", "Relation")}{I(e, setE, "second_phone", "Mobile")}
        {I(e, setE, "second_email", "Email")}{I(e, setE, "second_occupation", "Occupation")}{I(e, setE, "notes", "Office notes")}
      </div>
    </Modal>
  );
}

function MessageDialog({ p, id, onClose, onDone }: { p: Any; id: number; onClose: () => void; onDone: (t: string) => void }) {
  const [channel, setChannel] = React.useState("WhatsApp");
  const [body, setBody] = React.useState("");
  const [err, setErr] = React.useState("");
  const send = async () => { setErr(""); try { const r = await api<Any>(`/api/parents/${id}/message`, { method: "POST", body: JSON.stringify({ channel, body }) }); onDone(`Sent by ${r.channel} to ${r.to}.`); } catch (x: any) { setErr(x.message); } };
  return (
    <Modal open onClose={onClose} title={`Message ${p.full_name}`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button icon={Send} onClick={send} disabled={body.trim().length < 3}>Send</Button></>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="mt-2 space-y-3">
        <div className="flex gap-1.5">{["WhatsApp", "SMS", "Email"].map(c => <button key={c} onClick={() => setChannel(c)} aria-pressed={channel === c} className={cn("rounded-lg px-3 py-1.5 text-[12px] font-semibold", channel === c ? "bg-lx-primary text-white" : "bg-[#EEF1F8] text-lx-navy")}>{c}</button>)}</div>
        <Field label="Message"><textarea rows={4} className={inputCls + " h-auto py-2"} value={body} onChange={e => setBody(e.target.value)} placeholder="Write your message…" /></Field>
      </div>
    </Modal>
  );
}

function LoginDialog({ mode, p, portal, onClose, onSubmit }: { mode: string; p: Any; portal: Any; onClose: () => void; onSubmit: (b: Any) => void }) {
  const [email, setEmail] = React.useState(mode === "email" ? portal?.email || "" : p.email || "");
  const [pw, setPw] = React.useState("");
  return (
    <Modal open onClose={onClose} title={mode === "create" ? "Create parent-portal login" : "Change login email"}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => onSubmit(mode === "create" ? { mode, email, password: pw || undefined } : { mode, email })}>{mode === "create" ? "Create login" : "Change email"}</Button></>}>
      <div className="space-y-3">
        <Field label="Login email" required><input className={inputCls} value={email} onChange={e => setEmail(e.target.value)} /></Field>
        {mode === "create" && <Field label="Password (optional)" hint="Leave empty to generate a one-time password you can share."><input type="password" className={inputCls} value={pw} onChange={e => setPw(e.target.value)} /></Field>}
      </div>
    </Modal>
  );
}
