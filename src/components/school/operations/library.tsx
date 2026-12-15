"use client";
import { CUR } from "@/lib/school/locale";
// Library — overview, catalogue, scan & issue (camera barcode or manual), circulation, holds, fines and reports.
import * as React from "react";
import { Library as LibIcon, BookOpen, BookCopy, Clock, AlertTriangle, Bookmark, Link2, Plus, Pencil, Printer, ScanLine, Sparkles, RotateCcw, Undo2, Camera, BarChart3, Settings } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { cn } from "@/lib/utils";
import { ox, useOx, useAct, OxHeader, HBtn, KpiStrip, OxTabs, OxTable, FormModal, FieldSpec, Pill, Card, Btn, Loading, Failed, Dialog, PersonPicker, Person, Sel, inp, inr, dmy, usePreview, ToastHost, PreviewHost, Bars, todayISO } from "./ops-ui";
import { buildDoc } from "./ops-docs";

const BOOK_FIELDS: FieldSpec[] = [
  { k: "accession", label: "Accession / barcode", section: "Book" }, { k: "title", label: "Title", required: true, span: 2 }, { k: "author", label: "Author" }, { k: "isbn", label: "ISBN" }, { k: "publisher", label: "Publisher" },
  { k: "category", label: "Category", type: "select", options: ["fiction", "non-fiction", "textbook", "reference", "magazine", "digital"] }, { k: "subject", label: "Subject" }, { k: "copies", label: "Copies", type: "number" },
  { k: "shelf", label: "Shelf location" }, { k: "cost", label: `Cost (${CUR()})`, type: "number", section: "Acquisition" }, { k: "purchase_date", label: "Purchase date", type: "date" },
  { k: "vendor", label: "Vendor" }, { k: "invoice_ref", label: "Invoice ref" }, { k: "acquisition", label: "Acquired by", type: "select", options: ["Purchase", "Donation", "Gift", "Exchange"] },
  { k: "url", label: "Digital resource URL", span: 2 }, { k: "tags", label: "Tags" }, { k: "description", label: "Description", type: "textarea" },
];

export function LibraryView() { return <ToastHost><PreviewHost><Library /></PreviewHost></ToastHost>; }

