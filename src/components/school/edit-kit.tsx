"use client";
// Edit-in-place kit: any section of a profile shows its values and, behind a
// pencil, the same fields as inputs. Save sends only what changed; the caller's
// onSave writes to the owning module, so the change shows up everywhere.
import * as React from "react";
import { Pencil, Check, X, Loader2 } from "lucide-react";
import { Panel, Button, Banner, inputCls } from "./shared";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";

export type EField = {
  key: string; label: string;
  type?: "text" | "date" | "select" | "textarea" | "tel" | "email" | "number" | "month";
  options?: { value: string; label: string }[];
  full?: boolean; placeholder?: string; hint?: string; required?: boolean;
  readOnly?: boolean; hidden?: boolean;
  render?: (v: any, values: Record<string, any>) => React.ReactNode;
};

const show = (f: EField, v: any, values: Record<string, any>) => {
  if (f.render) return f.render(v, values);
  if (v == null || v === "") return <span className="text-slate-400">—</span>;
  if (f.type === "select") return f.options?.find(o => o.value === String(v))?.label ?? String(v);
  return String(v);
};

export function EditableCard({ title, subtitle, fields, values, canEdit = true, onSave, actions, columns = 3, className, savedNote, children, editLabel = "Edit" }: {
  title: React.ReactNode; subtitle?: string; fields: EField[]; values: Record<string, any>;
  canEdit?: boolean; onSave: (changes: Record<string, any>) => Promise<any>; actions?: React.ReactNode;
  columns?: 2 | 3 | 4; className?: string; savedNote?: string; children?: React.ReactNode; editLabel?: string;
}) {
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState<Record<string, any>>({});
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const vis = fields.filter(f => !f.hidden);
  const start = () => { setDraft(Object.fromEntries(vis.map(f => [f.key, values?.[f.key] ?? ""]))); setErr(""); setEditing(true); };
  const changes = () => Object.fromEntries(vis.filter(f => !f.readOnly && String(draft[f.key] ?? "") !== String(values?.[f.key] ?? "")).map(f => [f.key, draft[f.key]]));
  const save = async () => {
    const c = changes();
    if (!Object.keys(c).length) { setEditing(false); return; }
    const missing = vis.filter(f => f.required && !String(draft[f.key] ?? "").trim()).map(f => f.label);
    if (missing.length) { setErr(`Please fill: ${missing.join(", ")}`); return; }
    setBusy(true); setErr("");
    try {
      await onSave(c);
      setEditing(false);
      toast({ title: "Saved", description: savedNote || "Updated here and in every module that shows it." });
    } catch (e: any) { setErr(e?.message || "Could not save"); }
    setBusy(false);
  };
  const grid = columns === 2 ? "sm:grid-cols-2" : columns === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2 lg:grid-cols-3";
  return (
    <Panel title={title} subtitle={subtitle} className={className}
      actions={<>
        {!editing && actions}
        {canEdit && !editing && <Button size="sm" variant="outline" icon={Pencil} onClick={start} aria-label={`Edit ${typeof title === "string" ? title : "section"}`}>{editLabel}</Button>}
        {editing && <>
          <Button size="sm" variant="ghost" icon={X} onClick={() => setEditing(false)} disabled={busy}>Cancel</Button>
          <Button size="sm" icon={busy ? Loader2 : Check} onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </>}
      </>}>
      <div>
        {err && <div className="mb-3"><Banner tone="danger">{err}</Banner></div>}
        <dl className={cn("grid grid-cols-1 gap-x-4 gap-y-3 text-[12.5px]", grid)}>
          {vis.map(f => (
            <div key={f.key} className={cn(f.full && "sm:col-span-full")}>
              <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{f.label}{editing && f.required && <span className="text-red-500"> *</span>}</dt>
              <dd className="mt-0.5 font-medium text-lx-navy">
                {editing && !f.readOnly ? <FieldInput f={f} value={draft[f.key]} onChange={v => setDraft(d => ({ ...d, [f.key]: v }))} /> : show(f, values?.[f.key], values || {})}
                {editing && f.hint && <span className="mt-0.5 block text-[11px] font-normal text-slate-400">{f.hint}</span>}
              </dd>
            </div>
          ))}
        </dl>
        {children}
      </div>
    </Panel>
  );
}

export function FieldInput({ f, value, onChange }: { f: EField; value: any; onChange: (v: any) => void }) {
  const v = value ?? "";
  if (f.type === "select") return (
    <select className={inputCls} value={String(v)} onChange={e => onChange(e.target.value)} aria-label={f.label}>
      <option value="">—</option>
      {f.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
  if (f.type === "textarea") return <textarea className={cn(inputCls, "h-20 py-2")} value={v} onChange={e => onChange(e.target.value)} placeholder={f.placeholder} aria-label={f.label} />;
  return <input className={inputCls} type={f.type === "tel" ? "tel" : f.type || "text"} value={v} onChange={e => onChange(e.target.value)} placeholder={f.placeholder} aria-label={f.label} />;
}

export const BLOOD = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map(x => ({ value: x, label: x }));
export const GENDER = [{ value: "M", label: "Male" }, { value: "F", label: "Female" }, { value: "O", label: "Other" }];
export const CATEGORY = ["GEN", "OBC", "SC", "ST", "EWS"].map(x => ({ value: x, label: x }));
