// Edition 10 adapters: the report catalogue, fee collection with a real receipt, and document search.
// Same contract as every adapter: READ → read(); writes → resolve() → preview() (validate-only) → execute() → verify() → undo().
import { CCError } from './core.js';
import { CAMPUSES } from './fixtures.js';
import { REPORTS, runReport, displayRows } from './reports.js';
import { money } from './docs/format.js';

const campusName = id => CAMPUSES.find(c => c.id === id)?.name ?? id;
const sectionLabel = s => `${s.grade}-${s.section}`;

export function ed10Adapters(m) {
  const D = m.ops.D; const O = m.ops;
  const write = () => { if (m.db.failNextWrite) { m.db.failNextWrite = false; throw new CCError('CC-MODULE-ERROR', "Fee Collection didn't respond. Nothing was saved."); } m.db.writes++; };
  const nextReceiptNo = () => `RCP/2026-27/${String(Math.max(...D.receipts.map(r => Number(r.no.slice(-6)))) + 1).padStart(6, '0')}`;

  return {
    run_report: { connector: 'reports.catalogue',
      read(a, ctx) {
        if (a.report === 'catalogue' || !a.report) {
          const rows = REPORTS.map(r => ({ report: r.title, group: r.group, what: r.desc, ask: `Run the ${r.title.toLowerCase()} report` }));
          return { kind: 'CATALOGUE', headline: { label: 'Reports you can run', display: `${REPORTS.length} reports` }, columns: ['group', 'report', 'what'], table: rows, reports: REPORTS.map(r => ({ id: r.id, title: r.title, group: r.group, desc: r.desc, period: r.period })), lineage: { source: 'Report catalogue', filters: {}, as_of: ctx.clock.iso() } };
        }
        const r = runReport(m, a, ctx); const t = r.spec.sections[0];
        return { kind: 'REPORT', report: r.def.id, headline: { label: `${r.def.title}${r.from ? ' · ' + r.spec.meta[0][1] : ''}`, display: r.spec.kpis[0] ? (/^\d[\d,]*$/.test(r.spec.kpis[0].value) ? `${r.spec.kpis[0].value} ${r.spec.kpis[0].label.toLowerCase()}` : r.spec.kpis[0].value) : `${r.rows.length} rows` },
          columns: r.columns.map(c => c.key), table: displayRows(r.columns, r.rows), totals: r.totals ? { amount: r.totals.amount != null ? money(r.totals.amount) : undefined } : null,
          spec: r.spec, lineage: { source: r.spec.provenance.source, filters: { from: r.from, to: r.to, campuses: ctx.scope.campusIds.map(campusName) }, as_of: ctx.clock.iso() },
          exports: ['pdf', 'xlsx', 'csv'], follow_ups: ['Download as Excel', 'Download as PDF', 'Print this'] };
      } },

    record_fee_payment: { connector: 'ops.fees',
      resolve(a, ctx) {
        const st = O.student(a.student_ref, ctx.scope.campusIds);
        const amt = a.amount_paise ?? st.fee_due_paise;
        if (!amt) throw new CCError('CC-VALIDATION', `${st.name} has no fees due. Give the amount if this is an advance payment.`, { field: 'amount_paise' });
        return { ...a, student_id: st.id, amount_paise: amt, head: a.head ?? 'Term 2 tuition', date: a.date ?? O.today, campus_id: st.campus, label: `Fee receipt · ${st.name}` };
      },
      applyEdits(a, e) { return { ...a, ...e }; },
      preview(a, ctx) {
        const st = D.register.find(s => s.id === a.student_id); const after = st.fee_due_paise - a.amount_paise;
        const receipt = { no: `${nextReceiptNo()} (on save)`, date: a.date, student: st.id, student_name: st.name, adm_no: st.adm_no, class: sectionLabel(st), guardian: st.guardian.name, mode: a.mode, reference: a.reference_no ?? null,
          by: ctx.user.name, campus: st.campus, campus_name: campusName(st.campus), head: a.head, amount_paise: a.amount_paise, lines: [{ head: a.head, period: 'Oct 2026 – Mar 2027', amount: a.amount_paise }], due_before_paise: st.fee_due_paise, balance_after_paise: Math.max(0, after) };
        const errors = [], warnings = [];
        if (a.amount_paise <= 0) errors.push('Amount must be more than zero');
        if (a.date > O.today) errors.push('A receipt cannot be dated in the future');
        if (after < 0) warnings.push(`This is ${money(-after)} more than the amount due: the extra is kept as an advance.`);
        if (a.mode === 'CHEQUE' && !a.reference_no) warnings.push('Add the cheque number (reference) so the bank deposit can be matched.');
        if (['UPI', 'ONLINE'].includes(a.mode) && !a.reference_no) warnings.push('Add the UPI / transaction reference if you have it.');
        return { model: { type: 'receipt', title: `Fee receipt · ${st.name}`, sub: `${sectionLabel(st)} · ${st.adm_no} · due now ${money(st.fee_due_paise)}`, fields: ['amount_paise', 'mode', 'reference_no', 'head'], labels: { amount_paise: 'Amount', mode: 'Mode', reference_no: 'Reference / cheque no.', head: 'Fee head' },
            amount_paise: a.amount_paise, mode: a.mode, reference_no: a.reference_no ?? '', head: a.head, campus_id: st.campus, receipt },
          checks: { valid: !errors.length, errors, warnings, effects: [`Receipt for ${money(a.amount_paise)} (${a.mode})`, `${st.name}: due ${money(st.fee_due_paise)} → ${money(Math.max(0, after))}`, 'Parent gets the receipt on WhatsApp / SMS'] } };
      },
      execute(a, ctx) {
        write(); const st = D.register.find(s => s.id === a.student_id); const no = nextReceiptNo();
        const rec = { no, student: st.id, amount_paise: a.amount_paise, mode: a.mode, date: a.date, head: a.head, campus: st.campus, by: ctx.user.name, reference: a.reference_no ?? null, due_before_paise: st.fee_due_paise };
        D.receipts.push(rec); st.fee_due_paise = Math.max(0, st.fee_due_paise - a.amount_paise); rec.balance_after_paise = st.fee_due_paise;
        m.db.receipts.push({ campus: st.campus, mode: a.mode, amount_paise: a.amount_paise, date: a.date, count: 1, receipt: no });
        return { records: [{ entity: 'receipt', id: no, label: no }], effects: [`${no} · ${money(a.amount_paise)} received from ${st.guardian.name}`, `${st.name}: balance ${money(st.fee_due_paise)}`, 'Receipt sent to the parent'] };
      },
      verify(res, _ctx, a) { const r = D.receipts.find(x => x.no === res.records[0].id); return !!r && r.amount_paise === a.amount_paise && m.db.receipts.some(x => x.receipt === r.no); },
      undo(res, a) {
        const r = D.receipts.find(x => x.no === res.records[0].id); if (!r || r.cancelled) throw new CCError('CC-BAD-STATE', 'Receipt already cancelled.');
        r.cancelled = true; const st = D.register.find(s => s.id === r.student); st.fee_due_paise += r.amount_paise; const i = m.db.receipts.findIndex(x => x.receipt === r.no); if (i >= 0) m.db.receipts.splice(i, 1); m.db.writes++;
        return { effects: [`${r.no} cancelled`, `${st.name}: balance back to ${money(st.fee_due_paise)}`] };
      } },

    find_documents: { connector: 'docs.vault',
      read(a, ctx) {
        const list = m.vault ? m.vault.list(ctx.user, { q: a.query ?? '', kind: a.kind ?? null, limit: 30, all: ctx.user.roles.includes('SUPER_ADMIN') }) : [];
        return { kind: 'DOCUMENTS', headline: { label: a.query ? `Documents matching “${a.query}”` : 'Your recent documents', display: `${list.length} document${list.length === 1 ? '' : 's'}` },
          columns: ['doc_no', 'kind', 'title', 'number', 'status', 'created_at'], table: list.map(d => ({ id: d.id, doc_no: d.doc_no, kind: d.kind, title: d.title, number: d.number ?? '—', status: d.status, created_at: d.created_at.slice(0, 16).replace('T', ' ') })),
          documents: list, lineage: { source: 'Document Vault', filters: { query: a.query ?? '' }, as_of: ctx.clock.iso() } };
      } },
  };
}
