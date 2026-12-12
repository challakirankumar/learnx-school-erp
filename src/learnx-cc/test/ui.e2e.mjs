// Browser check of the Command Centre screen (needs Playwright). Run: node --test test/ui.e2e.mjs
// SHOTS=<folder> saves the screenshots used in the user guide.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');

const ROOT = new URL('..', import.meta.url).pathname; const SHOTS = process.env.SHOTS; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let srv, browser, base; const errors = [];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };
before(async () => {
  srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); const f = join(ROOT, u === '/' ? 'index.html' : u); if (!existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'text/plain' }); r.end(readFileSync(f)); });
  await new Promise(r => srv.listen(0, r)); base = `http://localhost:${srv.address().port}/`; browser = await chromium.launch();
});
after(async () => { await browser?.close(); srv?.close(); assert.deepEqual(errors, []); });
async function open(as = 'admin', vp = { width: 1440, height: 900 }, school = 'ng') { const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: SHOTS ? 2 : 1 }); const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.goto(`${base}?school=${school}&as=${as}`); await p.evaluate(() => localStorage.clear()); await p.goto(`${base}?school=${school}&as=${as}`); await p.waitForSelector('.lxcc textarea'); return p; }
const idle = p => p.waitForFunction(() => !document.querySelector('.lxcc .typing'));
async function say(p, t) { await p.fill('.lxcc textarea', t); await p.press('.lxcc textarea', 'Enter'); await idle(p); await p.waitForTimeout(150); return p.locator('.lxcc .card').last(); }
async function approve(p) { await p.locator('.card[data-kind="plan"] [data-a="approve"]').last().click(); await idle(p); await p.waitForTimeout(200); return p.locator('.lxcc .card').last(); }
const shot = (p, n) => SHOTS ? p.screenshot({ path: `${SHOTS}/${n}.png` }) : null;

test('W01 Welcome shows one-word commands for the role; tapping one answers', async () => {
  const p = await open('admin'); await shot(p, 'g01-welcome');
  assert.match(await p.textContent('.welcome'), /summary[\s\S]*collection[\s\S]*defaulters[\s\S]*remind/);
  await p.click('.welcome [data-t="summary"]'); await idle(p);
  assert.match(await p.locator('.card').last().textContent(), /Today ·[\s\S]*Collected today[\s\S]*Attendance today/); await shot(p, 'g02-summary'); await p.context().close();
});

test('W02 Collect a fee: plan + receipt preview on the right → approve → receipt with number, proof, print', async () => {
  const p = await open('bursar');
  const plan = await say(p, 'collect 25000 from Tobi Adeyemi by transfer');
  assert.match(await plan.textContent(), /Needs your approval[\s\S]*Pupil Tobi Adeyemi[\s\S]*₦25,000[\s\S]*Checks passed/i);
  assert.match(await p.locator('.pv iframe').getAttribute('srcdoc'), /PREVIEW · NOT SAVED/); await shot(p, 'g03-receipt-preview');
  const d = await approve(p); assert.match(await d.textContent(), /Done · saved & verified[\s\S]*Receipt BH\/RCP\/2026\/\d{5}[\s\S]*Proof: CC-/i);
  assert.match(await p.locator('.pv iframe').getAttribute('srcdoc'), /Twenty-Five Thousand Naira only/); await shot(p, 'g04-receipt-done'); await p.context().close();
});

test('W03 One word asks what it needs: "pay" → pupil → amount → mode → preview', async () => {
  const p = await open('bursar');
  let c = await say(p, 'pay'); assert.match(await c.textContent(), /Which pupil is paying\?[\s\S]*owes ₦/);
  await c.locator('.opt').first().click(); await idle(p); c = p.locator('.card').last(); assert.match(await c.textContent(), /How much was paid/);
  await c.locator('.opt').first().click(); await idle(p); c = p.locator('.card').last(); await shot(p, 'g05-questions');
  await c.locator('.opt', { hasText: 'POS' }).click(); await idle(p); assert.match(await p.locator('.card').last().textContent(), /Needs your approval/i); await p.context().close();
});

test('W04 "remind": every parent who owes gets their exact balance — previewed message by message', async () => {
  const p = await open('admin'); const c = await say(p, 'remind');
  assert.match(await c.textContent(), /SMS to parents of pupils who owe fees[\s\S]*school fees balance/); await shot(p, 'g06-remind');
  const d = await approve(p); assert.match(await d.textContent(), /\d+ SMS messages queued/); await p.context().close();
});

