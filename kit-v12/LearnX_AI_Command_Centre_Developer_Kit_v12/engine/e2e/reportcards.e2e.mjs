// End-to-end: the Nigerian report card demonstration, in a real browser against the real API server.
// Head Teacher: set-up → broadsheet → a student's result → cumulative cards → publish. Class teacher: scores sheet → generate.
// Run: node --test e2e/reportcards.e2e.mjs   (screenshots → e2e/screens/rc-*.png)
// These journeys exercise the OTP / authenticator path; Edition 10's default (typed confirmation) is covered in edition10.e2e.mjs.
process.env.LEARNX_STEP_UP = 'AUTHENTICATOR';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { createServer } from '../src/server.js';
import { JSS_MATH_EXAM_TO_ENTER } from '../src/ng-fixtures.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const SHOTS = new URL('./screens/', import.meta.url).pathname; mkdirSync(SHOTS, { recursive: true });
let server, browser, page, base; const errors = [];
const idle = () => page.waitForFunction(() => !document.querySelector('.typing') && !/Loading|Calculating/.test(document.querySelector('.rc-body')?.textContent ?? ''));
const shot = async (n, full = false) => { await page.waitForTimeout(150); await page.screenshot({ path: SHOTS + 'rc-' + n + '.png', fullPage: full, style: '.toast{display:none!important}' }); };
const say = async t => { await page.fill('#say', t); await page.press('#say', 'Enter'); await idle(); };
const tap = async sel => { await page.locator(sel).last().click(); await idle(); };
// Edition 12: on a phone the top pill opens Academics; Report Card Studio is a tab there.
const studio = async () => { const direct = page.locator('[data-v="reportcards"]:visible'); if (await direct.count()) await direct.first().click(); else { await page.click('.mnav'); await page.click('.ac-tabs [data-act="ac-studio"]'); } await page.waitForSelector('.rc-classes'); await idle(); };
const modalText = async () => { await page.waitForSelector('.modal iframe'); const f = page.frameLocator('.modal iframe'); await f.locator('body').waitFor(); return f.locator('body').innerText(); };
const closeModal = () => page.click('.modal [data-act="close"]');
async function as(key) { await page.goto(base + '?as=' + key); await page.waitForSelector('.conv .msg'); await idle(); }

before(async () => {
  server = createServer(); await new Promise(r => server.listen(0, r)); base = `http://localhost:${server.address().port}/`;
  browser = await chromium.launch(); page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  page.on('pageerror', e => errors.push(e.message));
});
after(async () => { await browser?.close(); server?.close(); });

test('RC01 Head Teacher opens Report Card Studio: both classes, current set-up, the three terms explained, presets', async () => {
  await as('nghead');
  assert.match(await page.textContent('.conv .msg'), /head teacher/i);
  await studio();
  const t = await page.textContent('.rcs');
  assert.match(t, /KG 1-Gold[\s\S]*JSS 1-A/); assert.match(t, /Test \/30 · Assignment \/20 · Exam \/70/);
  assert.match(t, /Third Term[\s\S]*Cumulative/); assert.match(t, /Secondary 40\/60|CA1 20 · CA2 20 · Exam 60/);
  await shot('01-setup', true);
});

test('RC02 Head Teacher builds her own format in the form → preview shows before/after → OTP → saved', async () => {
  await page.click('.rc-cls[data-id="jss1-a"]'); await idle();
  await page.fill('[data-rc="clabel"][data-i="0"]', '1st CA'); await page.fill('[data-rc="cmax"][data-i="0"]', '15');
  await page.fill('[data-rc="clabel"][data-i="1"]', '2nd CA'); await page.fill('[data-rc="cmax"][data-i="1"]', '15');
  await page.click('[data-act="rc-addcomp"]'); await page.fill('[data-rc="clabel"][data-i="3"]', 'Project'); await page.fill('[data-rc="cmax"][data-i="3"]', '10');
  assert.match(await page.textContent('#rc-sum'), /100 ✓/);
  await shot('02-custom-form');
  await page.click('.rc-custom .btn.p'); await idle();
  await tap('.result [data-act="plan-ok"]');
  const r = await page.textContent('.result');
  assert.match(r, /Assessment components[\s\S]*1st CA \/20 · 2nd CA \/20 · Exam \/60[\s\S]*1st CA \/15 · 2nd CA \/15 · Exam \/60 · Project \/10/);
  assert.match(r, /above the new maxima/);
  await page.fill('#otp', '555123'); await page.fill('#reason', 'Demo of a custom format');
  await shot('03-config-preview');
  await page.click('[data-act="cancel"]'); await idle();          // keep the JSS 1-A 40/60 set-up for the teacher journey
  assert.match(await page.textContent('.result'), /CANCELLED|Nothing was written/);
});

