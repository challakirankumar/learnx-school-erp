// Edition 12 end-to-end: Academics → Nigerian schools in a real browser on the real server.
// School structure, a new class arm with pupils, the term calendar, report card formats with real previews, the school's own
// grading scale, the guided demonstration through to cumulative end-of-session cards, and the phone layout.
// Screenshots → e2e/screens/z*.png
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { createServer } from '../src/server.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const SHOTS = new URL('./screens/', import.meta.url).pathname; mkdirSync(SHOTS, { recursive: true });
let server, browser, base; const errors = [];
const open = async (as, vp = { width: 1440, height: 900 }) => { const p = await browser.newPage({ viewport: vp, deviceScaleFactor: 2 }); p.on('pageerror', e => errors.push(e.message)); await p.goto(`${base}?as=${as}`); await p.waitForSelector('#say'); return p; };
const idle = p => p.waitForFunction(() => !document.querySelector('.typing'));
const last = p => p.locator('.conv .cm.cc').last();
const shot = (p, n, full = false) => p.screenshot({ path: SHOTS + n + '.png', fullPage: full, style: '.toast{display:none!important}' });
const academics = async (p, tab = 'overview') => { await p.click('.side [data-v="academics"]'); await p.waitForSelector('.ac-tabs'); await p.click(`.ac-tabs [data-t="${tab}"]`); await p.waitForSelector({ overview: '.ac-stage', structure: '.ac-level', formats: '.ac-fmt', guide: '.ac-step' }[tab]); };
const approve = async p => { await p.locator('.cm [data-act="plan-ok"]').last().click(); await idle(p); await p.waitForSelector('.doc'); const pv = await p.textContent('.work');
  if (await p.locator('#confirm').count()) { await p.check('#confirm'); await p.fill('#reason', 'Demonstration for the Africa team'); }
  await p.click('[data-act="approve"]'); await idle(p); return pv; };

before(async () => { delete process.env.LEARNX_STEP_UP; server = createServer(); await new Promise(r => server.listen(0, r)); base = `http://localhost:${server.address().port}/`; browser = await chromium.launch(); });
after(async () => { await browser?.close(); server?.close(); assert.deepEqual(errors, []); });

test('Z01 Super Admin opens Academics → Nigeria: four stages, three terms, what to do', async () => {
  const p = await open('admin'); await academics(p);
  const t = await p.textContent('.ac'); assert.match(t, /Early Childhood[\s\S]*Primary[\s\S]*Junior Secondary[\s\S]*Senior Secondary/);
  assert.match(t, /First Term[\s\S]*Second Term[\s\S]*With First Term total[\s\S]*Third Term[\s\S]*Cumulative end-of-session/);
  assert.equal(await p.locator('.ac-stage .cl span.on').count(), 2);   // KG 1 and JSS 1 in use
  await shot(p, 'z01-academics', true); await p.close();
});

test('Z02 School structure: add Primary 4-A with a teacher and pupils → preview lists them → approved → arm appears', async () => {
  const p = await open('nghead'); await academics(p, 'structure');
  await p.locator('.ac-crow', { hasText: 'Primary 4' }).locator('[data-act="ac-form"]').click();
  await p.fill('#ac-arm-teacher', 'Mrs. Ngozi Eze'); await p.fill('#ac-arm-students', 'Ada Obi\nMusa Bello\nTunde Ade');
  await shot(p, 'z02a-add-arm');
  await p.click('form[data-form="ac-arm"] button.btn.p'); await idle(p);
  const pv = await approve(p); assert.match(pv, /New class arm · Primary 4-A[\s\S]*Mrs\. Ngozi Eze[\s\S]*Ada Obi[\s\S]*Musa Bello[\s\S]*Tunde Ade/);
  assert.match(await p.textContent('.conv'), /Saved and verified|Primary 4-A created/);
  await shot(p, 'z02b-arm-created');
  await academics(p, 'structure'); assert.match(await p.locator('.ac-crow', { hasText: 'Primary 4' }).textContent(), /Primary 4-A · 3 pupils · Mrs\. Ngozi Eze/);
  await p.close();
});

test('Z03 Term calendar: days opened and next-term date are set once and print on the cards', async () => {
  const p = await open('nghead'); await academics(p, 'structure');
  await p.locator('[data-act="ac-cal"][data-s="2026/2027"][data-t="2"]').click();
  await p.fill('form[data-form="ac-cal"] [name="days_opened"]', '60'); await p.fill('form[data-form="ac-cal"] [name="next_term_begins"]', '2027-04-26');
  await p.click('form[data-form="ac-cal"] button.btn.p'); await idle(p);
  const pv = await approve(p); assert.match(pv, /Term calendar · Second Term 2026\/2027[\s\S]*Days school opened[\s\S]*60[\s\S]*26 Apr 2027/);
  await shot(p, 'z03-calendar');
  await academics(p); assert.match(await p.textContent('.ac-terms'), /Next term begins 26 Apr 2027 · 60 days opened/);
  await p.close();
});

