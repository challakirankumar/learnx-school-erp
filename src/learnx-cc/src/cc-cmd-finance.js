// LearnX AI Command Centre · finance commands. Shape of a command: see cc-commands.js.
/* eslint-disable no-unused-vars */
import { TN, ALL, STAFF, FIN, ACAD, ADM, SRC, sum, pct, addDays, titleCase, weekdays, askClass, askStudent, askTerm, rcCtx, latestTerm, modeFor, missingList,
  computeTerm, rcChecks, renderCards, renderBroadsheet, cardCodes, PRESETS, SCALES, TERM_MODES, scaleOf, NG_LEVELS, NEXT_CLASS, FORMATS, LEVEL_SUBJECTS, LEVEL_PRESET, subjectIds, docShell, docTable, esc, fmtDate, inWords, currencyWord } from './cc-cmd-shared.js';

export const FINANCE = [
  // ════════════ FINANCE ════════════
  { name: 'fees_collected', title: 'Fees collected', area: 'Finance', kind: 'READ', roles: FIN, words: ['collection', 'collected', 'income', 'fees', 'takings', 'receipts'],
    example: 'how much did we collect this week', match: [[/\b(collect(ed|ion)|received|income|takings)\b/, 5], [/how much .*(fee|collect|receiv)/, 6]], not: /\bfrom [a-z]+|\bcollect \d|collect (₦|n|rs)?\d/,
    args: e => ({ period: e.period, classId: e.classId }),
    async run(a, X) {
      const p = a.period ?? { from: X.today, to: X.today, label: 'today' };
      const stu = new Map((await X.store.list('students')).map(s => [s.id, s]));
      let pays = (await X.store.list('payments')).filter(x => x.date >= p.from && x.date <= p.to);
      if (a.classId) pays = pays.filter(x => stu.get(x.studentId)?.classId === a.classId);
      const total = sum(pays, x => x.amount); const modes = {}; for (const x of pays) modes[x.mode] = (modes[x.mode] ?? 0) + x.amount;
      const days = {}; for (const x of pays) days[x.date] = (days[x.date] ?? 0) + x.amount;
      const top = Object.entries(modes).sort((x, y) => y[1] - x[1])[0];
      return { title: `Fees collected · ${p.label}`, headline: X.money(total), summary: `${X.money(total)} collected ${p.label} from ${pays.length} payment${pays.length === 1 ? '' : 's'}${top ? `; most by ${top[0]} (${pct(top[1], total)}%)` : ''}.`,
        tiles: [{ label: 'Total', value: X.money(total) }, { label: 'Receipts', value: String(pays.length) }, ...Object.entries(modes).map(([k, v]) => ({ label: k, value: X.money(v) }))],
        chart: Object.keys(days).length > 1 ? { labels: Object.keys(days).sort().map(fmtDate), values: Object.keys(days).sort().map(d => days[d]), unit: X.cur } : null,
        table: { columns: ['receipt', 'pupil', 'class', 'amount', 'mode', 'date'], rows: pays.sort((x, y) => y.date.localeCompare(x.date)).map(x => ({ receipt: x.receipt_no, pupil: stu.get(x.studentId)?.name, class: stu.get(x.studentId)?.arm, amount: X.money(x.amount), mode: x.mode, date: fmtDate(x.date) })) },
        next: ['collection this week', 'defaulters', 'close the day'] };
    } },

  { name: 'fee_defaulters', title: 'Who owes fees', area: 'Finance', kind: 'READ', roles: FIN, words: ['defaulters', 'debtors', 'dues', 'owing', 'outstanding', 'balances', 'arrears'],
    example: 'pending fees JSS 1-A', match: [[/\b(defaulters?|debtors?|owing|outstanding|arrears|unpaid|not paid|pending fees?|fees? (pending|due|balance))\b/, 7], [/\bwho (owes?|has not paid|hasn'?t paid)\b/, 9]], not: /remind|message|sms|notify/,
    args: e => ({ classId: e.classId }),
    async run(a, X) {
      const rows = []; let billed = 0;
      for (const s of await X.students(a.classId ? { classId: a.classId } : undefined)) { const inv = sum(await X.store.list('fee_invoices', { studentId: s.id }), i => i.amount); billed += inv; const b = await X.balanceOf(s.id); if (b > 0) rows.push({ pupil: s.name, class: s.arm, balance: b, parent: s.parent_name, phone: s.parent_phone }); }
      rows.sort((x, y) => y.balance - x.balance); const total = sum(rows, r => r.balance);
      return { title: `Outstanding fees${a.classId ? ' · ' + (await X.cls(a.classId)).arm : ''}`, headline: X.money(total), summary: `${rows.length} pupils owe ${X.money(total)} — ${pct(billed - total, billed)}% of this term's fees are paid.`,
        tiles: [{ label: 'Outstanding', value: X.money(total), tone: 'warn' }, { label: 'Pupils owing', value: String(rows.length) }, { label: 'Paid so far', value: `${pct(billed - total, billed)}%` }],
        insights: rows.length ? [`Largest balance: ${rows[0].pupil} (${X.money(rows[0].balance)}).`, `Say “remind” to send every parent their exact balance by SMS — you will see each message before it goes.`] : [],
        table: { columns: ['pupil', 'class', 'balance', 'parent', 'phone'], rows: rows.map(r => ({ ...r, balance: X.money(r.balance) })) }, next: ['remind', 'collection this month'] };
    } },

  { name: 'fee_statement', title: 'Fee statement', area: 'Finance', kind: 'READ', roles: [...FIN, 'parent'], words: ['statement'], example: 'fee statement for Tobi Adeyemi',
    match: [[/\b(fee )?statement\b|how much (do i|does .*) owe|my (child'?s )?fees/, 8]], args: e => ({ studentId: e.studentId }), need: [askStudent],
    async run(a, X) {
      const s = await X.student(a.studentId); const inv = await X.store.list('fee_invoices', { studentId: s.id }); const pays = (await X.store.list('payments', { studentId: s.id })).sort((x, y) => x.date.localeCompare(y.date));
      const billed = sum(inv, i => i.amount), paid = sum(pays, p => p.amount), bal = billed - paid;
      const body = `<h3>Fees billed · First Term 2026/2027</h3>${docTable([['head', 'Item'], ['amt', 'Amount', 'n']], inv.map(i => ({ head: i.head, amt: X.money(i.amount) })), { head: 'Total billed', amt: X.money(billed) })}
        <h3>Payments received</h3>${docTable([['date', 'Date'], ['receipt', 'Receipt'], ['mode', 'Mode'], ['amt', 'Amount', 'n']], pays.map(p => ({ date: fmtDate(p.date), receipt: p.receipt_no, mode: p.mode, amt: X.money(p.amount) })), { date: 'Total paid', amt: X.money(paid) })}
        <div class="words"><b>Balance: ${esc(X.money(bal))}</b> — ${esc(inWords(bal))} ${esc(currencyWord(X.cur))} only.</div>`;
      return { title: `Fee statement · ${s.name}`, headline: bal > 0 ? `${X.money(bal)} due` : 'Fully paid', summary: `${s.name} (${s.arm}): billed ${X.money(billed)}, paid ${X.money(paid)}${bal > 0 ? `, ${X.money(bal)} still due` : ' — nothing due'}.`,
        tiles: [{ label: 'Billed', value: X.money(billed) }, { label: 'Paid', value: X.money(paid) }, { label: 'Balance', value: X.money(bal), tone: bal > 0 ? 'warn' : 'good' }],
        table: { columns: ['date', 'receipt', 'mode', 'amount'], rows: pays.map(p => ({ date: fmtDate(p.date), receipt: p.receipt_no, mode: p.mode, amount: X.money(p.amount) })) },
        docs: [{ title: 'Fee statement', html: docShell(X.school, { title: 'Fee Statement', subtitle: fmtDate(X.today), meta: [['Pupil', s.name], ['Class', s.arm], ['Admission no.', s.id], ['Parent', s.parent_name]], body }) }],
        next: bal > 0 && X.can('record_payment') ? [`collect ${bal} from ${s.name} by transfer`] : [] };
    } },

  { name: 'expenses_summary', title: 'Spending', area: 'Finance', kind: 'READ', roles: FIN, words: ['expenses', 'spending', 'spent', 'vouchers'], example: 'expenses this month',
    match: [[/\b(expenses|spending|spent|vouchers)\b/, 5]], not: /\b(add|record|paid|pay|new)\b.*\d|\d.*\b(for|on)\b/, args: e => ({ period: e.period }),
    async run(a, X) {
      const p = a.period ?? { from: X.today.slice(0, 7) + '-01', to: X.today, label: 'this month' };
      const ex = (await X.store.list('expenses')).filter(e => e.date >= p.from && e.date <= p.to).sort((x, y) => y.date.localeCompare(x.date));
      const heads = {}; for (const e of ex) heads[e.head] = (heads[e.head] ?? 0) + e.amount; const H = Object.entries(heads).sort((x, y) => y[1] - x[1]); const total = sum(ex, e => e.amount);
      return { title: `Spending · ${p.label}`, headline: X.money(total), summary: `${X.money(total)} spent ${p.label} on ${ex.length} vouchers${H[0] ? `; the biggest head is ${H[0][0]} (${pct(H[0][1], total)}%)` : ''}.`,
        tiles: H.slice(0, 4).map(([k, v]) => ({ label: k, value: X.money(v) })), chart: H.length ? { labels: H.map(h => h[0]), values: H.map(h => h[1]), unit: X.cur, kind: 'bar' } : null,
        table: { columns: ['voucher', 'head', 'vendor', 'amount', 'date'], rows: ex.map(e => ({ voucher: e.voucher_no, head: e.head, vendor: e.vendor, amount: X.money(e.amount), date: fmtDate(e.date) })) }, next: ['expense 5000 for stationery', 'close the day'] };
    } },

  { name: 'fee_schedule', title: 'School fees by class (for parents and visitors)', area: 'Finance', kind: 'READ', roles: ['visitor', 'parent'], words: ['fees', 'fee', 'tuition', 'charges', 'cost'],
    example: 'how much are the school fees', match: [[/\b(school fees|tuition|how much (is|are) (the )?(school )?fees?|fees? (for|per) term|cost)\b/, 7]],
    async run(a, X) {
      const inv = await X.store.list('fee_invoices'); const cls = await X.store.list('rc_classes'); const rows = [];
      for (const c of cls) { const one = inv.filter(i => i.classId === c.id); const firstStu = one[0]?.studentId; const items = one.filter(i => i.studentId === firstStu); if (items.length) rows.push({ class: c.arm, level: c.level, items: items.map(i => `${i.head} ${X.money(i.amount)}`).join(' · '), per_term: X.money(sum(items, i => i.amount)) }); }
      return { title: 'School fees per term', headline: `${rows.length} classes listed`, summary: 'Fees per term for the classes below. Other classes: ask the school office. To apply, say “admission for my child … in Primary 2”.', table: { columns: ['class', 'level', 'items', 'per_term'], rows }, next: ['admission', 'structure'] };
    } },

  { name: 'record_payment', title: 'Collect a fee payment and issue a receipt', area: 'Finance', kind: 'WRITE', roles: ['super_admin', 'accountant'], words: ['pay', 'payment', 'collect'],
    example: 'collect 25000 from Tobi Adeyemi by transfer', match: [[/\b(collect|received?|paid|pay(ment)?|deposit(ed)?)\b.*\d|\d.*\b(from|paid by)\b/, 9], [/\breceipt for\b/, 4]], not: /\b(expense|voucher|diesel|vendor|salary)\b/,
    args: e => ({ studentId: e.studentId, amount: e.amount, mode: e.mode }),
    need: [{ ...askStudent, ask: 'Which pupil is paying?', options: async (X, a, e) => { const o = []; if (e?.studentChoices?.length) { for (const c of e.studentChoices) { const b = await X.balanceOf(c.id); o.push({ label: `${c.name}${b > 0 ? ` (owes ${X.money(b)})` : ' (nothing owed)'}`, value: c.id, b }); } return o.sort((x, y) => y.b - x.b); } for (const s of await X.students()) { const b = await X.balanceOf(s.id); if (b > 0) o.push({ label: `${s.name} (owes ${X.money(b)})`, value: s.id, b }); } return o.sort((x, y) => y.b - x.b).slice(0, 8); } }, { key: 'amount', ask: 'How much was paid?', options: async (X, a) => a.studentId ? [{ label: `Full balance (${X.money(await X.balanceOf(a.studentId))})`, value: await X.balanceOf(a.studentId) }] : [] },
      { key: 'mode', ask: 'Paid how?', options: async () => ['Cash', 'Transfer', 'POS', 'Cheque'].map(m => ({ label: m, value: m })) }],
    async plan(a, X) {
      const s = await X.student(a.studentId); const bal = await X.balanceOf(s.id); const errors = []; const warnings = [];
      if (!(a.amount > 0)) errors.push('The amount must be more than zero.'); if (a.amount > bal) warnings.push(`This is ${X.money(a.amount - bal)} more than the balance (${X.money(bal)}); the extra will show as credit.`);
      const meta = [['Received from', `${s.parent_name} for ${s.name}`], ['Class', s.arm], ['Amount', X.money(a.amount)], ['Paid by', a.mode], ['Date', fmtDate(X.today)], ['Balance after', X.money(bal - a.amount)]];
      return { title: `Receipt · ${s.name}`, fields: meta, checks: { errors, warnings }, effects: [`Saves a payment of ${X.money(a.amount)} and a numbered receipt`, `${s.name}'s balance becomes ${X.money(bal - a.amount)}`],
        doc: docShell(X.school, { title: 'Fee Receipt', subtitle: 'Receipt number given on approval', meta, draft: true, body: `<div class="words">${esc(inWords(a.amount))} ${esc(currencyWord(X.cur))} only.</div>` }) };
    },
    async execute(a, X) {
      const s = await X.student(a.studentId); const n = await X.next('receipt'); const draftNo = `BH/RCP/2026/${String(n).padStart(5, '0')}`; const bal = await X.balanceOf(s.id);
      const rec = await X.store.insert('payments', { id: `PAY-${n}`, receipt_no: draftNo, studentId: s.id, amount: a.amount, mode: a.mode, date: X.today, by: X.user.name, run_no: X.run_no, source: SRC });
      const receipt_no = rec?.receipt_no || draftNo;   // the number the school's books gave it
      const meta = [['Receipt no.', receipt_no], ['Received from', `${s.parent_name} for ${s.name}`], ['Class', s.arm], ['Amount', X.money(a.amount)], ['Paid by', a.mode], ['Date', fmtDate(X.today)], ['Balance after', X.money(bal - a.amount)]];
      return { summary: `Receipt ${receipt_no}: ${X.money(a.amount)} from ${s.name} (${a.mode}). Balance now ${X.money(bal - a.amount)}.`, records: [{ col: 'payments', id: rec.id, label: receipt_no }],
        docs: [{ title: `Receipt ${receipt_no}`, html: docShell(X.school, { title: 'Fee Receipt', subtitle: receipt_no, meta, proof: X.proof(), body: `<div class="words">${esc(inWords(a.amount))} ${esc(currencyWord(X.cur))} only.</div>` }) }],
        undo: async () => { await X.store.remove('payments', rec.id); return `Receipt ${receipt_no} cancelled.`; }, next: [`statement ${s.name}`, 'collection'] };
    } },

  { name: 'add_expense', title: 'Record an expense (payment voucher)', area: 'Finance', kind: 'WRITE', roles: ['super_admin', 'accountant'], words: ['expense', 'voucher'],
    example: 'expense 12500 for diesel to Total Energies by transfer', match: [[/\b(expense|voucher|spent|paid|bought|purchase)\b.*\d|\d.*\b(for|on)\b (diesel|fuel|stationery|repairs?|cleaning|water|internet|salary|transport|food|printing|maintenance|[a-z]+)/, 7]], not: /\bfrom [A-Z]?[a-z]+ [A-Z]?[a-z]+\b.*\b(fee|school fees)|collect/,
    args: (e, t, raw) => { const h = raw.match(/\b(?:for|on)\s+([a-z][a-z ()-]{2,30}?)(?=\s+(?:to|from|by|via|paid|at)\b|[,.]|$)/i); const v = raw.match(/\b(?:to|from|at)\s+([A-Z][\w&.' -]{2,40}?)(?=\s+(?:by|via|for)\b|[,.]|$)/); return { amount: e.amount, head: h ? titleCase(h[1]) : null, vendor: v ? v[1].trim() : null, mode: e.mode ?? 'Cash' }; },
    need: [{ key: 'amount', ask: 'How much?' }, { key: 'head', ask: 'What was it for?', options: async () => ['Diesel (generator)', 'Stationery', 'Repairs', 'Cleaning', 'Water', 'Internet', 'Transport (bus fuel)'].map(v => ({ label: v, value: v })) }],
    async plan(a, X) {
      const meta = [['Paid for', a.head], ['Paid to', a.vendor ?? '—'], ['Amount', X.money(a.amount)], ['Paid by', a.mode], ['Date', fmtDate(X.today)]];
      const warnings = a.amount > 200000 ? ['Large amount — check before approving.'] : [];
      return { title: `Payment voucher · ${a.head}`, fields: meta, checks: { errors: a.amount > 0 ? [] : ['The amount must be more than zero.'], warnings }, effects: [`Saves an expense of ${X.money(a.amount)} under ${a.head}`],
        doc: docShell(X.school, { title: 'Payment Voucher', subtitle: 'Voucher number given on approval', meta, draft: true, body: `<div class="words">${esc(inWords(a.amount))} ${esc(currencyWord(X.cur))} only.</div>` }) };
    },
    async execute(a, X) {
      const n = await X.next('voucher'); const draftNo = `BH/PV/2026/${String(n).padStart(4, '0')}`;
      const rec = await X.store.insert('expenses', { id: `EXP-${n}`, voucher_no: draftNo, head: a.head, vendor: a.vendor ?? '', amount: a.amount, mode: a.mode, date: X.today, note: X.said, by: X.user.name, run_no: X.run_no, source: SRC });
      const voucher_no = rec?.voucher_no || draftNo;   // the number the school's books gave it
      const meta = [['Voucher no.', voucher_no], ['Paid for', a.head], ['Paid to', a.vendor ?? '—'], ['Amount', X.money(a.amount)], ['Paid by', a.mode], ['Date', fmtDate(X.today)]];
      return { summary: `Voucher ${voucher_no}: ${X.money(a.amount)} for ${a.head}.`, records: [{ col: 'expenses', id: rec.id, label: voucher_no }],
        docs: [{ title: `Voucher ${voucher_no}`, html: docShell(X.school, { title: 'Payment Voucher', subtitle: voucher_no, meta, proof: X.proof(), body: `<div class="words">${esc(inWords(a.amount))} ${esc(currencyWord(X.cur))} only.</div>` }) }],
        undo: async () => { await X.store.remove('expenses', rec.id); return `Voucher ${voucher_no} cancelled.`; }, next: ['expenses'] };
    } },

];