test('RC03 Broadsheet for KG 1 Third Term (cumulative): 25 students ranked, click a student → their card', async () => {
  await studio(); await page.click('.rc-cls[data-id="kg1-gold"]'); await idle();
  await page.click('[data-act="rc-tab"][data-t="results"]'); await idle();
  const t = await page.textContent('.rc-body');
  assert.match(t, /Class average/); assert.match(t, /Tobi Adeyemi/);
  assert.equal(await page.locator('.rc-bs tbody tr').count(), 25);
  await shot('04-broadsheet');
  await page.locator('.rc-bs tr', { hasText: 'Tobi Adeyemi' }).click();
  const card = await modalText();
  assert.match(card, /TOBI ADEYEMI|Tobi Adeyemi/i); assert.match(card, /73\.87/); assert.match(card, /B2/); assert.match(card, /15th out of 25/); assert.match(card, /Promoted to KG 2/);
  await shot('05-card-draft');
  await closeModal();
});

test('RC04 Same data, other school rules: switch Third Term to "this term only" → 77.20', async () => {
  await page.selectOption('[data-rc="bsmode"]', 'TERM_ONLY'); await idle();
  assert.match(await page.locator('.rc-bs tr', { hasText: 'Tobi Adeyemi' }).textContent(), /77\.20/);
  await page.selectOption('[data-rc="bsmode"]', ''); await idle();
  await page.selectOption('[data-rc="term"]', '1'); await idle();
  assert.match(await page.locator('.rc-bs tr', { hasText: 'Tobi Adeyemi' }).textContent(), /17th[\s\S]*69\.40[\s\S]*B3/);
  await page.selectOption('[data-rc="term"]', '3'); await idle();
});

test('RC05 Ask in words: "How did Tobi Adeyemi do in third term?" → 73.87% · B2 · 15th of 25, subject table, card button', async () => {
  await page.click('.nav[data-v="canvas"]');
  await say('How did Tobi Adeyemi do in third term?');
  const r = await page.textContent('.result');
  assert.match(r, /73\.87% · B2 Very Good · 15th of 25/); assert.match(r, /Promoted to KG 2/); assert.match(r, /English Language[\s\S]*62\.00[\s\S]*C4/);
  await shot('06-student-answer');
});