test('Z04 Formats: every sample is reproduced (69.40 B3 · 75.00 A1 · 73.87 B2); a preview opens the real card; "use" previews the change', async () => {
  const p = await open('nghead'); await academics(p, 'formats');
  const t = await p.textContent('.ac-fmts'); assert.match(t, /69\.40% · B3 Good[\s\S]*75\.00% · A1 Excellent[\s\S]*73\.87% · B2 Very Good/);
  await shot(p, 'z04a-formats', true);
  await p.locator('.ac-fmt', { hasText: 'cumulative end-of-session' }).locator('[data-act="ac-sample"]').click();
  await p.waitForSelector('.modal iframe'); const html = await p.locator('.modal iframe').evaluate(f => f.srcdoc || f.contentDocument.body.innerText);
  assert.match(html, /THIRD TERM CUMULATIVE REPORT CARD[\s\S]*Tobi Adeyemi[\s\S]*73\.87/i);
  await shot(p, 'z04b-sample'); await p.click('.modal [data-act="close"]').catch(() => p.keyboard.press('Escape'));
  await p.selectOption('#ac-apply', 'JSS 1-A');
  await p.locator('.ac-fmt', { hasText: 'Second Term · cumulative' }).locator('[data-act="ac-use"]').click(); await idle(p);
  await p.locator('.cm [data-act="plan-ok"]').last().click(); await idle(p);
  assert.match(await p.textContent('.work'), /Second Term[\s\S]*Cumulative: average of the term totals so far/);
  await shot(p, 'z04c-use-format'); await p.close();
});

test('Z05 The school\'s own grading scale: bands → preview → approved → a pupil\'s grade follows the new scale', async () => {
  const p = await open('nghead'); await academics(p, 'formats');
  await p.click('[data-act="ac-bands"]'); await idle(p);
  const pv = await approve(p); assert.match(pv, /School scale[\s\S]*A ≥70, B ≥60, C ≥50, D ≥45, E ≥40, F ≥0/);
  await p.fill('#say', "how did Tobi Adeyemi do in third term?"); await p.press('#say', 'Enter'); await idle(p);
  assert.match(await last(p).textContent(), /73\.87% · A Excellent/);
  await shot(p, 'z05-own-grading'); await p.close();
});

test('Z06 Guided demonstration: steps run the real work — termly card, cumulative end-of-session cards approved and printed, published', async () => {
  const p = await open('nghead'); await academics(p, 'guide');
  await shot(p, 'z06a-guide');
  await p.click('.ac-step[data-step="termly"] [data-act="ac-do"]'); await idle(p);
  assert.match(await last(p).textContent(), /Tobi Adeyemi[\s\S]*First Term[\s\S]*69\.40/);
  await academics(p, 'guide'); await p.click('.ac-step[data-step="session"] [data-act="ac-do"]'); await idle(p);
  const pv = await approve(p); assert.match(pv, /Third Term[\s\S]*25/);
  const conv = await p.textContent('.conv'); assert.match(conv, /Saved and verified|generated/i);
  await shot(p, 'z06b-session-cards');
  await academics(p, 'guide'); await p.click('.ac-step[data-step="publish"] [data-act="ac-do"]'); await idle(p);
  await approve(p); assert.match(await p.textContent('.conv'), /Saved and verified[\s\S]*(published|PUBLISHED|parents)/i);
  await academics(p, 'guide'); assert.equal(await p.locator('.ac-step.done').count(), 3);
  await shot(p, 'z06c-guide-progress'); await p.close();
});

test('Z07 Phone (390 px): the Academics section fits without sideways scroll', async () => {
  const p = await open('nghead', { width: 390, height: 844 });
  await p.click('.mnav'); await p.waitForSelector('.ac-tabs');
  for (const tab of ['overview', 'structure', 'formats', 'guide']) { if (tab !== 'overview') { await p.click(`.ac-tabs [data-t="${tab}"]`); await p.waitForTimeout(300); }
    const w = await p.evaluate(() => document.documentElement.scrollWidth); assert.ok(w <= 392, `${tab}: page is ${w}px wide`); }
  await shot(p, 'z07-phone'); await p.close();
});
