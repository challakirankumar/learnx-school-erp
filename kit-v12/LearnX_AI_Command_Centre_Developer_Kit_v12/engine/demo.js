// Replays the three commands from the 17 Nov 2026 recording (School Super Admin, scope "All HQ") against the engine.
import { createEngine } from './src/engine.js';
import { YESTERDAY } from './src/fixtures.js';
const e = createEngine(); const admin = e.user('admin');
const inr = p => '₹' + (p / 100).toLocaleString('en-IN');
const say = (t) => console.log(t);

say('1) "how much did we collect yesterday"  (scope: All HQ)');
const a = await e.start(admin, { fn: 'ask_finance', args: { metric: 'fees.collected', from: YESTERDAY, to: YESTERDAY }, campus: 'ALL' });
say(`   ${a.run.run_no} · ${a.run.status} (no approval clicks) → ${a.answer.headline.display}, ${a.answer.receipts} receipts`);
say('   ' + a.answer.breakdown.by_campus.map(c => `${c.campus} ${inr(c.paise)}`).join(' · ') + ` · source: ${a.answer.lineage.source}`);

say('\n2) "change expense 58 amount to 2550"  (Super Admin chooses BNR Main)');
try { await e.start(admin, { fn: 'update_transaction', args: { voucher_ref: '58', amount_paise: 255000, reason: 'Pump bill was ₹2,550' }, campus: 'main' }); }
catch (err) { const env = e.envelope(err, { requestId: 'CC-REQ-7f3a91', nothingWritten: err.extra.nothingWritten });
  say(`   ${env.error.code}: ${env.error.message} Nothing written: ${env.error.nothing_written}.`);
  say('   Did you mean: ' + env.error.suggestions.map(s => s.label).join('  |  ')); }
const r = await e.start(admin, { fn: 'update_transaction', args: { voucher_ref: '57', amount_paise: 255000, reason: 'Pump bill was ₹2,550' }, campus: 'main' });
const p = e.approvePlan(admin, r.run.id);
say(`   ${r.run.run_no} plan approved → preview v${p.preview.version}: ${p.preview.model.title} ${inr(p.preview.model.old_amount_paise)} → ${inr(p.preview.model.amount_paise)} · gates ${p.approval.gates.join(' → ')}`);
const d = await e.approvePreview(admin, r.run.id, { sha256: p.preview.sha256, otp: '482910', reason: 'Pump bill correction', idempotencyKey: 'demo-2' });
say(`   OTP confirmed → ${d.run.status} · ${d.result.records[0].label} · verified=${d.result.verified} · "${d.result.label}"`);

say('\n3) "pending fees class 8"  (scope: All HQ)');
const f = await e.start(admin, { fn: 'get_pending_fees', args: { class_ref: 'class 8' }, campus: 'ALL' });
say(`   ${f.run.run_no} · ${f.run.status} → ${f.answer.headline.label}: ${f.answer.headline.display}`);
say(`   follow-ups: ${f.answer.follow_ups.join(' · ')}`);

const v = e.proof(r.run.id).verify;
say(`\nProof for ${r.run.run_no}: ${v.events} events, hash chain ${v.ok ? 'intact' : 'BROKEN'} (head ${v.head.slice(0, 12)}…)`);
say('Command Health: ' + Object.entries(e.connectors.board()).map(([k, x]) => `${k}=${x.status}`).join(', '));