test('RC06 Generate the cumulative end-of-session report cards (Generate tab) → preview → done → print pack', async () => {
  await studio(); await page.click('[data-act="rc-tab"][data-t="print"]'); await idle();
  await page.click('[data-act="rc-kind"][data-k="cumulative"]');
  await shot('07-generate-tab');
  await page.click('[data-act="rc-generate"]'); await idle();
  await tap('.result [data-act="plan-ok"]');
  const r = await page.textContent('.result');
  assert.match(r, /25 report cards for KG 1-Gold \(Cumulative/); assert.match(r, /Class average/);
  await shot('08-generate-preview');
  await tap('[data-act="approve"]');
  assert.match(await page.textContent('.result'), /RC\/2025-26\/T3\/KG1GOLD\/001/);
  await shot('09-generated');
  await page.click('.banner [data-act="rcout"][data-f="reportcards"]');
  const pack = await modalText(); assert.match(pack, /Verification code [0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}/);
  await shot('10-print-pack');
  await closeModal();
});

test('RC07 Publish to parents: Head Teacher confirms with OTP; batch shows PUBLISHED in the Studio', async () => {
  await studio(); await page.click('[data-act="rc-tab"][data-t="print"]'); await idle();
  await page.click('[data-act="rc-publish"]'); await idle();
  await tap('.result [data-act="plan-ok"]');
  assert.match(await page.textContent('.result'), /25 parents notified/);
  await page.fill('#otp', '555123'); await page.fill('#reason', 'Checked the broadsheet');
  await shot('11-publish-preview');
  await tap('[data-act="approve"]');
  assert.match(await page.textContent('.result'), /published/);
  await studio(); await page.click('[data-act="rc-tab"][data-t="print"]'); await idle();
  assert.match(await page.textContent('.rc-body'), /PUBLISHED/);
  await shot('12-published');
});

test('RC08 Class teacher: only his class; score sheet shows what is missing; paste the Maths exam column; preview → save', async () => {
  await as('ngteacher'); await studio();
  assert.equal(await page.locator('.rc-cls').count(), 1);
  await page.click('[data-act="rc-tab"][data-t="scores"]'); await idle();
  assert.match(await page.textContent('.rc-todo'), /Mathematics: 20 missing[\s\S]*Yoruba Language: 2 missing/);
  await page.click('[data-act="rc-gosub"]'); await idle();   // Mathematics
  await page.fill('#rc-paste', Object.entries(JSS_MATH_EXAM_TO_ENTER).map(([n, v]) => `${n}\t${v}`).join('\n'));
  await page.click('[data-act="rc-paste"]'); await idle();
  assert.match(await page.textContent('#rc-chg'), /20/);
  await page.fill('.rc-cell[data-k="exam"] >> nth=0', '64');      // above the maximum of 60
  await page.locator('.rc-cell[data-k="exam"]').nth(0).dispatchEvent('input');
  assert.ok(await page.locator('.rc-cell.bad').count() >= 1); assert.ok(await page.locator('[data-act="rc-save"]').isDisabled());
  await shot('13-score-sheet');
  await page.fill('.rc-cell[data-k="exam"] >> nth=0', String(Object.values(JSS_MATH_EXAM_TO_ENTER)[0])); await page.locator('.rc-cell[data-k="exam"]').nth(0).dispatchEvent('input');
  await page.click('[data-act="rc-save"]'); await idle();
  await tap('.result [data-act="plan-ok"]');
  assert.match(await page.textContent('.result'), /20 scores saved for Mathematics[\s\S]*20 of 20/);
  await shot('14-scores-preview');
  await tap('[data-act="approve"]');
  assert.match(await page.textContent('.result'), /Done/);
});

test('RC09 Teacher by voice-style sentence enters the 2 Yoruba scores, then generates First Term cards; cannot publish', async () => {
  await page.click('.nav[data-v="canvas"]');
  await say('Enter JSS 1-A Yoruba 2nd CA scores: David Oyelaran 14, Lukman Salami 11');
  await tap('.msg [data-act="plan-ok"]'); await tap('[data-act="approve"]');
  await say('Prepare first term report cards for JSS 1-A');
  await tap('.msg [data-act="plan-ok"]');
  assert.match(await page.textContent('.result'), /20 report cards for JSS 1-A/);
  await tap('[data-act="approve"]');
  assert.match(await page.textContent('.result'), /RC\/2026-27\/T1\/JSS1A\/001/);
  await page.click('.banner [data-act="rcout"][data-f="broadsheet"]');
  assert.match(await modalText(), /Broadsheet[\s\S]*First Term · 2026\/2027[\s\S]*1st/);
  await shot('15-jss-broadsheet'); await closeModal();
  await say('Publish JSS 1-A first term report cards');
  assert.match(await lastText(), /Not allowed|Mrs\. Funmilayo Adebayo/);
  await shot('16-teacher-cannot-publish');
});
const lastText = () => page.locator('.conv .msg').last().textContent();

test('RC10 Phone width: the Studio score sheet and tabs fit without page scroll', async () => {
  await page.setViewportSize({ width: 390, height: 844 }); await studio();
  await page.click('[data-act="rc-tab"][data-t="scores"]'); await idle();
  const w = await page.evaluate(() => document.documentElement.scrollWidth); assert.ok(w <= 392, 'page width ' + w);
  await shot('17-phone');
  await page.setViewportSize({ width: 1440, height: 900 });
  assert.deepEqual(errors, []);
});

// ── Edition 9: remarks, ratings, branding, photos, parent portal, verification ──
const FX = new URL('./fixtures/', import.meta.url).pathname;
let parentCode = null;

test('RC11 Remarks & ratings: suggestions show in grey; Head Teacher edits one remark and one rating, previews and saves', async () => {
  await as('nghead'); await studio(); await page.click('.rc-cls[data-id="kg1-gold"]'); await idle();
  await page.click('[data-act="rc-tab"][data-t="remarks"]'); await idle();
  const ta = page.locator('textarea[data-s="BH93168"][data-k="class_teacher"]');
  assert.match(await ta.getAttribute('placeholder'), /very good result/i);
  await ta.fill('Tobi reads confidently now. Keep practising numbers at home.'); await ta.dispatchEvent('input');
  await page.selectOption('select[data-s="BH93168"][data-k="honesty"]', '5'); await idle();
  assert.match(await page.textContent('#rc-remchg'), /1[\s\S]*remark[\s\S]*1/);
  await shot('18-remarks-tab');
  await page.click('[data-act="rc-saverem"]'); await idle(); await tap('.result [data-act="plan-ok"]');
  assert.match(await page.textContent('.result'), /Tobi reads confidently now/);
  await shot('19-remarks-preview'); await tap('[data-act="approve"]');
  assert.match(await page.textContent('.result'), /Remarks saved for 1 pupil/);
  await studio(); await page.click('[data-act="rc-tab"][data-t="remarks"]'); await idle();
  await page.selectOption('select[data-s="BH93168"][data-k="honesty"]', '5'); await idle();
  await page.click('[data-act="rc-savedom"]'); await idle(); await tap('.result [data-act="plan-ok"]'); await tap('[data-act="approve"]');
  assert.match(await page.textContent('.result'), /Ratings saved for 1 pupil/);
});

test('RC12 Branding: upload a logo and signature, change the motto → preview of the card header → OTP → the next card prints them', async () => {
  await studio(); await page.click('[data-act="rc-tab"][data-t="setup"]'); await idle();
  await page.setInputFiles('input[data-rc="logo"]', FX + 'logo.png'); await page.waitForSelector('.rc-blogo img');
  await page.setInputFiles('input[data-rc="signature"]', FX + 'signature.png'); await page.waitForSelector('.rc-bsig img');
  await page.fill('input[data-rc="bmotto"]', 'Knowledge and Character'); await page.locator('input[data-rc="bmotto"]').dispatchEvent('input');
  await shot('20-branding-form');
  await page.click('[data-act="rc-brand"]'); await idle(); await tap('.result [data-act="plan-ok"]');
  const r = await page.textContent('.result'); assert.match(r, /Motto[\s\S]*Learning with Integrity[\s\S]*Knowledge and Character/); assert.ok(await page.locator('.result .rc-blogo img').count());
  await page.fill('#otp', '555123'); await page.fill('#reason', 'New school logo');
  await shot('21-branding-preview'); await tap('[data-act="approve"]');
  assert.match(await page.textContent('.result'), /Updated: /);
  await studio(); await page.click('[data-act="rc-tab"][data-t="results"]'); await idle();
  await page.locator('.rc-bs tr', { hasText: 'Tobi Adeyemi' }).click();
  const html = await page.locator('.modal iframe').getAttribute('srcdoc');
  assert.match(html, /KNOWLEDGE AND CHARACTER/i); assert.match(html, /class="logo" src="data:image\/png/);
  await closeModal();
});

test('RC13 Photo: click a pupil\'s initials, choose a picture → preview now → new → saved and printed', async () => {
  await studio(); await page.click('[data-act="rc-tab"][data-t="remarks"]'); await idle();
  await page.setInputFiles('input[data-rc="photo"][data-s="BH93168"]', FX + 'photo.jpg'); await idle();
  await tap('.result [data-act="plan-ok"]');
  assert.ok(await page.locator('.result img.rc-photo').count()); await shot('22-photo-preview');
  await tap('[data-act="approve"]'); assert.match(await page.textContent('.result'), /Photo set for Tobi Adeyemi/);
});

test('RC14 Parent portal: the parent sees only published cards for her own child and can open each one', async () => {
  await as('ngparent'); await say("Show my child's report card");
  const r = await page.textContent('.result'); assert.match(r, /First Term 2025\/2026[\s\S]*Second Term 2025\/2026[\s\S]*Third Term 2025\/2026/);
  parentCode = (await page.locator('.result td.mono').first().textContent()).trim();
  await shot('23-parent-portal');
  await page.locator('.result [data-act="rcout"]').last().click();
  const card = await modalText(); assert.match(card, /Verification code [0-9A-F]{4}-/); assert.doesNotMatch(card, /DRAFT/);
  await shot('24-parent-card'); await closeModal();
  await say('Show the KG 1 third term broadsheet');
  assert.match(await page.locator('.conv .msg').last().textContent(), /Not allowed|can't|cannot|outside/i);
});

test('RC15 Anyone can verify a printed card: genuine code → pupil and result; unknown code → not recognised; public page works without sign-in', async () => {
  await as('visitor'); await page.click('[data-v="verify"]');
  await page.fill('#vcode', parentCode); await page.click('form[data-form="verify"] .btn'); await page.waitForSelector('.page .banner');
  assert.match(await page.textContent('.page'), /Genuine[\s\S]*Tobi Adeyemi[\s\S]*KG 1-Gold[\s\S]*First Term 2025\/2026/);
  await shot('25-verify');
  await page.fill('#vcode', '0000-0000-0001'); await page.click('form[data-form="verify"] .btn'); await page.waitForFunction(() => /Not recognised/.test(document.querySelector('.page').textContent));
  await page.goto(base + 'verify.html?code=' + parentCode); await page.waitForSelector('.res');
  assert.match(await page.textContent('.res'), /Genuine[\s\S]*Tobi Adeyemi/);
  await shot('26-verify-public');
  assert.deepEqual(errors, []);
});
