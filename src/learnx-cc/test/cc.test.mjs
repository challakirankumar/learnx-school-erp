// LearnX AI Command Centre (drop-in) · acceptance tests. Run: node --test test/
// These are the same checks as Stage 7 of the Master Build: if they pass on your data, the Command Centre is working.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore, demoSeed } from '../src/cc-store.js';
import { createCommandCentre } from '../src/cc-core.js';
import { normalize } from '../src/cc-understand.js';

const TODAY = '2026-11-17';
async function make(userId = 'admin') { const store = createMemoryStore(demoSeed(TODAY)); const cc = createCommandCentre({ store, userId }); await cc.boot(); return { cc, store }; }
async function done(cc, text) { const p = await cc.ask(text); assert.equal(p.kind, 'plan', `${text} → ${p.kind}: ${p.summary ?? p.question}`); assert.ok(p.canApprove, `${text}: ${p.checks?.errors}`); const d = await cc.approve(p.planId); assert.equal(d.kind, 'done', d.summary); return { p, d }; }

test('C01 One word is enough: every featured word gives an answer, a question or a preview — never "I didn\'t catch that"', async () => {
  const { cc } = await make();
  for (const w of ['summary', 'collection', 'defaulters', 'remind', 'pay', 'attendance', 'absent', 'broadsheet', 'reportcards', 'closeterm', 'closeday', 'structure', 'formats', 'scores', 'expenses', 'history', 'help', 'publish', 'configure']) {
    const r = await cc.ask(w); assert.ok(['answer', 'question', 'plan'].includes(r.kind), `${w} → ${r.kind}`); if (r.kind === 'plan') await cc.cancel(r.planId);
  }
});

test('C02 Typos, short forms and Hinglish are understood and shown', async () => {
  assert.deepEqual(normalize('colection yday').corrections, [['colection', 'collection'], ['yday', 'yesterday']]);
  const { cc } = await make();
  assert.match((await cc.ask('aaj kitna collection hua')).title, /Fees collected · today/);
  const k = await cc.ask('kal ka kharcha kitna tha'); assert.match(k.title, /Spending · yesterday/); assert.equal(k.understood.hinglish, true);
});

test('C03 Money adds up: collection = the receipts of the day; outstanding = invoices − payments', async () => {
  const { cc, store } = await make();
  const r = await cc.ask('collection'); const pays = (await store.list('payments')).filter(p => p.date === TODAY);
  assert.equal(r.headline, `₦${pays.reduce((s, p) => s + p.amount, 0).toLocaleString('en-NG')}`);
  const inv = (await store.list('fee_invoices')).reduce((s, i) => s + i.amount, 0), paid = (await store.list('payments')).reduce((s, p) => s + p.amount, 0);
  assert.equal((await cc.ask('defaulters')).headline, `₦${(inv - paid).toLocaleString('en-NG')}`);
});

test('C04 Collect a fee: preview → approve → saved with a receipt number, verified, proof recorded, balance updated, undo works', async () => {
  const { cc, store } = await make();
  const { p, d } = await done(cc, 'collect 25000 from Tobi Adeyemi by transfer');
  assert.match(p.doc, /PREVIEW · NOT SAVED/); assert.match(d.summary, /Receipt BH\/RCP\/2026\/\d{5}: ₦25,000 from Tobi Adeyemi \(Transfer\)\. Balance now ₦0/);
  assert.equal(d.verified, true); assert.match(d.docs[0].html, /Twenty-Five Thousand Naira only/);
  const pay = (await store.list('payments')).find(x => x.run_no === d.run_no); assert.equal(pay.source, 'AI Command Centre');
  assert.equal((await store.list('audit'))[0].approved_by, 'School Admin');
  await cc.undo(d.run_no); assert.ok(!(await store.list('payments')).some(x => x.run_no === d.run_no));
});

test('C05 Questions fill the gaps: "pay" → which pupil (owing first) → how much → how → preview', async () => {
  const { cc } = await make('bursar');
  let r = await cc.ask('pay'); assert.equal(r.kind, 'question'); assert.match(r.options[0].label, /owes ₦/);
  r = await cc.ask('Tobi Adeyemi'); assert.match(r.question, /How much/); r = await cc.ask('5000'); assert.match(r.question, /Paid how/);
  r = await cc.ask('POS'); assert.equal(r.kind, 'plan'); assert.match(r.fields.find(f => f[0] === 'Amount')[1], /₦5,000/);
});

test('C06 Expense, attendance and messages: saved with numbers and the right counts', async () => {
  const { cc, store } = await make();
  assert.match((await done(cc, 'expense 12500 for diesel to Total Energies by transfer')).d.summary, /Voucher BH\/PV\/2026\/\d{4}: ₦12,500 for Diesel/);
  const a = await done(cc, 'mark all present JSS 1-A, Abdullahi Yakubu absent'); assert.match(a.d.summary, /1 absent/);
  assert.equal((await store.list('attendance', { date: TODAY, classId: 'jss1-a', status: 'A' })).length, 1);
  const owing = (await cc.ask('defaulters')).table.rows.length; const m = await done(cc, 'remind'); assert.match(m.d.summary, new RegExp(`^${owing} SMS`));
  assert.match((await store.list('messages'))[0].text, /school fees balance for First Term is ₦/);
});