test('W05 "close term KG 1": six steps, one approval → published, cards + broadsheet to print', async () => {
  const p = await open('head'); const c = await say(p, 'close term KG 1');
  assert.match(await c.textContent(), /workflow[\s\S]*Approve[\s\S]*Days present[\s\S]*Calculate results[\s\S]*Publish to parents/i); await shot(p, 'g07-close-term-plan');
  const d = await approve(p); assert.match(await d.textContent(), /KG 1-Gold:[\s\S]*published, parents told/);
  assert.match(await p.locator('.pv iframe').getAttribute('srcdoc'), /THIRD TERM CUMULATIVE REPORT CARD/); await shot(p, 'g08-close-term-done');
  await p.click('.pv .tabs button:nth-child(2)'); await p.waitForTimeout(200); assert.match(await p.locator('.pv iframe').getAttribute('srcdoc'), /broadsheet/i); await p.context().close();
});

test('W06 Problems stop the work: JSS 1-A has no Mathematics exam marks → cannot approve; a mark over the maximum is flagged', async () => {
  const p = await open('head'); const c = await say(p, 'close term JSS 1-A');
  assert.equal(await c.locator('[data-a="approve"]').isDisabled(), true); assert.match(await c.textContent(), /Marks still missing in Mathematics \(20\)/); await shot(p, 'g09-blocked');
  const s = await say(p, 'enter JSS 1-A first term mathematics exam scores: Abdullahi Yakubu 44, Blessing Okafor 99'); assert.match(await s.textContent(), /99 is above the maximum of 60/); await p.context().close();
});

test('W07 Report cards: the sample pupil\'s three terms reproduce exactly; formats preview with real figures', async () => {
  const p = await open('head');
  assert.match(await (await say(p, "Tobi Adeyemi's first term result")).textContent(), /69\.40% · B3 Good/); await shot(p, 'g10-result');
  const f = await say(p, 'formats'); assert.match(await f.textContent(), /69\.40% · B3 Good[\s\S]*75\.00% · A1 Excellent[\s\S]*73\.87% · B2 Very Good/);
  await f.locator('[data-a="docs"]').click(); await p.waitForTimeout(200); assert.ok(await p.locator('.pv .tabs button').count() >= 7); await shot(p, 'g11-formats'); await p.context().close();
});

test('W08 Parent, teacher and visitor each get their own commands', async () => {
  const p = await open('parent'); assert.match(await (await say(p, 'statement')).textContent(), /₦25,000 still due/);
  const l = await say(p, 'Tobi will be absent tomorrow due to fever'); assert.match(await l.textContent(), /Leave note · Tobi Adeyemi/); await shot(p, 'g12-parent-leave');
  assert.match(await (await say(p, 'collection')).textContent(), /Not allowed/i); await p.context().close();
  const t = await open('jssteacher'); const m = await say(t, 'mark all present, Blessing Okafor absent'); assert.match(await m.textContent(), /Attendance · JSS 1-A/); await shot(t, 'g13-teacher-attendance'); await t.context().close();
  const v = await open('visitor'); await say(v, 'fees'); const e = await say(v, 'admission for my daughter Ada Obi in Primary 2, phone 08031234567');
  assert.match(await e.textContent(), /Admission enquiry · Ada Obi/); const d = await approve(v); assert.match(await d.textContent(), /Enquiry BH\/ENQ\/2026\/0001/); await shot(v, 'g14-visitor'); await v.context().close();
});

test('W09 Phone (390 px): no sideways scroll; the preview opens as a sheet', async () => {
  const p = await open('bursar', { width: 390, height: 844 }); await say(p, 'collect 25000 from Tobi Adeyemi by transfer');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 392); assert.equal(await p.locator('.pv.open').count(), 1); await shot(p, 'g15-phone');
  await p.click('.pv [data-a="pclose"]'); assert.equal(await p.locator('.pv.open').count(), 0); await p.context().close();
});

test('W10 India: the screenshot question works; refine; ask anything', async () => {
  const p = await open('admin', { width: 1440, height: 900 }, 'in');
  const c = await say(p, 'i want list of students of grade 8th section B'); assert.match(await c.textContent(), /Students · Grade 8 · Section B[\s\S]*28 students/); await shot(p, 'h01-list-8b');
  assert.match(await (await say(p, 'only girls')).textContent(), /15 students/);
  assert.match(await (await say(p, 'total payments this month by mode')).textContent(), /by mode/i); await shot(p, 'h02-payments'); await p.context().close();
});