function Library() {
  const { data, loading, error, reload } = useOx<any>("/library");
  const [tab, setTab] = React.useState("overview");
  const [form, setForm] = React.useState<any | null>(null);
  const [issue, setIssue] = React.useState<{ scan?: boolean } | null>(null);
  const [hold, setHold] = React.useState(false);
  const [scan, setScan] = React.useState(false);
  const [rules, setRules] = React.useState(false);
  const { act } = useAct(reload);
  const preview = usePreview();
  if (loading && !data) return <Loading rows={8} />;
  if (error && !data) return <Failed message={error} onRetry={reload} />;
  const k = data.kpis, r = data.rules;
  const loanCols = [
    { key: "member", label: "Borrower", render: (x: any) => <div><div className="font-semibold">{x.member}</div><div className="text-[11.5px] text-[#5B677E]">{x.member_code} · {x.member_type}</div></div> },
    { key: "title", label: "Book", render: (x: any) => <div><div className="font-medium">{x.title}</div><div className="text-[11.5px] text-[#5B677E]">{x.accession}</div></div> },
    { key: "issued_at", label: "Issued", render: (x: any) => dmy(x.issued_at) }, { key: "due_at", label: "Due", render: (x: any) => <span className={cn(x.state === "overdue" && "font-semibold text-red-600")}>{dmy(x.due_at)}</span> },
    { key: "renewals", label: "Renewals", render: (x: any) => `${x.renewals}/${r.max_renewals}` }, { key: "fine", label: "Fine", render: (x: any) => x.fine ? <b className="text-red-600">{inr(x.fine)}</b> : "—" },
    { key: "state", label: "Status", render: (x: any) => <Pill s={x.state === "overdue" ? `Overdue ${x.late_days}d` : x.state} tone={x.state === "overdue" ? "red" : undefined} /> },
    { key: "a", label: "", render: (x: any) => <div className="flex gap-1">{!x.returned_at && <><Btn size="sm" kind="soft" icon={RotateCcw} onClick={() => act("rn", () => ox(`/library/loans/${x.id}/renew`, {}), (o: any) => `Renewed till ${dmy(o.due)}`)}>Renew</Btn>
      <Btn size="sm" kind="success" icon={Undo2} onClick={() => act("rt", () => ox(`/library/loans/${x.id}/return`, {}), (o: any) => o.fine ? `Returned · fine ${inr(o.fine)}` : o.hold_for ? `Returned · keep it for ${o.hold_for} (on hold)` : "Book returned")}>Return</Btn></>}
      <Btn size="sm" kind="ghost" icon={Printer} onClick={() => preview({ title: `Issue slip — ${x.title}`, load: () => buildDoc("loan", x.id) })} /></div> },
  ];
  return (
    <div className="space-y-4">
      <OxHeader title="Library Management" subtitle="Catalogue, scan-to-issue, renewals, holds and fines for students and staff" icon={LibIcon}
        actions={<><HBtn icon={Sparkles} onClick={() => setScan(true)}>AI desk scan</HBtn><HBtn icon={ScanLine} onClick={() => setIssue({ scan: true })}>Scan & issue</HBtn><HBtn icon={Plus} onClick={() => setForm({ copies: 1, category: "fiction", acquisition: "Purchase" })}>Add book</HBtn><HBtn icon={BookOpen} solid onClick={() => setIssue({})}>Issue book</HBtn></>} />
      <KpiStrip items={[
        { label: "Titles", value: k.titles, hint: `${k.copies} copies available`, icon: BookCopy }, { label: "Issued", value: k.issued, hint: `${k.student_loans} students · ${k.staff_loans} staff`, icon: BookOpen, tone: "blue" },
        { label: "Overdue", value: k.overdue, hint: `${k.due_tomorrow} due tomorrow`, icon: Clock, tone: k.overdue ? "red" : "slate" }, { label: "Unpaid fines", value: inr(k.fines), hint: `${data.fines.length} borrowers`, icon: IndianRupee, tone: "amber" },
        { label: "Active holds", value: k.holds, icon: Bookmark, tone: "violet" }, { label: "Digital resources", value: k.digital, icon: Link2, tone: "green" },
      ]} />
      <OxTabs value={tab} onChange={setTab} tabs={[
        { key: "overview", label: "Overview", icon: BarChart3 }, { key: "catalog", label: "Catalogue", icon: BookCopy, count: k.titles }, { key: "circ", label: "Circulation", icon: BookOpen, count: k.issued },
        { key: "holds", label: "Holds", icon: Bookmark, count: k.holds }, { key: "fines", label: "Fines", icon: IndianRupee, count: data.fines.length }, { key: "reports", label: "Reports", icon: BarChart3 },
      ]} />
      {tab === "overview" && (
        <div className="grid gap-4 xl:grid-cols-3">
          <Card title="Circulation rules" sub="Applied on every issue, renewal and return" actions={<Btn size="sm" kind="outline" icon={Settings} onClick={() => setRules(true)}>Edit rules</Btn>}>
            <div className="grid grid-cols-2 gap-2 text-[12.5px]">
              {[["Loan period", `${r.loan_days} days`], ["Renewal", `${r.renew_days} days · max ${r.max_renewals}`], ["Late fine", `${inr(r.fine_per_day)} / day`], ["Hold expiry", `${r.hold_days} days`], ["Student limit", `${r.max_books_student} books`], ["Staff limit", `${r.max_books_staff} books`]].map(([a, b]) => (
                <div key={a} className="rounded-xl border border-[#E6EAF2] bg-[#FAFBFE] px-3 py-2"><div className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-[#5B677E]">{a}</div><div className="font-semibold">{b}</div></div>))}
            </div>
          </Card>
          <Card title="Stock by category" className="xl:col-span-2"><Bars data={data.categories.map((c: any) => ({ label: `${c.category} · ${c.titles} titles`, value: c.available, tone: "bg-[#263FA8]" }))} unit=" available" /></Card>
          <Card title="Due back soon" className="xl:col-span-3"><OxTable rows={data.loans.filter((l: any) => !l.returned_at).slice(0, 8)} cols={loanCols} pageSize={8} /></Card>
        </div>
      )}
      {tab === "catalog" && <Catalogue books={data.books} onEdit={setForm} onIssue={(b: any) => setIssue({ book: b } as any)} />}
      {tab === "circ" && <Circulation loans={data.loans} cols={loanCols} />}
      {tab === "holds" && (
        <Card title="Holds & reservations" sub={`A returned book is kept for ${r.hold_days} days for the next person`} actions={<Btn size="sm" icon={Plus} onClick={() => setHold(true)}>Place hold</Btn>}>
          <OxTable rows={data.holds} search={(x: any) => `${x.member} ${x.title}`} cols={[
            { key: "member", label: "Member", render: x => <b>{x.member}</b> }, { key: "title", label: "Book", render: x => <div>{x.title}<div className="text-[11.5px] text-[#5B677E]">{x.accession}</div></div> },
            { key: "reserved_at", label: "Reserved", render: x => dmy(x.reserved_at) }, { key: "expires_at", label: "Expires", render: x => dmy(x.expires_at) }, { key: "status", label: "Status", render: x => <Pill s={x.status} /> },
            { key: "a", label: "", render: x => x.status === "pending" ? <Btn size="sm" kind="danger" onClick={() => act("hc", () => ox(`/library/holds/${x.id}/cancel`, {}), "Hold cancelled")}>Cancel</Btn> : null },
          ]} />
        </Card>
      )}
      {tab === "fines" && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card title="Unpaid fines" sub={`${inr(k.fines)} outstanding`}>
            <OxTable rows={data.fines} search={(x: any) => `${x.member} ${x.title}`} empty="No unpaid fines." cols={[
              { key: "member", label: "Borrower", render: x => <div><b>{x.member}</b><div className="text-[11.5px] text-[#5B677E]">{x.member_code}</div></div> }, { key: "title", label: "Book" },
              { key: "late_days", label: "Late", render: x => x.late_days ? `${x.late_days} days` : "Returned late" }, { key: "fine", label: "Fine", render: x => <b className="text-red-600">{inr(x.fine)}</b> },
              { key: "a", label: "", render: x => <Btn size="sm" kind="success" onClick={() => act("col", () => ox(`/library/loans/${x.id}/collect`, {}), (o: any) => `Collected ${inr(o.fine)} · receipt ${o.receipt_no}`).then(o => o && preview({ title: `Fine receipt ${o.receipt_no}`, load: () => buildDoc("fine", x.id) }))}>Collect</Btn> },
            ]} />
          </Card>
          <Card title="Collected fines" sub="Receipts issued">
            <OxTable rows={data.paid} empty="No fines collected yet." cols={[
              { key: "receipt_no", label: "Receipt", render: x => <b>{x.receipt_no}</b> }, { key: "member", label: "Borrower" }, { key: "fine", label: "Amount", render: x => inr(x.fine) },
              { key: "a", label: "", render: x => <Btn size="sm" kind="ghost" icon={Printer} onClick={() => preview({ title: `Fine receipt ${x.receipt_no}`, load: () => buildDoc("fine", x.id) })}>Receipt</Btn> },
            ]} />
          </Card>
        </div>
      )}
      {tab === "reports" && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card title="Most issued — last 30 days"><Bars data={data.most.map((m: any) => ({ label: m.title, value: m.issues }))} unit=" issues" /></Card>
          <Card title="Stock by category"><OxTable rows={data.categories} pageSize={20} cols={[{ key: "category", label: "Category", render: x => <b className="capitalize">{x.category}</b> }, { key: "titles", label: "Titles" }, { key: "copies", label: "Copies" }, { key: "available", label: "Available" }, { key: "lost", label: "Lost" }, { key: "damaged", label: "Damaged" }]} /></Card>
          <Card title="Overdue with projected fine" className="xl:col-span-2"><OxTable rows={data.loans.filter((l: any) => l.state === "overdue")} cols={loanCols} empty="Nothing overdue." /></Card>
        </div>
      )}
      <FormModal open={!!form} onClose={() => setForm(null)} eyebrow="Library" title={form?.id ? "Edit book" : "Add book"} fields={BOOK_FIELDS} initial={form} size="xl"
        onSubmit={async v => { await (form?.id ? ox(`/rec/books/${form.id}`, v, "PUT") : ox("/rec/books", v)); reload(); }} />
      <IssueModal open={!!issue} ctx={issue} books={data.books} rules={r} onClose={() => setIssue(null)} onDone={reload} />
      <FormModal open={hold} onClose={() => setHold(false)} eyebrow="Library" title="Place hold" size="md" fields={[
        { k: "book_id", label: "Book", type: "select", required: true, span: 3, options: data.books.map((b: any) => ({ value: b.id, label: `${b.title} (${b.available} available)` })) },
        { k: "member_id", label: "Student", type: "student", required: true, span: 3 }, { k: "notes", label: "Notes", span: 3 },
      ]} initial={{ member_type: "student" }} onSubmit={async v => { await ox("/library/holds", v); reload(); }} />
      <FormModal open={rules} onClose={() => setRules(false)} eyebrow="Library" title="Circulation rules" size="md" initial={r} fields={[
        { k: "loan_days", label: "Loan days", type: "number" }, { k: "renew_days", label: "Renewal days", type: "number" }, { k: "max_renewals", label: "Max renewals", type: "number" },
        { k: "fine_per_day", label: `Fine / day (${CUR()})`, type: "number" }, { k: "hold_days", label: "Hold expiry (days)", type: "number" }, { k: "max_books_student", label: "Books per student", type: "number" }, { k: "max_books_staff", label: "Books per staff", type: "number" },
      ]} onSubmit={async v => { const n = Object.fromEntries(Object.entries(v).map(([a, b]) => [a, Number(b)])); await ox("/settings/library", n, "PUT"); reload(); }} />
      <DeskScan open={scan} onClose={() => setScan(false)} data={data} />
    </div>
  );
}

function Catalogue({ books, onEdit, onIssue }: any) {
  const [cat, setCat] = React.useState("");
  return (
    <Card title="Catalogue" sub="Every title with copies, shelf and acquisition details">
      <OxTable rows={books.filter((b: any) => !cat || b.category === cat)} search={(b: any) => `${b.title} ${b.author} ${b.isbn} ${b.accession} ${b.subject} ${b.tags}`}
        toolbar={<Sel value={cat} onChange={setCat} placeholder="All categories" options={[...new Set(books.map((b: any) => b.category))].map((c: any) => ({ value: c, label: c }))} className="w-48" />} cols={[
        { key: "title", label: "Title", render: b => <div className="max-w-[280px]"><div className="font-semibold">{b.title} {b.url && <a href={b.url} target="_blank" rel="noreferrer" className="ml-1 text-[#263FA8]" title="Open digital copy"><Link2 className="inline h-3 w-3" /></a>}</div><div className="text-[11.5px] text-[#5B677E]">{b.author}</div></div> },
        { key: "accession", label: "Accession", render: b => <div>{b.accession}<div className="text-[11px] text-[#5B677E]">{b.isbn}</div></div> }, { key: "category", label: "Category", render: b => <span className="capitalize">{b.category}</span> }, { key: "subject", label: "Subject" },
        { key: "shelf", label: "Shelf" }, { key: "avail", label: "Available", render: b => <span className={cn("font-semibold", !b.available && "text-red-600")}>{b.available}/{b.copies}</span> },
        { key: "a", label: "", render: b => <div className="flex gap-1"><Btn size="sm" kind="soft" disabled={!b.available} onClick={() => onIssue(b)}>Issue</Btn><Btn size="sm" kind="ghost" icon={Pencil} onClick={() => onEdit(b)} /></div> },
      ]} />
    </Card>
  );
}

function Circulation({ loans, cols }: any) {
  const [f, setF] = React.useState("active"); const [m, setM] = React.useState("");
  const rows = loans.filter((l: any) => (f === "active" ? !l.returned_at : f === "overdue" ? l.state === "overdue" : !!l.returned_at) && (!m || l.member_type === m));
  return (
    <Card title="Circulation" sub="Issued books, renewals and returns">
      <OxTable rows={rows} search={(l: any) => `${l.member} ${l.title} ${l.accession} ${l.member_code}`} cols={cols}
        toolbar={<><Sel value={f} onChange={setF} options={[{ value: "active", label: "On loan" }, { value: "overdue", label: "Overdue" }, { value: "history", label: "Returned (history)" }]} className="w-44" /><Sel value={m} onChange={setM} placeholder="All members" options={[{ value: "student", label: "Students" }, { value: "staff", label: "Staff" }]} className="w-40" /></>} />
    </Card>
  );
}

function IssueModal({ open, ctx, books, rules, onClose, onDone }: any) {
  const [code, setCode] = React.useState(""); const [book, setBook] = React.useState(""); const [type, setType] = React.useState<"student" | "staff">("student"); const [m, setM] = React.useState<Person | null>(null);
  const [due, setDue] = React.useState(""); const [notes, setNotes] = React.useState(""); const [cam, setCam] = React.useState(false); const [camErr, setCamErr] = React.useState<string | null>(null);
  const video = React.useRef<HTMLVideoElement>(null);
  const preview = usePreview();
  const { act, busy } = useAct(() => { onDone(); onClose(); });
  React.useEffect(() => { if (!open) return; setCode(""); setBook(ctx?.book ? String(ctx.book.id) : ""); setM(null); setNotes(""); const d = new Date(); d.setDate(d.getDate() + (rules.loan_days || 14)); setDue(d.toISOString().slice(0, 10)); setCam(!!ctx?.scan); }, [open, ctx, rules]);
  React.useEffect(() => {
    if (!open || !cam) return; let stream: MediaStream | null = null; let stop = false; setCamErr(null);
    const BD = (window as any).BarcodeDetector;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (video.current) { video.current.srcObject = stream; await video.current.play(); }
        if (!BD) { setCamErr("This browser can't read barcodes from the camera — type or scan with a USB scanner below."); return; }
        const det = new BD({ formats: ["ean_13", "code_128", "code_39", "qr_code", "upc_a"] });
        const tick = async () => { if (stop || !video.current) return; try { const r = await det.detect(video.current); if (r[0]?.rawValue) { setCode(r[0].rawValue); setCam(false); return; } } catch { /* frame not ready */ } setTimeout(tick, 350); };
        tick();
      } catch { setCamErr("Camera not available — type the accession number or use a USB barcode scanner."); }
    })();
    return () => { stop = true; stream?.getTracks().forEach(t => t.stop()); };
  }, [open, cam]);
  const matched = code ? books.find((b: any) => b.accession?.toLowerCase() === code.trim().toLowerCase() || b.isbn === code.trim()) : books.find((b: any) => String(b.id) === book);
  const submit = () => act("is", () => ox("/library/issue", { code: code || undefined, book_id: book ? Number(book) : undefined, member_type: type, member_id: m?.id, due_at: due, notes }), (r: any) => `“${r.title}” issued to ${r.member} till ${dmy(r.due)}`)
    .then((r: any) => r && preview({ title: `Issue slip — ${r.title}`, load: () => buildDoc("loan", r.id) }));
  return (
    <Dialog open={open} onClose={onClose} title="Issue book" eyebrow="Library" size="lg" footer={<><Btn kind="outline" onClick={onClose}>Cancel</Btn><Btn busy={!!busy} disabled={!m || (!code && !book)} onClick={submit}>Issue & print slip</Btn></>}>
      <div className="space-y-3">
        <div className="rounded-xl border border-[#DDE4FB] bg-[#F5F7FF] p-3">
          <div className="mb-1.5 flex items-center justify-between"><span className="text-[12px] font-bold text-[#1B2B6E]">Scan barcode</span><Btn size="sm" kind={cam ? "primary" : "outline"} icon={Camera} onClick={() => setCam(!cam)}>{cam ? "Stop camera" : "Use camera"}</Btn></div>
          {cam && <video ref={video} muted playsInline className="mb-2 h-44 w-full rounded-lg bg-black object-cover" />}
          {camErr && <div className="mb-2 text-[11.5px] text-amber-700">{camErr}</div>}
          <div className="relative"><ScanLine className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#263FA8]" /><input value={code} onChange={e => { setCode(e.target.value); setBook(""); }} placeholder="Accession no or ISBN (e.g. LIB-003)" className={cn(inp, "pl-9")} aria-label="Barcode" /></div>
        </div>
        <Sel label="…or pick from the catalogue" value={book} onChange={v => { setBook(v); setCode(""); }} placeholder="Choose a book" options={books.filter((b: any) => b.available > 0).map((b: any) => ({ value: b.id, label: `${b.title} — ${b.accession} (${b.available} left)` }))} />
        {matched && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-900"><b>{matched.title}</b> · {matched.author} · {matched.available} of {matched.copies} available · {matched.shelf}</div>}
        {code && !matched && <div className="text-[12px] text-amber-700">No book with that code in the catalogue yet.</div>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Sel label="Member type" value={type} onChange={v => { setType(v as any); setM(null); }} options={[{ value: "student", label: "Student" }, { value: "staff", label: "Staff" }]} />
          <div className="sm:col-span-2"><div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Member</div><PersonPicker type={type} value={m} onChange={setM} /></div>
          <label className="block"><span className="mb-1 block text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Due date</span><input type="date" value={due} min={todayISO()} onChange={e => setDue(e.target.value)} className={inp} /></label>
          <label className="block sm:col-span-2"><span className="mb-1 block text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#5B677E]">Notes</span><input value={notes} onChange={e => setNotes(e.target.value)} className={inp} /></label>
        </div>
      </div>
    </Dialog>
  );
}

function DeskScan({ open, onClose, data }: any) {
  const [f, setF] = React.useState("overdue");
  const T = todayISO(); const tm = new Date(Date.now() + 864e5).toISOString().slice(0, 10); const wk = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const open_ = data.loans.filter((l: any) => !l.returned_at);
  const sets: Record<string, any[]> = { issued: open_, overdue: open_.filter((l: any) => l.state === "overdue"), tomorrow: open_.filter((l: any) => l.due_at === tm), week: open_.filter((l: any) => l.due_at > T && l.due_at <= wk), fines: data.fines, student: open_.filter((l: any) => l.member_type === "student"), staff: open_.filter((l: any) => l.member_type === "staff") };
  const worst = [...sets.overdue].sort((a, b) => b.late_days - a.late_days)[0];
  const repeat = Object.entries(sets.overdue.reduce((m: any, l: any) => (m[l.member] = (m[l.member] || 0) + 1, m), {})).filter(([, n]: any) => n > 1);
  const insights = [
    sets.overdue.length ? `${sets.overdue.length} books are overdue; projected fines ${inr(sets.overdue.reduce((a: number, l: any) => a + l.fine, 0))}.` : "Nothing is overdue — good day at the desk.",
    worst ? `Longest overdue: “${worst.title}” with ${worst.member}, ${worst.late_days} days late.` : null,
    sets.tomorrow.length ? `${sets.tomorrow.length} books fall due tomorrow — send a reminder today.` : null,
    repeat.length ? `${repeat.length} borrower(s) hold more than one overdue book: ${repeat.map(([n]) => n).slice(0, 3).join(", ")}.` : null,
    data.kpis.holds ? `${data.kpis.holds} hold(s) are waiting; keep returned copies at the desk.` : null,
    data.most[0] ? `Most wanted this month: “${data.most[0].title}” (${data.most[0].issues} issues) — consider another copy.` : null,
  ].filter(Boolean);
  const chips: [string, string][] = [["issued", "Issued"], ["overdue", "Overdue"], ["tomorrow", "Due tomorrow"], ["week", "Due in 7 days"], ["fines", "Unpaid fines"], ["student", "Students"], ["staff", "Staff"]];
  return (
    <Dialog open={open} onClose={onClose} title="AI library desk scan" eyebrow="Library insights" size="xl">
      <div className="flex flex-wrap gap-1.5">{chips.map(([k, l]) => <button key={k} onClick={() => setF(k)} className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", f === k ? "border-[#1B2B6E] bg-[#1B2B6E] text-white" : "border-[#D7DFED] bg-white text-[#334155]")}>{l} <span className="opacity-70">{sets[k].length}</span></button>)}</div>
      <div className="mt-3 rounded-xl border border-[#DDE4FB] bg-[#F5F7FF] p-3">
        <div className="mb-1 flex items-center gap-1.5 text-[12px] font-bold text-[#1B2B6E]"><Sparkles className="h-3.5 w-3.5" />Desk insights</div>
        <ul className="list-disc space-y-0.5 pl-5 text-[12.5px] text-[#172B55]">{insights.map((i, n) => <li key={n}>{i}</li>)}</ul>
      </div>
      <div className="mt-3"><OxTable rows={sets[f]} pageSize={8} cols={[
        { key: "member", label: "Borrower", render: x => <div><b>{x.member}</b><div className="text-[11.5px] text-[#5B677E]">{x.member_class}</div></div> }, { key: "title", label: "Book" },
        { key: "due_at", label: "Due", render: x => dmy(x.due_at) }, { key: "fine", label: "Fine", render: x => x.fine ? inr(x.fine) : "—" }, { key: "state", label: "Status", render: x => <Pill s={x.state} /> },
      ]} /></div>
    </Dialog>
  );
}