test('C07 The three Nigerian sample cards reproduce exactly: 69.40 B3 · 75.00 A1 · 73.87 B2', async () => {
  const { cc } = await make();
  assert.match((await cc.ask("Tobi Adeyemi's first term result")).headline, /^69\.40% · B3 Good/);
  assert.match((await cc.ask("Tobi Adeyemi's second term result")).headline, /^75\.00% · A1 Excellent/);
  const t3 = await cc.ask("Tobi Adeyemi's third term result"); assert.match(t3.headline, /^73\.87% · B2 Very Good/); assert.match(t3.summary, /position 15 of 25.*Promoted to KG 2/);
  assert.match(t3.docs[0].html, /THIRD TERM CUMULATIVE REPORT CARD/);
});

test('C08 "close term KG 1": one approval → sheets approved, attendance & comments filled, results calculated, published, 25 parents told, cards ready', async () => {
  const { cc, store } = await make();
  const { p, d } = await done(cc, 'close term KG 1'); assert.equal(p.workflow, true); assert.equal(p.table.rows.length, 6);
  assert.match(d.summary, /KG 1-Gold: .*results: class average 72\.25%.*published, parents told/);
  assert.equal((await store.list('exam_results'))[0].status, 'published'); assert.equal((await store.list('messages')).length, 25); assert.equal(d.docs.length, 2);
  assert.match(d.docs[0].html, /THIRD TERM CUMULATIVE REPORT CARD/);
});

test('C09 Incomplete results are stopped before anything is saved (JSS 1-A Mathematics exam missing) — then fixed by entering scores', async () => {
  const { cc } = await make();
  const p = await cc.ask('close term JSS 1-A'); assert.equal(p.canApprove, false); assert.match(p.checks.errors[0], /Marks still missing in Mathematics \(20\)/);
  const bad = await cc.ask('enter JSS 1-A first term mathematics exam scores: Abdullahi Yakubu 44, Blessing Okafor 99'); assert.equal(bad.canApprove, false); assert.match(bad.checks.errors.join(), /99 is above the maximum of 60/);
  const ok = await done(cc, 'enter JSS 1-A first term mathematics exam scores: Abdullahi Yakubu 44'); assert.match(ok.d.summary, /1 mark saved/);
});

test('C10 Set-up commands: class arm, term dates, own grading — previews show exactly what changes', async () => {
  const { cc, store } = await make();
  await done(cc, 'create Primary 4-A with class teacher Mrs. Ngozi Eze and pupils Ada Obi, Musa Bello, Tunde Ade'); assert.equal((await store.list('students', { classId: 'primary-4-a' })).length, 3);
  const t = await done(cc, 'second term 2026/2027 begins 4 January 2027 and ends 1 April 2027, 60 days, next term begins 26 April 2027'); assert.equal((await store.get('terms', '2026/2027'))[2].next_term_begins, '2027-04-26'); void t;
  await done(cc, 'use our own grading for KG 1: A 70, B 60, C 50, D 45, E 40, F 0');
  assert.match((await cc.ask("Tobi Adeyemi's third term result")).headline, /73\.87% · A Excellent/);
});

test('C11 Roles: parent sees only her child; teacher only her class; visitor can enquire; nobody else\'s money', async () => {
  const P = (await make('parent')).cc;
  assert.match((await P.ask('statement')).summary, /Tobi Adeyemi .* ₦25,000 still due/); assert.equal((await P.ask('collection')).kind, 'refuse');
  assert.equal((await P.ask('result')).headline, 'Not published yet');
  const L = await P.ask('Tobi will be absent tomorrow due to fever'); assert.equal(L.kind, 'plan'); assert.match(L.fields.find(f => f[0] === 'Date')[1], /18 Nov 2026/);
  const T = (await make('jssteacher')).cc; const b = await T.ask('broadsheet'); assert.match(b.title, /JSS 1-A/); assert.equal((await T.ask('defaulters')).kind, 'refuse');
  const V = (await make('visitor')).cc; assert.equal((await V.ask('fees')).title, 'School fees per term');
  const e = await V.ask('admission for my daughter Ada Obi in Primary 2, phone 08031234567'); assert.equal(e.kind, 'plan'); assert.match((await V.approve(e.planId)).summary, /Enquiry BH\/ENQ\/2026\/0001/);
});

test('C12 Follow-ons reuse the last question; unknown text never dead-ends', async () => {
  const { cc } = await make();
  await cc.ask('collection'); assert.match((await cc.ask('yesterday')).title, /yesterday/); assert.match((await cc.ask('this week')).title, /this week/);
  const s = await cc.ask('blah blah thing'); assert.equal(s.kind, 'suggest'); assert.ok(s.options.length >= 1);
});

test('C13 "close the day": day book filed and absentee parents messaged in one approval', async () => {
  const { cc, store } = await make();
  const ab = (await store.list('attendance', { date: TODAY, status: 'A' })).length;
  const { d } = await done(cc, 'close the day'); assert.match(d.summary, new RegExp(`day book BH/DB/${TODAY} filed; ${ab} absentee messages`));
  assert.ok(await store.get('documents', `BH/DB/${TODAY}`));
});