test('W11 Examinations workspace: unified score entry → live total & grade → save → submit (confirm) → locked', async () => {
  const p = await open('mathsteacher', { width: 1440, height: 900 }, 'in');
  const c = await say(p, 'enter marks for 8-B mathematics'); assert.match(await c.textContent(), /Grade 8-B · Mathematics/);
  await c.locator('[data-a="open"]').click(); await p.waitForSelector('.lxex table.g'); await shot(p, 'h03-score-entry');
  const first = p.locator('.lxex tr[data-sid]').first(); await first.locator('input[data-k="exam"]').fill('72');
  assert.match(await first.locator('.tot').textContent(), /\d+/); assert.notEqual((await first.locator('.grd').textContent()).trim(), '·'); assert.match(await p.textContent('.lxex .savebar'), /1 unsaved change/);
  await p.locator('.lxex tr[data-sid]').nth(1).locator('[data-x="abs"][data-k="exam"]').click();
  await p.locator('.lxex tr[data-sid]').nth(2).locator('input[data-k="exam"]').fill('95'); assert.match(await p.locator('.lxex tr[data-sid]').nth(2).locator('.cell:has(input[data-k="exam"]) .em').textContent(), /above the maximum of 80/); await shot(p, 'h04-live-validation');
  await p.locator('.lxex tr[data-sid]').nth(2).locator('input[data-k="exam"]').fill('');
  await p.click('.lxex [data-x="save"]'); await p.waitForSelector('.lxex .saved'); assert.match(await p.textContent('.lxex .toast'), /Saved 2 changes/);
  for (const row of await p.locator('.lxex tr[data-sid]').all()) { const i = row.locator('input[data-k="exam"]'); if (!(await i.inputValue())) await i.fill('64'); }
  await p.click('.lxex [data-x="submit"]'); await p.waitForSelector('.lxex .modal'); await shot(p, 'h05-submit-confirm'); await p.click('.lxex [data-x="myes"]');
  await p.waitForFunction(() => /locked while it is reviewed/.test(document.querySelector('.lxex').textContent)); await p.context().close();
});

test('W12 Head: review queue → approve all ready; results with insights; set-up shows board templates; general sheet traits', async () => {
  const p = await open('head', { width: 1440, height: 900 }, 'in'); await p.evaluate(() => window.lxcc.open({ view: 'exams', classId: '8-B' })); await p.waitForSelector('.lxex .tabs');
  await p.click('.lxex .tabs [data-t="review"]'); await p.waitForSelector('.lxex [data-x="approveall"]'); await shot(p, 'h06-review-queue');
  await p.click('.lxex [data-x="approveall"]'); await p.click('.lxex [data-x="myes"]'); await p.waitForFunction(() => /sheets? approved/.test(document.querySelector('.lxex .toast')?.textContent ?? ''));
  await p.click('.lxex .tabs [data-t="results"]'); await p.waitForSelector('.lxex iframe'); assert.match(await p.textContent('.lxex'), /Readiness checks[\s\S]*Subject insights/); await shot(p, 'h07-results');
  await p.click('.lxex .tabs [data-t="setup"]'); await p.waitForSelector('.lxex .scheme'); assert.match(await p.textContent('.lxex'), /CBSE[\s\S]*ICSE[\s\S]*Term information[\s\S]*signature/i); await shot(p, 'h08-setup');
  await p.selectOption('.lxex [data-c="sheet"]', { label: 'General sheet · Draft' }); await p.waitForSelector('.lxex [data-x="fillatt"]'); await shot(p, 'h09-general-sheet');
  await p.click('.lxex [data-x="fillatt"]'); await p.waitForFunction(() => /students filled/.test(document.querySelector('.lxex .toast')?.textContent ?? '')); await p.context().close();
});

test('W13 Agent: one sentence, several jobs — each result and plan shown, nothing saved without approval', async () => {
  const p = await open('admin', { width: 1440, height: 900 }, 'in');
  await p.fill('.lxcc textarea', 'how many students in 8-B, then review queue and also who owes fees'); await p.press('.lxcc textarea', 'Enter'); await idle(p); await p.waitForTimeout(200);
  assert.match(await p.textContent('.lxcc .msgs'), /Done in 3 steps[\s\S]*Review queue/); await shot(p, 'h10-agent'); await p.context().close();
});
