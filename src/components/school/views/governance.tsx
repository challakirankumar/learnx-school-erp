"use client";
import { CUR, NLOC } from "@/lib/school/locale";
// Administration governance modules — Roles & Permissions, Compliance/Audit/Backup,
// Support Ticketing. Source of truth: School_ERP_Module_Architecture_Handoff.pdf
// (Screens S10–S18): catalogue density, permission matrix, KPI strips, tab pills,
// two-column raise-ticket form with Auto-Assignment Preview.
import * as React from "react";
import { ShieldCheck, Shield, Users, Plus, Search, Pencil, Check, X, Lock, ClipboardList, FileClock, Database, Eye, EyeOff, Download, RefreshCw, HardDriveDownload, LifeBuoy, Ticket, BookOpen, Clock, TrendingUp, AlertTriangle, MessageSquare, Send, Paperclip, ChevronRight, Activity, BarChart3, UserCheck, CheckCircle2, Timer, AlertOctagon, Inbox, RotateCcw, Copy, Ban, FileWarning, Scale } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import {
  Hero, Panel, KpiCard, TabBar, Button, FilterBar, Select, SearchInput, DataTable, Pager,
  Modal, Field, inputCls, LoadingSkeleton, EmptyState, ErrorState, InlineLoader, Banner,
  StatusChip, useApi, BarChart, LineChart,
} from "@/components/school/shared";
import { useApp } from "@/lib/school/store";
import { api } from "@/lib/school/api";
import { cn } from "@/lib/utils";

const INR = (n: any) => n === null || n === undefined || n === "" ? "—" :
  (Number(n) < 0 ? "−" : "") + CUR() + Math.abs(Number(n)).toLocaleString(NLOC(), { maximumFractionDigits: 0 });

/* ================================================================== */
/* ================== ROLES & PERMISSIONS (S10–S11) ================== */
/* ================================================================== */

export function RolesPermissionsView() {
  const n = useApp(s => s.navigate);
  const back = useApp(s => s.back);
  const q = useApi<any>("/api/admin/roles");
  const [search, setSearch] = React.useState("");
  const [chip, setChip] = React.useState("all");
  const [retireId, setRetireId] = React.useState<any>(null);
  const [err, setErr] = React.useState("");
  const roles: any[] = q.data?.roles || [];
  const counts = q.data?.counts || { total: 0, system: 0, custom: 0 };

  const filtered = roles.filter(r =>
    (chip === "all" || (chip === "system" ? r.is_system : !r.is_system)) &&
    (!search.trim() || (r.name + " " + (r.description || "")).toLowerCase().includes(search.toLowerCase())));

  const iconFor = (r: any) => (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
      style={{ background: r.color }}>
      <Shield className="h-4 w-4" />
    </span>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-bold text-lx-navy">Roles &amp; permissions</h1>
          <p className="text-[12.5px] text-lx-ink">Define who can see and change each school module — grants are enforced server-side on every API call.</p>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-lx-border bg-white px-3 py-1.5 shadow-sm">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Roles</span>
            <span className="text-[16px] font-bold text-lx-navy">{counts.total}</span>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-lx-border bg-white px-3 py-1.5 shadow-sm">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">System</span>
            <span className="text-[16px] font-bold text-lx-navy">{counts.system}</span>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-lx-border bg-white px-3 py-1.5 shadow-sm">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Custom</span>
            <span className="text-[16px] font-bold text-lx-navy">{counts.custom}</span>
          </div>
          <Button icon={Plus} onClick={() => n("administration", "role-form", undefined, "Create custom role")}>Create role</Button>
        </div>
      </div>

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search by role name" className="w-64" />
        <div className="flex gap-1.5">
          {[{ k: "all", l: "All Roles" }, { k: "system", l: "System Roles" }, { k: "custom", l: "Custom Roles" }].map(c => (
            <button key={c.k} onClick={() => setChip(c.k)}
              className={cn("rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all",
                chip === c.k ? "bg-lx-primary text-white shadow-sm" : "border border-lx-border bg-white text-lx-ink hover:border-[#B9C8EA] hover:text-lx-navy")}>
              {c.l}
            </button>
          ))}
        </div>
      </FilterBar>

      {err && <Banner tone="danger">{err}</Banner>}
      {q.loading ? <LoadingSkeleton rows={6} /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : (
        <Panel>
          <DataTable rows={filtered} rowKey={r => r.id} columns={[
            { key: "name", label: "Role", render: r => (
              <div className="flex items-start gap-3">
                {iconFor(r)}
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-lx-navy">{r.name}</span>
                    {r.is_system ? <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-px text-[10px] font-semibold uppercase text-slate-500">System</span>
                      : <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-px text-[10px] font-semibold uppercase text-emerald-700">Custom</span>}
                  </div>
                  <div className="max-w-[420px] text-[12px] leading-snug text-lx-ink">{r.description}</div>
                </div>
              </div>) },
            { key: "scope", label: "Scope", render: r => <span className="text-[12px] text-lx-ink">{r.scope}</span> },
            { key: "users", label: "Users", render: r => <span className="font-semibold text-lx-navy">{r.user_count}</span> },
            { key: "perms", label: "Permissions", render: r => {
              const mods = Object.entries(r.permissions || {}).filter(([, a]: any) => a?.length);
              return (
                <div className="flex max-w-[380px] flex-wrap gap-1">
                  {mods.slice(0, 4).map(([m, a]: any) => (
                    <span key={m} className="rounded-md border border-lx-border bg-lx-soft px-1.5 py-0.5 text-[10.5px] font-medium text-lx-navy" title={m + ": " + a.join(", ")}>{m} · {a.length}</span>
                  ))}
                  {mods.length > 4 && <span className="rounded-md bg-lx-selected px-1.5 py-0.5 text-[10.5px] font-semibold text-lx-primary">+{mods.length - 4} more</span>}
                </div>);
            } },
            { key: "status", label: "Status", render: r => <StatusChip status={r.is_system ? "Locked" : "Active"} /> },
            { key: "act", label: "", className: "text-right", render: r => (
              <div className="flex justify-end gap-1">
                <button title="Edit role" aria-label={"Edit " + r.name} onClick={() => n("administration", "role-form", { id: r.id }, r.name)}
                  className="rounded-lg border border-lx-border bg-white p-1.5 text-slate-400 transition-colors hover:border-[#B9C8EA] hover:text-lx-primary"><Pencil className="h-3.5 w-3.5" /></button>
                {!r.is_system && (
                  <button title="Retire role" aria-label={"Retire " + r.name} onClick={() => setRetireId(r)}
                    className="rounded-lg border border-lx-border bg-white p-1.5 text-slate-400 transition-colors hover:border-red-300 hover:text-red-600"><Ban className="h-3.5 w-3.5" /></button>
                )}
              </div>) },
          ]} empty={<EmptyState title="No roles match" description="Try a different search or filter." />} />
        </Panel>
      )}

      <Modal open={!!retireId} onClose={() => setRetireId(null)} title={"Retire “" + (retireId?.name || "") + "”?"} eyebrow="Confirm action"
        footer={<>
          <Button variant="outline" size="sm" onClick={() => setRetireId(null)}>Cancel</Button>
          <Button variant="danger" size="sm" onClick={async () => {
            setErr("");
            try {
              await api(`/api/admin/roles/${retireId.id}`, { method: "DELETE" });
              setRetireId(null); q.reload();
            } catch (e: any) { setErr(e.message); setRetireId(null); }
          }}>Retire role</Button>
        </>}>
        <p className="text-[13px] text-lx-ink">
          The role stops appearing in grant lists. {retireId?.user_count > 0
            ? <span className="font-semibold text-red-600">It is still assigned to {retireId.user_count} user(s) — unassign them first.</span>
            : "No users are currently assigned. This action is audit-logged."}
        </p>
      </Modal>
    </div>
  );
}

const ACTION_COLS: { key: string; label: string }[] = [
  { key: "read", label: "Read" }, { key: "create", label: "Create" }, { key: "update", label: "Update" },
  { key: "delete", label: "Delete" }, { key: "manage", label: "Manage" },
];

export function CustomRoleView({ editId }: { editId?: number }) {
  const back = useApp(s => s.back);
  const q = useApi<any>("/api/admin/roles");
  const editing = editId ? (q.data?.roles || []).find((r: any) => r.id === editId) : null;
  const catalog: any[] = q.data?.catalog || [];
  const [name, setName] = React.useState("");
  const [color, setColor] = React.useState("#4169C9");
  const [description, setDescription] = React.useState("");
  const [perms, setPerms] = React.useState<Record<string, string[]>>({});
  const [modSearch, setModSearch] = React.useState("");
  const [err, setErr] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  const loadedRef = React.useRef(false);

  React.useEffect(() => {
    if (editing && !loadedRef.current) {
      loadedRef.current = true;
      setName(editing.name); setColor(editing.color); setDescription(editing.description || "");
      setPerms(editing.permissions || {});
    }
  }, [editing]);

  const toggle = (mod: string, action: string) => {
    setDirty(true);
    setPerms(p => {
      const cur = p[mod] || [];
      return { ...p, [mod]: cur.includes(action) ? cur.filter(a => a !== action) : [...cur, action] };
    });
  };
  const toggleAll = (mod: string) => {
    setDirty(true);
    setPerms(p => {
      const all = (p[mod] || []).length === ACTIONS5.length;
      return { ...p, [mod]: all ? [] : [...ACTIONS5] };
    });
  };
  const grantedCount = Object.values(perms).filter(a => a.length).length;

  const submit = async () => {
    setErr(""); setBusy(true);
    try {
      if (editing) await api(`/api/admin/roles/${editing.id}`, { method: "PATCH", body: JSON.stringify({ name, color, description, permissions: perms }) });
      else await api("/api/admin/roles", { method: "POST", body: JSON.stringify({ name, color, description, permissions: perms }) });
      back();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  const filteredCatalog = catalog
    .map((g: any) => ({ ...g, modules: g.modules.filter((m: string) => !modSearch.trim() || m.toLowerCase().includes(modSearch.toLowerCase())) }))
    .filter((g: any) => g.modules.length > 0);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-lx-navy">{editing ? "Edit custom role" : "Create custom role"}</h1>
        <p className="text-[12.5px] text-lx-ink">Custom roles inherit the school scope; grants are checked server-side on every request.</p>
      </div>

      <Panel title="Role details">
        <div className="grid gap-4 lg:grid-cols-3">
          <Field label="Role name" required hint="3+ characters, unique across the school">
            <input className={inputCls} value={name} onChange={e => { setName(e.target.value); setDirty(true); }} placeholder="e.g. Exam Coordinator" />
          </Field>
          <Field label="Color" hint="Shown on the role icon across the ERP">
            <div className="flex items-center gap-2">
              <input type="color" value={color} onChange={e => { setColor(e.target.value); setDirty(true); }} aria-label="Role color"
                className="h-9 w-14 cursor-pointer rounded-lg border border-lx-border bg-white p-1" />
              <div className="flex gap-1.5">
                {["#4169C9", "#7C3AED", "#22C55E", "#F59E0B", "#EF4444", "#0EA5E9", "#EC4899", "#14B8A6"].map(c => (
                  <button key={c} onClick={() => { setColor(c); setDirty(true); }} aria-label={"Color " + c}
                    className={cn("h-7 w-7 rounded-lg border-2 transition-transform hover:scale-110", color === c ? "border-lx-navy" : "border-transparent")} style={{ background: c }} />
                ))}
              </div>
            </div>
          </Field>
          <Field label="Description" hint="What this role is for">
            <input className={inputCls} value={description} onChange={e => { setDescription(e.target.value); setDirty(true); }} placeholder="Short summary of the role's purpose" />
          </Field>
        </div>
      </Panel>

      <Panel title="Permissions" subtitle={`${grantedCount} module${grantedCount === 1 ? "" : "s"} granted · “All” sets every action for that module`}
        actions={<SearchInput value={modSearch} onChange={setModSearch} placeholder="Filter modules" className="w-56" />}>
        <div className="overflow-x-auto lx-scroll rounded-xl border border-lx-border">
          <table className="w-full min-w-[720px] border-collapse text-left">
            <thead className="sticky top-0 bg-lx-soft">
              <tr className="border-b border-lx-border">
                <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Module</th>
                <th className="w-16 px-2 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">All</th>
                {ACTION_COLS.map(a => (
                  <th key={a.key} className="w-16 px-2 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">{a.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredCatalog.map((g: any) => (
                <React.Fragment key={g.group}>
                  <tr className="border-b border-lx-border/60 bg-lx-soft/50">
                    <td colSpan={7} className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-lx-primary">{g.group}</td>
                  </tr>
                  {g.modules.map((m: string) => {
                    const all = (perms[m] || []).length === ACTIONS5.length;
                    return (
                      <tr key={m} className="border-b border-lx-border/40 last:border-0 hover:bg-lx-soft/40">
                        <td className="px-3 py-2 text-[12.5px] font-medium text-lx-navy">{m}</td>
                        <td className="px-2 py-2 text-center">
                          <input type="checkbox" checked={all} onChange={() => toggleAll(m)} aria-label={"All permissions for " + m}
                            className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-[#3048B8]" />
                        </td>
                        {ACTION_COLS.map(a => (
                          <td key={a.key} className="px-2 py-2 text-center">
                            <input type="checkbox" checked={(perms[m] || []).includes(a.key)} onChange={() => toggle(m, a.key)}
                              aria-label={`${a.label} ${m}`} disabled={a.key === "manage" && m === "Users & Roles"}
                              className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-[#3048B8] disabled:opacity-30" />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </React.Fragment>
              ))}
              {filteredCatalog.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-6 text-center text-[12.5px] text-slate-400">No modules match “{modSearch}”</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11.5px] text-slate-400">“Manage” on Users &amp; Roles is reserved for system roles to prevent admin lockout.</p>
      </Panel>

      {err && <Banner tone="danger" title="Could not save the role">{err}</Banner>}

      <div className="flex items-center gap-2">
        <Button icon={editing ? Check : Plus} disabled={busy || !dirty && !editing} onClick={submit}>
          {busy ? "Saving…" : editing ? "Save changes" : "Create role"}
        </Button>
        <Button variant="outline" onClick={back}>Cancel</Button>
        {dirty && <span className="text-[12px] text-lx-attention">Unsaved changes</span>}
      </div>
    </div>
  );
}
const ACTIONS5 = ["read", "create", "update", "delete", "manage"];

/* ================================================================== */
/* ============== COMPLIANCE, AUDIT & BACKUP (S12–S16) =============== */
/* ================================================================== */

export function ComplianceView({ initialTab }: { initialTab?: string }) {
  const [tab, setTab] = React.useState(initialTab || "dashboard");
  const sum = useApi<any>("/api/admin/compliance/summary");
  const k = sum.data?.kpis || {};
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-bold text-lx-navy">Compliance, Audit &amp; Backup</h1>
          <p className="text-[12.5px] text-lx-ink">Immutable audit trail, consent vault, retention policy and encrypted backups — school-scoped.</p>
        </div>
        <ConsentRecordButton />
      </div>
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="Audit Events" value={k.audit_events ?? "—"} context={`last ${sum.data?.window_days || 30} days`} icon={ClipboardList} />
        <KpiCard label="Active Consents" value={k.active_consents ?? "—"} icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Expiring Soon" value={k.expiring_soon ?? "—"} context="within 30 days" icon={FileClock} tone="bg-amber-50 text-lx-attention" />
        <KpiCard label="DPO Status" value={k.dpo_status ?? "—"} icon={ShieldCheck} tone="bg-violet-50 text-lx-ai" />
      </div>
      <TabBar value={tab} onChange={setTab} tabs={[
        { key: "dashboard", label: "Dashboard" }, { key: "audit", label: "Audit Log" }, { key: "consent", label: "Consent Vault" },
        { key: "retention", label: "Retention & DPO" }, { key: "backup", label: "Data Backup" },
      ]} />
      {tab === "dashboard" && <ComplianceDashboard q={sum} />}
      {tab === "audit" && <AuditLogTab />}
      {tab === "consent" && <ConsentVaultTab />}
      {tab === "retention" && <RetentionDpoTab />}
      {tab === "backup" && <DataBackupTab />}
    </div>
  );
}

function ConsentRecordButton() {
  const [open, setOpen] = React.useState(false);
  return <>
    <Button icon={Plus} onClick={() => setOpen(true)}>Record Consent</Button>
    <RecordConsentModal open={open} onClose={() => setOpen(false)} />
  </>;
}

function ComplianceDashboard({ q }: { q: ReturnType<typeof useApi<any>> }) {
  const d = q.data;
  if (q.loading) return <LoadingSkeleton rows={5} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  const cov = d?.coverage || {};
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Consent coverage" subtitle="Guardians with at least one recorded consent">
          <div className="flex items-end gap-4">
            <div>
              <div className="text-3xl font-bold text-lx-navy">{cov.coverage_pct ?? 0}%</div>
              <div className="text-[12px] text-lx-ink">{cov.consent_students || 0} of {cov.students?.toLocaleString?.(NLOC()) || 0} students covered</div>
            </div>
          </div>
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-gradient-to-r from-[#5B74D6] to-[#3048B8] transition-all" style={{ width: `${Math.min(100, cov.coverage_pct || 0)}%` }} />
          </div>
          <div className="mt-2 flex justify-between text-[12px] text-lx-ink">
            <span>Revoked all-time: <b className="text-lx-navy">{d?.revoked ?? 0}</b></span>
            <span>Active: <b className="text-lx-positive">{d?.kpis?.active_consents ?? 0}</b></span>
          </div>
        </Panel>
        <Panel title="Top audit activity" subtitle={`Last ${d?.window_days || 30} days`}>
          <BarChart data={(d?.top_activity || []).map((x: any) => ({ label: x.action.split(" ").slice(-1)[0], value: x.c }))} height={150} />
        </Panel>
        <Panel title="Data protection posture">
          <dl className="space-y-2.5 text-[12.5px]">
            {[
              ["PII masking in audit logs", d?.policy?.pii_masking ? "Enabled" : "Disabled"],
              ["DPO compliance mode", d?.policy?.dpo_mode ? "On" : "Off"],
              ["Audit retention", `${d?.policy?.audit_days?.toLocaleString?.(NLOC()) || "—"} days`],
              ["Data retention", `${d?.policy?.data_days?.toLocaleString?.(NLOC()) || "—"} days`],
              ["Consent expiry", `${d?.policy?.consent_expiry_days || "—"} days`],
              ["DPO contact", d?.policy?.dpo_email],
            ].map(([kk, v]) => (
              <div key={kk as string} className="flex items-center justify-between rounded-lg border border-lx-border px-3 py-2">
                <span className="text-lx-ink">{kk}</span><span className="font-semibold text-lx-navy">{v as string}</span>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
      <Banner tone="info" title="Governance guarantees">
        Audit events are append-only — no API can edit or delete them. Consent revocation, retention changes, backup
        downloads and role changes each write an audit record with the acting user and timestamp.
      </Banner>
    </div>
  );
}

function AuditLogTab() {
  const [page, setPage] = React.useState(1);
  const [action, setAction] = React.useState("");
  const [resource, setResource] = React.useState("");
  const path = `/api/admin/audit-events?page=${page}&limit=20${action ? `&action=${encodeURIComponent(action)}` : ""}${resource ? `&resource=${encodeURIComponent(resource)}` : ""}`;
  const q = useApi<any>(path);
  const [detail, setDetail] = React.useState<any>(null);
  const events: any[] = q.data?.events || [];
  return (
    <Panel title="Immutable audit log" subtitle="Every sensitive action — who, what, when, from where. Append-only; exports are permission-checked."
      actions={<>
        <Select value={action} onChange={v => { setAction(v); setPage(1); }} placeholder="All actions"
          options={(q.data?.actions || []).map((a: string) => ({ value: a, label: a }))} />
        <SearchInput value={resource} onChange={v => { setResource(v); setPage(1); }} placeholder="Filter resource" className="w-44" />
      </>}>
      {q.loading ? <LoadingSkeleton rows={6} /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : (
        <>
          <DataTable rows={events} rowKey={r => r.id} onRowClick={setDetail} columns={[
            { key: "created_at", label: "When", render: r => <span className="whitespace-nowrap text-[12px] text-lx-ink">{r.created_at?.slice(0, 16)?.replace("T", " ")}</span> },
            { key: "action", label: "Action", render: r => <span className="font-semibold text-lx-navy">{r.action}</span> },
            { key: "entity", label: "Resource", render: r => <span className="rounded-md border border-lx-border bg-lx-soft px-1.5 py-0.5 text-[11.5px] text-lx-navy">{r.entity}{r.entity_id ? " #" + r.entity_id : ""}</span> },
            { key: "actor_name", label: "User", render: r => r.actor_name || "System" },
            { key: "detail", label: "Detail", render: r => <span className="line-clamp-1 max-w-[300px] text-slate-500">{r.detail ? String(r.detail).slice(0, 90) : "—"}</span> },
          ]} empty={<EmptyState title="No audit events match" description="Adjust the action/resource filters." />} />
          <div className="mt-3"><Pager page={page} total={q.data?.total || 0} limit={20} onPage={setPage} unit="events" /></div>
        </>
      )}
      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail?.action || ""} eyebrow={"Audit event #" + (detail?.id ?? "")}>
        {detail && (
          <dl className="space-y-2.5 text-[12.5px]">
            {[["When", detail.created_at?.replace("T", " ")], ["Actor", detail.actor_name || "System"], ["Resource", `${detail.entity} ${detail.entity_id ? "#" + detail.entity_id : ""}`],
              ["IP / source", detail.source_ip || "internal"], ["Correlation", detail.correlation_id || "—"]].map(([kk, v]) => (
              <div key={kk} className="rounded-lg border border-lx-border px-3 py-2">
                <dt className="text-[11px] font-semibold uppercase text-slate-400">{kk}</dt>
                <dd className="text-lx-navy">{v as string}</dd>
              </div>
            ))}
            {detail.detail && (
              <div className="rounded-lg border border-lx-border px-3 py-2">
                <dt className="text-[11px] font-semibold uppercase text-slate-400">Detail (redacted)</dt>
                <dd className="max-h-40 overflow-y-auto whitespace-pre-wrap break-all text-lx-navy">{String(detail.detail).slice(0, 600)}</dd>
              </div>
            )}
          </dl>
        )}
      </Modal>
    </Panel>
  );
}

function ConsentVaultTab() {
  const q = useApi<any>("/api/admin/consents");
  const [confirm, setConfirm] = React.useState<any>(null);
  const [recOpen, setRecOpen] = React.useState(false);
  const [err, setErr] = React.useState("");
  const rows: any[] = q.data?.consents || [];
  const expSoon = (r: any) => r.status === "granted" && r.expires_at && new Date(r.expires_at) < new Date(Date.now() + 30 * 86400_000);
  return (
    <div className="space-y-3">
      {err && <Banner tone="danger">{err}</Banner>}
      <Panel title="Consent Vault" subtitle="Purpose, notice version, source and actor are retained for every consent; revocation is downstream-audited."
        actions={<Button size="sm" icon={Plus} onClick={() => setRecOpen(true)}>Record consent</Button>}>
        {q.loading ? <LoadingSkeleton rows={6} /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : (
          <DataTable rows={rows} rowKey={r => r.id} columns={[
            { key: "person_name", label: "Person", render: r => (
              <div><span className="font-medium text-lx-navy">{r.person_name}</span>
                <span className="ml-1.5 text-[11px] text-slate-400">{r.person_role}</span></div>) },
            { key: "purpose", label: "Consent", render: r => (
              <div><span className="text-lx-navy">{r.purpose}</span>
                <span className="ml-1.5 text-[11px] text-slate-400">{r.consent_type} · {r.notice_version} · {r.source}</span></div>) },
            { key: "status", label: "Status", render: r => <StatusChip status={r.status === "granted" ? "Approved" : "Revoked"} /> },
            { key: "granted_at", label: "Granted", render: r => r.granted_at?.slice(0, 10) },
            { key: "expires_at", label: "Expires", render: r => (
              <span className={expSoon(r) ? "font-semibold text-lx-attention" : ""}>{r.expires_at?.slice(0, 10) || "—"}</span>) },
            { key: "act", label: "Action", render: r => r.status === "granted" ? (
              <Button size="sm" variant="dangerOutline" onClick={() => setConfirm(r)}>Revoke</Button>
            ) : <span className="text-[11.5px] text-slate-400">Revoked {r.revoked_at?.slice(0, 10)}</span> },
          ]} empty={<EmptyState title="No consents recorded" description="Record the first guardian consent to start the vault." />} />
        )}
      </Panel>

      <Modal open={!!confirm} onClose={() => setConfirm(null)} title={`Revoke consent — ${confirm?.person_name || ""}`} eyebrow="Confirm action"
        footer={<>
          <Button variant="outline" size="sm" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button variant="danger" size="sm" onClick={async () => {
            setErr("");
            try { await api(`/api/admin/consents/${confirm.id}/revoke`, { method: "POST" }); setConfirm(null); q.reload(); }
            catch (e: any) { setErr(e.message); setConfirm(null); }
          }}>Revoke consent</Button>
        </>}>
        <p className="text-[13px] text-lx-ink">
          Revoking “{confirm?.purpose}” stops the related processing (e.g. WhatsApp sends) and is recorded with your name
          and the current time. The consent history is retained — never deleted.
        </p>
      </Modal>
      <RecordConsentModal open={recOpen} onClose={() => { setRecOpen(false); q.reload(); }} />
    </div>
  );
}

function RecordConsentModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [form, setForm] = React.useState({ person_name: "", person_role: "Guardian", purpose: "WhatsApp announcements", consent_type: "Opt-in", expires_at: "" });
  const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));
  return (
    <Modal open={open} onClose={onClose} title="Record consent" eyebrow="Consent Vault"
      footer={<>
        <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
        <Button size="sm" disabled={busy} onClick={async () => {
          setErr(""); setBusy(true);
          try {
            await api("/api/admin/consents", { method: "POST", body: JSON.stringify({ ...form, captured_by: undefined }) });
            onClose();
          } catch (e: any) { setErr(e.message); }
          setBusy(false);
        }}>{busy ? "Saving…" : "Record consent"}</Button>
      </>}>
      {err && <Banner tone="danger">{err}</Banner>}
      <div className="space-y-3">
        <Field label="Person" required hint="Who consents — guardian name (with student) or staff member">
          <input className={inputCls} value={form.person_name} onChange={e => set("person_name", e.target.value)} placeholder="e.g. Rajesh Verma (guardian of Isha Verma)" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Person role"><Select value={form.person_role} onChange={v => set("person_role", v)} options={[
            { value: "Guardian", label: "Guardian" }, { value: "Staff", label: "Staff" }, { value: "Student (18+)", label: "Student (18+)" }]} /></Field>
          <Field label="Consent type"><Select value={form.consent_type} onChange={v => set("consent_type", v)} options={[
            { value: "Opt-in", label: "Opt-in" }, { value: "Notice", label: "Notice" }]} /></Field>
        </div>
        <Field label="Purpose" required>
          <Select value={form.purpose} onChange={v => set("purpose", v)} options={[
            { value: "WhatsApp announcements", label: "WhatsApp announcements" }, { value: "Biometric attendance", label: "Biometric attendance" },
            { value: "Data sharing — third-party analytics", label: "Data sharing — third-party analytics" }, { value: "Photo & media use", label: "Photo & media use" },
            { value: "CCTV on campus", label: "CCTV on campus" }]} />
        </Field>
        <Field label="Expires" hint="Blank = follow school default (365 days)">
          <input type="date" className={inputCls} value={form.expires_at} onChange={e => set("expires_at", e.target.value)} />
        </Field>
        <Banner tone="info">Only authorized staff can record consent, and the acting user is captured for the audit trail. A generic toggle is not legal proof of consent.</Banner>
      </div>
    </Modal>
  );
}

function RetentionDpoTab() {
  const q = useApi<any>("/api/admin/retention-policy");
  const p = q.data?.policy;
  const [form, setForm] = React.useState<any>(null);
  const [err, setErr] = React.useState(""); const [msg, setMsg] = React.useState(""); const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (p && !form) setForm({ pii_masking: !!p.pii_masking, dpo_mode: !!p.dpo_mode, audit_days: p.audit_days, data_days: p.data_days, consent_expiry_days: p.consent_expiry_days, dpo_email: p.dpo_email }); }, [p]);
  if (q.loading || !form) return q.loading ? <LoadingSkeleton rows={4} /> : <ErrorState message={q.error || "No policy"} onRetry={q.reload} />;
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Retention & DPO policy" subtitle="Changes take effect immediately and are audited with old/new values"
        actions={<Button size="sm" icon={Check} disabled={busy} onClick={async () => {
          setErr(""); setMsg(""); setBusy(true);
          try {
            await api("/api/admin/retention-policy", { method: "PUT", body: JSON.stringify(form) });
            setMsg("Policy saved — effective now. Audit-logged with old/new values."); q.reload();
          } catch (e: any) { setErr(e.message); }
          setBusy(false);
        }}>{busy ? "Saving…" : "Save policy"}</Button>}>
        {err && <Banner tone="danger">{err}</Banner>}
        {msg && <Banner tone="success">{msg}</Banner>}
        <div className="space-y-3">
          {[[{ k: "pii_masking", label: "Enable PII masking in audit logs", hint: "Names, phones and IDs are masked in event details" },
          { k: "dpo_mode", label: "DPO compliance mode", hint: "Stricter consent checks and export approvals" }] as any[]].flat().map((t: any) => (
            <label key={t.k} className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-lx-border px-3.5 py-3">
              <span>
                <span className="block text-[13px] font-medium text-lx-navy">{t.label}</span>
                <span className="text-[11.5px] text-slate-400">{t.hint}</span>
              </span>
              <button role="switch" aria-checked={!!form[t.k]} onClick={() => set(t.k, !form[t.k])}
                className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", form[t.k] ? "bg-lx-primary" : "bg-slate-300")}>
                <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", form[t.k] ? "left-[22px]" : "left-0.5")} />
              </button>
            </label>
          ))}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Audit retention (days)" hint="Statutory minimum 10 years for finance/audit">
              <input type="number" min={30} className={inputCls} value={form.audit_days} onChange={e => set("audit_days", e.target.value)} />
            </Field>
            <Field label="Data retention (days)" hint="Operational records before archival review">
              <input type="number" min={30} className={inputCls} value={form.data_days} onChange={e => set("data_days", e.target.value)} />
            </Field>
            <Field label="Default consent expiry (days)">
              <input type="number" min={7} className={inputCls} value={form.consent_expiry_days} onChange={e => set("consent_expiry_days", e.target.value)} />
            </Field>
            <Field label="DPO email" required>
              <input type="email" className={inputCls} value={form.dpo_email} onChange={e => set("dpo_email", e.target.value)} />
            </Field>
          </div>
        </div>
      </Panel>
      <div className="space-y-4">
        <Panel title="What each field means">
          <ul className="space-y-2.5 text-[12.5px] leading-relaxed text-lx-ink">
            <li><b className="text-lx-navy">Audit retention</b> — how long immutable audit events stay online before archival. Statutory accounting, payment and exam records are exempt from automatic deletion.</li>
            <li><b className="text-lx-navy">Data retention</b> — operational records (messages, logs) are reviewed for deletion after this window.</li>
            <li><b className="text-lx-navy">Consent expiry</b> — default validity of recorded consents; guardians are asked to renew.</li>
            <li><b className="text-lx-navy">DPO compliance mode</b> — enables stricter checks: elevated permission for PII exports and restore operations.</li>
          </ul>
        </Panel>
        <Banner tone="warn" title="Retention runs are previewed first">
          Deletion jobs run asynchronously with a dry-run preview and exception reporting. Records under legal hold are never deleted.
        </Banner>
        <Panel title="Last updated">
          <div className="text-[12.5px] text-lx-ink">Policy saved by <b className="text-lx-navy">{p?.updated_by}</b> on {p?.updated_at?.replace("T", " ")}. Every change records old/new safe values, actor and effective date.</div>
        </Panel>
      </div>
    </div>
  );
}

function DataBackupTab() {
  const q = useApi<any>("/api/admin/backups");
  const [datasets, setDatasets] = React.useState<string[]>(["Students", "Attendance", "Fee invoices"]);
  const [pii, setPii] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState(""); const [msg, setMsg] = React.useState("");
  const [download, setDownload] = React.useState<any>(null);
  const jobs: any[] = q.data?.backups || [];
  const allDatasets: string[] = q.data?.datasets || [];
  const toggle = (d: string) => setDatasets(ds => ds.includes(d) ? ds.filter(x => x !== d) : [...ds, d]);

  React.useEffect(() => {
    if (jobs.some(j => j.status === "queued" || j.status === "running")) {
      const t = setTimeout(() => q.reload(), 1500);
      return () => clearTimeout(t);
    }
  }, [jobs]);

  return (
    <div className="space-y-4">
      {err && <Banner tone="danger">{err}</Banner>}
      {msg && <Banner tone="success">{msg}</Banner>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Create backup" subtitle="Encrypted ZIP generated by a background worker; checksum verified before download is allowed"
          actions={<Button size="sm" icon={HardDriveDownload} disabled={busy} onClick={async () => {
            setErr(""); setMsg(""); setBusy(true);
            try {
              await api("/api/admin/backups", { method: "POST", body: JSON.stringify({ datasets, unmasked_pii: pii, confirm_pii: pii }) });
              setMsg("Backup job queued — the worker verifies the checksum before the artifact becomes downloadable."); q.reload();
            } catch (e: any) { setErr(e.message); }
            setBusy(false);
          }}>{busy ? "Queuing…" : "Create backup ZIP"}</Button>}>
          <div className="space-y-2">
            {allDatasets.map(d => (
              <label key={d} className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-lx-border px-3 py-2.5 text-[12.5px] text-lx-navy hover:bg-lx-soft">
                <input type="checkbox" checked={datasets.includes(d)} onChange={() => toggle(d)} className="h-4 w-4 rounded border-slate-300 accent-[#3048B8]" />
                {d}
              </label>
            ))}
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-red-200 bg-red-50/50 px-3 py-2.5 text-[12.5px] text-red-800">
              <input type="checkbox" checked={pii} onChange={() => setPii(!pii)} className="mt-0.5 h-4 w-4 rounded border-red-300 accent-red-600" />
              <span><b>Include unmasked PII</b> — off by default. Requires elevated permission, a stated reason and additional confirmation. The export is flagged in the audit log.</span>
            </label>
          </div>
        </Panel>
        <Panel title="Backup policy">
          <ul className="space-y-2.5 text-[12.5px] leading-relaxed text-lx-ink">
            <li>• Artifacts are encrypted at rest with a manifest, checksum, schema and app version.</li>
            <li>• Downloads use short-lived links and re-check permission at download time, not just creation.</li>
            <li>• Restores require elevated permission, run in isolation first, and are fully audited.</li>
            <li>• Every job records requester, datasets, size, checksum and expiry (30 days).</li>
          </ul>
          <Banner tone="info">
            Statuses: <b>queued → running → succeeded</b> (or failed). “Succeeded” appears only after the worker verifies the checksum.
          </Banner>
        </Panel>
      </div>
      <Panel title="Backup jobs" subtitle="Only verified artifacts are listed as downloadable"
        actions={<Button size="sm" variant="outline" icon={RefreshCw} onClick={q.reload}>Refresh</Button>}>
        {q.loading ? <LoadingSkeleton rows={3} /> : (
          <DataTable rows={jobs} rowKey={r => r.id} columns={[
            { key: "job_no", label: "Job" },
            { key: "datasets", label: "Data sets", render: r => (
              <span className="text-[12px] text-lx-ink">{(JSON.parse(r.datasets || "[]")).join(", ")}</span>) },
            { key: "pii_mode", label: "PII", render: r => r.pii_mode ? <span className="font-semibold text-red-600">Unmasked</span> : <span className="text-lx-ink">Masked</span> },
            { key: "status", label: "Status", render: r => (
              <span className="inline-flex items-center gap-1.5">
                {(r.status === "queued" || r.status === "running") && <Timer className="h-3.5 w-3.5 animate-pulse text-lx-attention" />}
                <StatusChip status={r.status === "succeeded" ? "Completed" : r.status === "running" ? "In Progress" : r.status === "queued" ? "Queued" : "Failed"} />
              </span>) },
            { key: "size_bytes", label: "Size", render: r => r.size_bytes ? (r.size_bytes / 1024).toFixed(1) + " KB" : "—" },
            { key: "checksum", label: "Checksum", render: r => r.checksum ? <span className="font-mono text-[11px] text-lx-ink">{r.checksum}</span> : "—" },
            { key: "expires_at", label: "Expires", render: r => r.expires_at?.slice(0, 10) || "—" },
            { key: "act", label: "", className: "text-right", render: r => r.status === "succeeded" && (
              <Button size="sm" variant="outline" icon={Download} onClick={async () => {
                try { const d = await api<any>(`/api/admin/backups/${r.id}/download`, { method: "POST" }); setDownload(d); }
                catch (e: any) { setErr(e.message); }
              }}>Download</Button>) },
          ]} empty={<EmptyState title="No backups yet" description="Create the first encrypted backup — it will appear here once the worker verifies the checksum." icon={Database} />} />
        )}
      </Panel>
      <Modal open={!!download} onClose={() => setDownload(null)} title="Signed download link" eyebrow="Backup artifact">
        <p className="text-[13px] text-lx-ink">A short-lived, permission-checked link has been issued for this artifact. The download itself is audit-logged.</p>
        <div className="mt-3 break-all rounded-lg border border-lx-border bg-lx-soft px-3 py-2 font-mono text-[11.5px] text-lx-navy">{download?.url}</div>
        <div className="mt-2 flex items-center gap-4 text-[12px] text-lx-ink">
          <span>Expires in {Math.round((download?.expires_in || 0) / 60)} minutes</span>
          <span>Checksum <b className="font-mono">{download?.checksum}</b></span>
        </div>
      </Modal>
    </div>
  );
}

/* ================================================================== */
/* ================ SUPPORT — TICKING SYSTEM (S17–S18) =============== */
/* ================================================================== */

const TICKET_STATUS: Record<string, { label: string; cls: string }> = {
  open: { label: "Open", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  in_progress: { label: "In Progress", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  awaiting_response: { label: "Awaiting Response", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  resolved: { label: "Resolved", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};
function TicketStatusPill({ status, sla }: { status: string; sla?: { label: string; breach: boolean } }) {
  const s = TICKET_STATUS[status] || TICKET_STATUS.open;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium", s.cls)}>{s.label}</span>
      {sla && (sla.breach
        ? <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-red-600"><AlertOctagon className="h-3 w-3" />SLA breach</span>
        : <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-emerald-700"><CheckCircle2 className="h-3 w-3" />On track</span>)}
    </span>
  );
}

const SUPPORT_TILES = [
  { key: "raise", title: "Raise Ticket", desc: "Create a support ticket — auto-routed to the right team based on category/priority", icon: Ticket, view: "support-raise" },
  { key: "all", title: "All Tickets", desc: "Full searchable queue across every team with filters and SLA state", icon: ClipboardList, view: "support-queue" },
  { key: "my", title: "My Tickets", desc: "Tickets assigned to my teams plus tickets I raised", icon: UserCheck, view: "support-queue", params: { mine: "1" } },
  { key: "kb", title: "Knowledge Base", desc: "Search solutions and how-to articles for common school ERP issues", icon: BookOpen, view: "support-kb" },
  { key: "sla", title: "SLA Report", desc: "Response/resolution compliance by priority with breach list", icon: Timer, view: "support-sla" },
  { key: "mine-raised", title: "Raised by Me", desc: "Everything I submitted, with live status and thread updates", icon: Inbox, view: "support-queue", params: { raised: "1" } },
  { key: "reports", title: "Ticket Reports", desc: "Volume by category, priority, team and status over time", icon: BarChart3, view: "support-reports" },
  { key: "staff", title: "Staff Activity", desc: "Team workload, resolution speed and agent contribution", icon: Activity, view: "support-staff" },
];

export function SupportHubView() {
  const n = useApp(s => s.navigate);
  const q = useApi<any>("/api/support/overview");
  const k = q.data?.kpis || {};
  const recent: any[] = q.data?.recent || [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
            <h1 className="text-xl font-bold text-lx-navy">Support — Ticketing System</h1>
            <p className="text-[12.5px] text-lx-ink">Raise and track technical, fee, login and school ERP issues — with SLA timers, comments and notifications.</p></div>
        <div className="flex items-center gap-2">
          <Button variant="outline" icon={ClipboardList} onClick={() => n("administration", "support-queue", undefined, [{ label: "Support — Ticketing System", view: "support" }, "All Tickets"])}>View All</Button>
          <Button icon={Ticket} onClick={() => n("administration", "support-raise", undefined, [{ label: "Support — Ticketing System", view: "support" }, "Raise a New Support Ticket"])}>Raise Ticket</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-6">
        <KpiCard label="Open Tickets" value={k.open ?? "—"} icon={Ticket} />
        <KpiCard label="In Progress" value={k.in_progress ?? "—"} icon={Timer} tone="bg-blue-50 text-blue-600" />
        <KpiCard label="Awaiting Response" value={k.awaiting_response ?? "—"} icon={MessageSquare} tone="bg-amber-50 text-lx-attention" />
        <KpiCard label="Resolved" value={k.resolved ?? "—"} icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Avg Resolution" value={k.avg_resolution_hours !== null && k.avg_resolution_hours !== undefined ? k.avg_resolution_hours + "h" : "—"} context="resolved tickets only" icon={TrendingUp} tone="bg-violet-50 text-lx-ai" />
        <KpiCard label="SLA Breaches" value={k.sla_breaches ?? "—"} icon={AlertOctagon} tone={(k.sla_breaches ?? 0) > 0 ? "bg-red-50 text-red-600" : "bg-emerald-50 text-lx-positive"} />
      </div>

      <CardGridTiles tiles={SUPPORT_TILES} />

      <Panel title="Recent Tickets" subtitle="Click a row to open the ticket detail and its chronological event thread">
        {q.loading ? <LoadingSkeleton rows={4} /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : (
          <DataTable rows={recent} rowKey={r => r.id} onRowClick={r => n("administration", "support-ticket", { id: r.id }, [{ label: "Support — Ticketing System", view: "support" }, r.ticket_no])} columns={[
            { key: "ticket_no", label: "Ticket ID", render: r => <span className="font-mono text-[12px] font-semibold text-lx-primary">{r.ticket_no}</span> },
            { key: "subject", label: "Summary", render: r => <span className="line-clamp-1 max-w-[380px] font-medium text-lx-navy">{r.subject}</span> },
            { key: "priority", label: "Urgency", render: r => <StatusChip status={r.priority === "Urgent" ? "Overdue" : r.priority === "High" ? "Pending" : r.priority === "Low" ? "Draft" : "Open"} /> },
            { key: "team", label: "Team", render: r => <span className="text-[12px] text-lx-ink">{r.team}</span> },
            { key: "status", label: "Status", render: r => <TicketStatusPill status={r.status} sla={r.sla} /> },
            { key: "created_at", label: "Raised", render: r => r.created_at?.slice(0, 10) },
            { key: "go", label: "", className: "text-right", render: r => <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-lx-primary">Open<ChevronRight className="h-3.5 w-3.5" /></span> },
          ]} empty={<EmptyState title="No tickets yet" description="Raise the first support ticket to see it here." icon={LifeBuoy} />} />
        )}
      </Panel>
    </div>
  );
}

function CardGridTiles({ tiles }: { tiles: typeof SUPPORT_TILES }) {
  const n = useApp(s => s.navigate);
  return (
    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {tiles.map(t => {
        const Icon = t.icon;
        return (
          <button key={t.key} onClick={() => n("administration", t.view, t.params, [{ label: "Support — Ticketing System", view: "support" }, t.title])}
            className="group flex w-full flex-col items-start gap-2.5 rounded-2xl border border-lx-border bg-white p-4 text-left shadow-[0_1px_2px_rgba(23,43,85,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#B9C8EA] hover:bg-[#F7F9FE] hover:shadow-[0_10px_24px_rgba(48,72,184,0.14)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-lx-primary">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F1F4F9] text-[#5B6B8C] transition-all duration-200 group-hover:bg-lx-primary group-hover:text-white"><Icon className="h-5 w-5" /></div>
            <div>
              <div className="text-[14.5px] font-semibold leading-tight text-lx-navy">{t.title}</div>
              <div className="mt-1 line-clamp-2 text-[12.5px] leading-snug text-lx-ink">{t.desc}</div>
            </div>
            <span className="mt-auto inline-flex items-center gap-1 text-[12.5px] font-semibold text-lx-primary transition-all group-hover:gap-1.5">Open module<ChevronRight className="h-3.5 w-3.5" /></span>
          </button>
        );
      })}
    </div>
  );
}

const TICKET_CATEGORIES = ["Technical", "Login & access", "Fees & payments", "Student data", "Data correction", "Onboarding", "Training", "Feature request", "Other"];
const TICKET_PRIORITIES = ["Low", "Medium", "High", "Urgent"];

export function RaiseTicketView() {
  const back = useApp(s => s.back);
  const [form, setForm] = React.useState({ subject: "", description: "", category: "Technical", priority: "Medium", phone: "", team: "", attachment_name: "" });
  const [preview, setPreview] = React.useState<any>(null);
  const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  React.useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      api<any>("/api/support/routing-preview", { method: "POST", body: JSON.stringify({ category: form.category, priority: form.priority }) })
        .then(d => { if (live) setPreview(d); }).catch(() => { if (live) setPreview(null); });
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [form.category, form.priority]);

  const submit = async () => {
    setErr(""); setBusy(true);
    try {
      const d = await api<any>("/api/support/tickets", { method: "POST", body: JSON.stringify(form) });
      useApp.getState().navigate("administration", "support-ticket", { id: d.ticket.id }, [{ label: "Support — Ticketing System", view: "support" }, "Raise a New Support Ticket", d.ticket.ticket_no]);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-bold text-lx-navy">Raise a New Support Ticket</h1>
            <p className="text-[12.5px] text-lx-ink">The auto-assignment preview uses the same routing engine that will persist your ticket.</p></div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={back}>Cancel</Button>
          <Button icon={Send} disabled={busy} onClick={submit}>{busy ? "Submitting…" : "Submit Ticket"}</Button>
        </div>
      </div>

      {err && <Banner tone="danger" title="Could not submit">{err}</Banner>}

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <Panel title="Ticket Details">
          <div className="space-y-3.5">
            <Field label="Subject" required hint="One line — what is broken or needed">
              <input className={inputCls} value={form.subject} onChange={e => set("subject", e.target.value)} placeholder="e.g. Marks entry page slow during peak hours" />
            </Field>
            <Field label="Description" required hint="Steps to reproduce, expected vs actual. Redact passwords, card data and unnecessary student PII.">
              <textarea className={inputCls + " min-h-[110px] py-2"} value={form.description} onChange={e => set("description", e.target.value)}
                placeholder="What happened, when, who is affected, what you expected instead…" />
            </Field>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="Category" required>
                <Select value={form.category} onChange={v => set("category", v)} options={TICKET_CATEGORIES.map(c => ({ value: c, label: c }))} />
              </Field>
              <Field label="Priority" required hint="Drives the SLA clock, not access rights">
                <Select value={form.priority} onChange={v => set("priority", v)} options={TICKET_PRIORITIES.map(c => ({ value: c, label: c }))} />
              </Field>
              <Field label="Your phone" hint="Optional — for urgent callbacks">
                <input className={inputCls} value={form.phone} onChange={e => set("phone", e.target.value)} placeholder="+91 98765 00000" />
              </Field>
              <Field label="Department / Team" hint="Leave to auto-routing or pick explicitly">
                <Select value={form.team} onChange={v => set("team", v)} placeholder="Auto-assign by rule"
                  options={["Technical Support", "IT Accounts", "Finance Desk", "Registrar Office", "Onboarding Team", "Training Team", "Product Team", "Helpdesk"].map(c => ({ value: c, label: c }))} />
              </Field>
            </div>
            <Field label="Attachments" hint="PNG, JPG, PDF, CSV, XLSX, TXT, LOG, ZIP · max 10 MB · scanned for malware">
              <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-lx-border bg-lx-soft/50 px-4 py-7 text-center transition-colors hover:border-[#B9C8EA] hover:bg-lx-soft">
                <Paperclip className="h-5 w-5 text-slate-400" />
                <span className="text-[12.5px] font-medium text-lx-navy">{form.attachment_name || "Drop screenshots, logs or receipts here — or click to browse"}</span>
                <span className="text-[11px] text-slate-400">Warn me before uploading sensitive data</span>
                <input type="file" className="hidden" onChange={e => set("attachment_name", e.target.files?.[0]?.name || "")} />
              </label>
            </Field>
          </div>
        </Panel>

        <Panel title="Auto-Assignment Preview" subtitle="Deterministic — the persisted ticket follows this exact rule">
          {preview === null ? <InlineLoader label="Evaluating routing rule" /> : (
            <div className="space-y-3.5">
              <div className="rounded-xl border border-lx-border bg-lx-soft/60 px-3.5 py-3">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Office Hours</div>
                <div className="mt-0.5 text-[13px] font-medium text-lx-navy">{preview.office_hours?.days} · {preview.office_hours?.from}–{preview.office_hours?.to}</div>
                <div className="text-[11.5px] text-lx-ink">Timezone {preview.office_hours?.tz} — SLA pauses outside hours</div>
              </div>
              <div className="rounded-xl border border-lx-border px-3.5 py-3">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">SLA Targets ({form.priority})</div>
                <div className="mt-1 flex gap-2">
                  <span className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-[12px] font-semibold text-blue-700">First response · {Math.round(preview.sla_response_min / 60 * 10) / 10}h</span>
                  <span className="rounded-lg bg-violet-50 px-2.5 py-1.5 text-[12px] font-semibold text-lx-ai">Resolution · {Math.round(preview.sla_resolution_min / 60 * 10) / 10}h</span>
                </div>
              </div>
              <div className="rounded-xl border border-lx-border px-3.5 py-3">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Routing Rule</div>
                <div className="mt-0.5 text-[12.5px] leading-relaxed text-lx-ink">{preview.routing_rule}</div>
              </div>
              <div className="rounded-xl border border-lx-border px-3.5 py-3">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Assigned Team</div>
                <div className="mt-1 flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-lx-primary text-white"><LifeBuoy className="h-3.5 w-3.5" /></span>
                  <span className="text-[13.5px] font-semibold text-lx-navy">{form.team || preview.team}</span>
                </div>
              </div>
              <div className="rounded-xl border border-lx-border px-3.5 py-3">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Lifecycle Preview</div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {(preview.lifecycle || []).map((l: string, i: number) => (
                    <React.Fragment key={l}>
                      <span className="rounded-full border border-lx-border bg-white px-2.5 py-1 text-[11px] font-medium text-lx-navy">{l}</span>
                      {i < (preview.lifecycle || []).length - 1 && <ChevronRight className="h-3 w-3 text-slate-300" />}
                    </React.Fragment>
                  ))}
                </div>
              </div>
              <Banner tone="info">Suggested answers from the Knowledge Base appear after submission — they never auto-submit or change your priority.</Banner>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

export function TicketQueueView({ mode }: { mode?: "all" | "mine" | "raised" }) {
  const n = useApp(s => s.navigate);
  const [page, setPage] = React.useState(1);
  const [status, setStatus] = React.useState("all");
  const [priority, setPriority] = React.useState("");
  const [team, setTeam] = React.useState("");
  const [search, setSearch] = React.useState("");
  const kind = mode || "all";
  const path = `/api/support/tickets?page=${page}&limit=15&status=${status}${priority ? `&priority=${priority}` : ""}${team ? `&team=${encodeURIComponent(team)}` : ""}${search ? `&search=${encodeURIComponent(search)}` : ""}${kind === "mine" ? "&mine=1" : ""}${kind === "raised" ? "&raised_by_me=1" : ""}`;
  const q = useApi<any>(path);
  const rows: any[] = q.data?.tickets || [];
  const titles = { all: "All Tickets", mine: "My Tickets", raised: "Raised by Me" };
  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-bold text-lx-navy">{titles[kind]}</h1>
          <p className="text-[12.5px] text-lx-ink">
            {kind === "all" && "Full queue across every team — server-side search with role-scope filters."}
            {kind === "mine" && "Tickets assigned to my teams, plus tickets I raised — your support desk in one list."}
            {kind === "raised" && "Everything you submitted, with live status and thread updates."}
          </p></div>
      <FilterBar>
        <SearchInput value={search} onChange={v => { setSearch(v); setPage(1); }} placeholder="Search subject or ticket no" className="w-64" />
        <Select value={status} onChange={v => { setStatus(v); setPage(1); }} options={[
          { value: "all", label: "All statuses" }, { value: "open", label: "Open" }, { value: "in_progress", label: "In Progress" },
          { value: "awaiting_response", label: "Awaiting Response" }, { value: "resolved", label: "Resolved" }]} />
        <Select value={priority} onChange={v => { setPriority(v); setPage(1); }} placeholder="All priorities"
          options={TICKET_PRIORITIES.map(p => ({ value: p, label: p }))} />
        <Select value={team} onChange={v => { setTeam(v); setPage(1); }} placeholder="All teams"
          options={(q.data?.teams || []).map((t: string) => ({ value: t, label: t }))} />
      </FilterBar>
      <Panel>
        {q.loading ? <LoadingSkeleton rows={6} /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : (
          <>
            <DataTable rows={rows} rowKey={r => r.id} onRowClick={r => n("administration", "support-ticket", { id: r.id }, [{ label: "Support — Ticketing System", view: "support" }, r.ticket_no])} columns={[
              { key: "ticket_no", label: "Ticket ID", render: r => <span className="font-mono text-[12px] font-semibold text-lx-primary">{r.ticket_no}</span> },
              { key: "subject", label: "Subject", render: r => (
                <div className="max-w-[360px]">
                  <div className="line-clamp-1 font-medium text-lx-navy">{r.subject}</div>
                  <div className="text-[11px] text-slate-400">{r.requester_name} · {r.category}</div>
                </div>) },
              { key: "priority", label: "Priority", render: r => <StatusChip status={r.priority === "Urgent" ? "Overdue" : r.priority === "High" ? "Pending" : r.priority === "Low" ? "Draft" : "Open"} /> },
              { key: "team", label: "Team" },
              { key: "status", label: "Status", render: r => <TicketStatusPill status={r.status} sla={r.sla} /> },
              { key: "created_at", label: "Raised", render: r => r.created_at?.slice(0, 10) },
              { key: "go", label: "", className: "text-right", render: r => <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-lx-primary">Open<ChevronRight className="h-3.5 w-3.5" /></span> },
            ]} empty={<EmptyState title="No tickets match" description="Try clearing filters or raising a new ticket." icon={LifeBuoy} />} />
            <div className="mt-3"><Pager page={page} total={q.data?.total || 0} limit={15} onPage={setPage} unit="tickets" /></div>
          </>
        )}
      </Panel>
    </div>
  );
}

export function TicketDetailView({ id }: { id: number }) {
  const n = useApp(s => s.navigate);
  const q = useApi<any>(`/api/support/tickets/${id}`);
  const [comment, setComment] = React.useState("");
  const [internal, setInternal] = React.useState(false);
  const [statusTo, setStatusTo] = React.useState("");
  const [resolveOpen, setResolveOpen] = React.useState(false);
  const [summary, setSummary] = React.useState("");
  const [assignOpen, setAssignOpen] = React.useState(false);
  const [assignTeam, setAssignTeam] = React.useState("");
  const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const t = q.data?.ticket;
  const events: any[] = q.data?.events || [];
  if (q.loading) return <LoadingSkeleton rows={6} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;

  const act = async (fn: () => Promise<any>) => { setErr(""); setBusy(true); try { await fn(); q.reload(); } catch (e: any) { setErr(e.message); } setBusy(false); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[13px] font-bold text-lx-primary">{t.ticket_no}</span>
            <TicketStatusPill status={t.status} sla={t.sla} />
          </div>
          <h1 className="text-[17px] font-bold leading-tight text-lx-navy">{t.subject}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={statusTo} onChange={setStatusTo} placeholder="Change status…"
            options={(["in_progress", "awaiting_response", "open"].filter(s => s !== t.status && (STATUS_FLOW_UI[t.status] || []).includes(s))).map(s => ({ value: s, label: TICKET_STATUS[s].label }))} />
          <Button size="sm" variant="soft" disabled={!statusTo || busy} onClick={() => act(() => api(`/api/support/tickets/${t.id}/events`, { method: "POST", body: JSON.stringify({ kind: "comment", body: comment.trim() || null, status: statusTo }) }).then(() => { setStatusTo(""); setComment(""); }))}>Apply status</Button>
          <Button size="sm" variant="outline" onClick={() => { setAssignTeam(t.team); setAssignOpen(true); }}>Reassign</Button>
          {t.status !== "resolved" && <Button size="sm" icon={CheckCircle2} onClick={() => setResolveOpen(true)}>Resolve</Button>}
        </div>
      </div>

      {err && <Banner tone="danger">{err}</Banner>}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Panel title="Ticket details">
            <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-lx-ink">{t.description}</p>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[12px] text-lx-ink">
              <span>Raised by <b className="text-lx-navy">{t.requester_name}</b></span>
              {t.phone && <span>Phone {t.phone}</span>}
              {t.attachment_name && <span className="inline-flex items-center gap-1 text-lx-primary"><Paperclip className="h-3 w-3" />{t.attachment_name}</span>}
              <span>{t.created_at?.replace("T", " ").slice(0, 16)}</span>
            </div>
          </Panel>
          <Panel title={`Event thread (${events.length})`} subtitle="Chronological — public comments and internal notes are kept separate">
            <div className="space-y-3">
              {events.map(ev => (
                <div key={ev.id} className={cn("rounded-xl border px-3.5 py-2.5", ev.kind === "internal" ? "border-amber-200 bg-amber-50/60" : ev.kind === "created" ? "border-lx-border bg-lx-soft/60" : "border-lx-border bg-white")}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-lx-navy">{ev.actor}</span>
                    <span className="flex items-center gap-2 text-[11px] text-slate-400">
                      {ev.kind === "internal" && <span className="rounded bg-amber-100 px-1.5 py-px font-semibold text-amber-700">Internal note</span>}
                      {ev.kind === "status" && <span className="rounded bg-blue-50 px-1.5 py-px font-semibold text-blue-600">Status</span>}
                      {ev.kind === "resolved" && <span className="rounded bg-emerald-50 px-1.5 py-px font-semibold text-emerald-700">Resolution</span>}
                      {ev.created_at?.replace("T", " ").slice(5, 16)}
                    </span>
                  </div>
                  {ev.body && <div className="mt-1 whitespace-pre-wrap text-[12.5px] leading-relaxed text-lx-ink">{ev.body}</div>}
                </div>
              ))}
            </div>
            <div className="mt-4 space-y-2 rounded-xl border border-lx-border bg-lx-soft/40 p-3">
              <textarea className={inputCls + " min-h-[72px] py-2"} value={comment} onChange={e => setComment(e.target.value)}
                placeholder={internal ? "Internal note — visible to support staff only" : "Write a reply to the requester…"} />
              <div className="flex items-center justify-between">
                <label className="flex cursor-pointer items-center gap-2 text-[12px] text-lx-ink">
                  <input type="checkbox" checked={internal} onChange={() => setInternal(!internal)} className="h-4 w-4 rounded border-slate-300 accent-[#3048B8]" />
                  Internal note (not shown to requester)
                </label>
                <Button size="sm" icon={Send} disabled={busy || comment.trim().length < 2} onClick={() => act(() => api(`/api/support/tickets/${t.id}/events`, { method: "POST", body: JSON.stringify({ kind: internal ? "internal" : "comment", body: comment.trim() }) }).then(() => setComment("")))}>
                  {internal ? "Add note" : "Send reply"}
                </Button>
              </div>
            </div>
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel title="SLA & routing">
            <dl className="space-y-2.5 text-[12.5px]">
              {[["Team", t.team], ["Category", t.category], ["Priority", t.priority],
              ["First response target", Math.round(t.sla_response_min / 60 * 10) / 10 + "h"],
              ["Resolution target", Math.round(t.sla_resolution_min / 60 * 10) / 10 + "h"],
              ["Routing rule", t.routing_rule]].map(([kk, v]) => (
                <div key={kk} className="rounded-lg border border-lx-border px-3 py-2">
                  <dt className="text-[11px] font-semibold uppercase text-slate-400">{kk}</dt>
                  <dd className="text-lx-navy">{v as string}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          {t.status === "resolved" && (
            <Panel title="Resolution">
              <div className="text-[12.5px] leading-relaxed text-lx-ink">{t.resolution_summary}</div>
              <div className="mt-2 text-[11.5px] text-slate-400">Resolved {t.resolved_at?.replace("T", " ").slice(0, 16)}</div>
            </Panel>
          )}
          <Panel title="Related actions">
            <div className="space-y-2">
              <Button variant="outline" size="sm" className="w-full" icon={BookOpen} onClick={() => n("administration", "support-kb", undefined, [{ label: "Support — Ticketing System", view: "support" }, "Knowledge Base"])}>Search Knowledge Base</Button>
              <Button variant="outline" size="sm" className="w-full" icon={ClipboardList} onClick={() => n("administration", "support-queue", undefined, [{ label: "Support — Ticketing System", view: "support" }, "All Tickets"])}>Back to queue</Button>
            </div>
          </Panel>
        </div>
      </div>

      <Modal open={resolveOpen} onClose={() => setResolveOpen(false)} title="Resolve ticket" eyebrow={t.ticket_no}
        footer={<>
          <Button variant="outline" size="sm" onClick={() => setResolveOpen(false)}>Cancel</Button>
          <Button size="sm" disabled={busy || summary.trim().length < 10} onClick={() => act(() => api(`/api/support/tickets/${t.id}/resolve`, { method: "POST", body: JSON.stringify({ summary }) }).then(() => { setResolveOpen(false); setSummary(""); }))}>Resolve ticket</Button>
        </>}>
        <Field label="Resolution summary" required hint="10+ characters — what fixed it, for the requester and the audit trail">
          <textarea className={inputCls + " min-h-[90px] py-2"} value={summary} onChange={e => setSummary(e.target.value)} placeholder="Root cause and the fix applied…" />
        </Field>
      </Modal>

      <Modal open={assignOpen} onClose={() => setAssignOpen(false)} title="Reassign ticket" eyebrow={t.ticket_no}
        footer={<>
          <Button variant="outline" size="sm" onClick={() => setAssignOpen(false)}>Cancel</Button>
          <Button size="sm" disabled={busy || !assignTeam} onClick={() => act(() => api(`/api/support/tickets/${t.id}/assignment`, { method: "PATCH", body: JSON.stringify({ team: assignTeam }) }).then(() => setAssignOpen(false)))}>Assign</Button>
        </>}>
        <Field label="Team" required>
          <Select value={assignTeam} onChange={setAssignTeam} options={["Technical Support", "IT Accounts", "Finance Desk", "Registrar Office", "Onboarding Team", "Training Team", "Product Team", "Helpdesk"].map(c => ({ value: c, label: c }))} />
        </Field>
      </Modal>
    </div>
  );
}
const STATUS_FLOW_UI: Record<string, string[]> = { open: ["in_progress", "awaiting_response", "resolved"], in_progress: ["awaiting_response", "resolved"], awaiting_response: ["in_progress", "resolved"], resolved: ["open"] };

export function SupportKbView() {
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState<number | null>(null);
  const query = useApi<any>(q.trim().length >= 2 ? `/api/support/kb?q=${encodeURIComponent(q)}` : "/api/support/kb");
  const articles: any[] = query.data?.articles || [];
  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-bold text-lx-navy">Knowledge Base</h1>
          <p className="text-[12.5px] text-lx-ink">Search solutions or article content — permission-filtered for your school.</p></div>
      <SearchInput value={q} onChange={setQ} placeholder="Search solutions or article content" className="max-w-md" />
      <div className="grid gap-3.5 lg:grid-cols-2">
        {query.loading ? <LoadingSkeleton rows={4} /> : articles.map(a => (
          <Panel key={a.id} title={a.title} subtitle={a.tags.join(" · ")}
            actions={open === a.id ? <Button size="sm" variant="ghost" onClick={() => setOpen(null)}>Collapse</Button> : <Button size="sm" variant="soft" onClick={() => setOpen(a.id)}>Read article</Button>}>
            <p className="text-[12.5px] leading-relaxed text-lx-ink">{open === a.id ? a.body : a.summary}</p>
          </Panel>
        ))}
        {!query.loading && articles.length === 0 && <EmptyState title="No articles match" description="Try a different search term." icon={BookOpen} />}
      </div>
    </div>
  );
}

export function SupportSlaReportView() {
  const q = useApi<any>("/api/support/sla-report");
  const d = q.data;
  if (q.loading) return <LoadingSkeleton rows={5} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-bold text-lx-navy">SLA Report</h1>
          <p className="text-[12.5px] text-lx-ink">{d?.window}. Breached tickets escalate once to the team lead.</p></div>
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiCard label="SLA Compliance" value={d?.compliance_pct !== null && d?.compliance_pct !== undefined ? d.compliance_pct + "%" : "—"} context="of resolved tickets" icon={CheckCircle2} tone="bg-emerald-50 text-lx-positive" />
        <KpiCard label="Resolved" value={d?.resolved ?? "—"} icon={CheckCircle2} />
        <KpiCard label="Met SLA" value={d?.met ?? "—"} icon={Timer} tone="bg-blue-50 text-blue-600" />
        <KpiCard label="Breaches" value={d?.breached ?? "—"} icon={AlertOctagon} tone={(d?.breached ?? 0) > 0 ? "bg-red-50 text-red-600" : "bg-emerald-50 text-lx-positive"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="By priority">
          <BarChart data={(d?.by_priority || []).map((x: any) => ({ label: x.priority, value: x.total, tone: x.breached > 0 ? "linear-gradient(180deg,#FCA5A5,#EF4444)" : undefined }))} />
          <div className="mt-3">
            <DataTable rows={d?.by_priority || []} columns={[
              { key: "priority", label: "Priority", render: r => <span className="font-medium">{r.priority}</span> },
              { key: "total", label: "Total" }, { key: "resolved", label: "Resolved" },
              { key: "breached", label: "Breached", render: r => r.breached > 0 ? <span className="font-semibold text-red-600">{r.breached}</span> : <span className="text-lx-positive">0</span> },
            ]} />
          </div>
        </Panel>
        <Panel title="Breached tickets" subtitle="Overdue against first-response or resolution targets">
          <DataTable rows={d?.breach_list || []} rowKey={r => r.id} columns={[
            { key: "ticket_no", label: "Ticket", render: r => <span className="font-mono text-[12px] font-semibold text-lx-primary">{r.ticket_no}</span> },
            { key: "subject", label: "Subject", render: r => <span className="line-clamp-1 max-w-[240px]">{r.subject}</span> },
            { key: "priority", label: "Priority" }, { key: "team", label: "Team" },
          ]} empty={<EmptyState title="No breaches" description="All tickets are within their SLA targets." icon={CheckCircle2} />} />
        </Panel>
      </div>
    </div>
  );
}

export function SupportStaffActivityView() {
  const q = useApi<any>("/api/support/staff-activity");
  const rows: any[] = q.data?.teams || [];
  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-bold text-lx-navy">Staff Activity</h1>
          <p className="text-[12.5px] text-lx-ink">Team workload, resolution speed and agent contribution across the support desk.</p></div>
      {q.loading ? <LoadingSkeleton rows={4} /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : (
        <Panel>
          <DataTable rows={rows} rowKey={r => r.team} columns={[
            { key: "team", label: "Team", render: r => <span className="font-semibold text-lx-navy">{r.team}</span> },
            { key: "open", label: "Open", render: r => r.open > 0 ? <span className="font-semibold text-lx-attention">{r.open}</span> : "0" },
            { key: "resolved", label: "Resolved", render: r => <span className="text-lx-positive">{r.resolved}</span> },
            { key: "avg_resolution_hours", label: "Avg Resolution", render: r => r.avg_resolution_hours !== null ? r.avg_resolution_hours + "h" : <span className="text-slate-400">—</span> },
            { key: "breached", label: "Breaches", render: r => r.breached > 0 ? <span className="font-semibold text-red-600">{r.breached}</span> : "0" },
            { key: "top_agents", label: "Top agents", render: r => (
              <div className="flex flex-wrap gap-1.5">
                {(r.top_agents || []).map((a: any) => (
                  <span key={a.agent} className="rounded-md border border-lx-border bg-lx-soft px-1.5 py-0.5 text-[11px] text-lx-navy">{a.agent.replace(" agent", "")} · {a.events}</span>
                ))}
                {(!r.top_agents || r.top_agents.length === 0) && <span className="text-slate-400">No recorded activity yet</span>}
              </div>) },
          ]} empty={<EmptyState title="No team activity yet" />} />
        </Panel>
      )}
    </div>
  );
}

export function SupportReportsView() {
  const q = useApi<any>("/api/support/ticket-reports");
  const d = q.data;
  if (q.loading) return <LoadingSkeleton rows={5} />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-bold text-lx-navy">Ticket Reports</h1>
          <p className="text-[12.5px] text-lx-ink">Volume by category, priority, team and status — {d?.total ?? 0} tickets in window.</p></div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="By category"><BarChart data={(d?.by_category || []).map((x: any) => ({ label: x.category.split(" ")[0], value: x.c }))} /></Panel>
        <Panel title="By team"><BarChart data={(d?.by_team || []).map((x: any) => ({ label: x.team.split(" ")[0], value: x.c }))} /></Panel>
        <Panel title="Ticket trend" subtitle="Opened per day (last 14 active days)">
          <LineChart data={(d?.trend || []).map((x: any) => ({ label: x.d.slice(5), value: x.c }))} unit="" />
        </Panel>
        <Panel title="By status">
          <DataTable rows={d?.by_status || []} columns={[
            { key: "status", label: "Status", render: r => <span className="font-medium">{TICKET_STATUS[r.status]?.label || r.status}</span> },
            { key: "c", label: "Tickets" },
          ]} />
        </Panel>
      </div>
    </div>
  );
}
