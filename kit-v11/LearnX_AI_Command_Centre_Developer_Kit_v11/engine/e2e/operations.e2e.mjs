// Edition 9 browser journeys for the operational commands (OP01–OP07). Screenshots → e2e/screens/op-*.png
// These journeys exercise the OTP / authenticator path; Edition 10's default (typed confirmation) is covered in edition10.e2e.mjs.
process.env.LEARNX_STEP_UP = 'AUTHENTICATOR';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { createServer } from '../src/server.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = new URL('./screens/', import.meta.url).pathname; mkdirSync(SHOTS, { recursive: true });
let server, browser, page, base; const errors = [];
const idle = () => page.waitForFunction(() => !document.querySelector('.typing'));
const shot = async n => { await page.waitForTimeout(150); await page.screenshot({ path: SHOTS + 'op-' + n + '.png', style: '.toast{display:none!important}' }); };
const say = async t => { await page.fill('#say', t); await page.press('#say', 'Enter'); await idle(); };
const tap = async sel => { await page.locator(sel).last().click(); await idle(); };
const as = async key => { await page.goto(base + '?as=' + key); await page.waitForSelector('.conv .msg'); await idle(); };
const modal = async () => { await page.waitForSelector('.modal iframe'); return page.locator('.modal iframe').getAttribute('srcdoc'); };

before(async () => {
  server = createServer(); await new Promise(r => server.listen(0, r)); base = `http://localhost:${server.address().port}/`;
  browser = await chromium.launch(); page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  page.on('pageerror', e => errors.push(e.message));
});
after(async () => { await browser?.close(); server?.close(); });

test('OP01 Office: absentees today, then "inform their parents" with consent shown, approve → sent', async () => {
  await as('office'); await say('Absent students today');
  assert.match(await page.textContent('.result'), /Absent today/); assert.match(await page.textContent('.result'), /\d+ students/); await shot('01-absentees');
  await say("Inform parents of today's absentees"); await tap('.msg [data-act="plan-ok"]');
  assert.match(await page.textContent('.result'), /Absence message[\s\S]*Sample/); await shot('02-absence-preview');
  await tap('[data-act="approve"]'); assert.match(await page.textContent('.result'), /parents informed/);
});

test('OP02 Substitutes for an absent teacher: period-by-period plan from the timetable', async () => {
  await say('Arrange substitutes for Mr Rao today'); await tap('.msg [data-act="plan-ok"]');
  assert.match(await page.textContent('.result'), /Substitutes for Mr Rao[\s\S]*period[\s\S]*substitute/i); await shot('03-substitutes');
  await tap('[data-act="approve"]'); assert.match(await page.textContent('.result'), /Done/);
});

test('OP03 Hall tickets: preview flags missing photos and dues; after approval, print 2 per page', async () => {
  await say('Hall tickets for class 10'); await tap('.msg [data-act="plan-ok"]');
  assert.match(await page.textContent('.result'), /without a photo/); await shot('04-hall-tickets-preview');
  await tap('[data-act="approve"]'); await page.click('.banner [data-act="out"][data-f="html"]');
  assert.match(await modal(), /HALL TICKET/); await shot('05-hall-tickets-print'); await page.click('.modal [data-act="close"]');
});

test('OP04 Exam on a holiday is refused with the reason; the plan cannot be approved', async () => {
  await say('Schedule a unit test in science for class 9 on 21 November'); await tap('.msg [data-act="plan-ok"]');
  assert.match(await page.textContent('.result'), /holiday \(Kanakadasa Jayanti\)/); assert.ok(await page.locator('[data-act="approve"]').isDisabled());
  await shot('06-exam-holiday'); await tap('[data-act="cancel"]');
});

test('OP05 Certificate: draft text in the preview, numbered and printable once approved', async () => {
  await say('Bonafide certificate for Aarav Sharma for a passport application'); await tap('.msg [data-act="plan-ok"]');
  assert.match(await page.textContent('.result'), /bonafide student of this school/); await tap('[data-act="approve"]');
  await page.click('.banner [data-act="out"][data-f="html"]'); assert.match(await modal(), /BNR\/CERT\/2026-27\/\d{4}/); await shot('07-certificate'); await page.click('.modal [data-act="close"]');
});

test('OP06 Accountant asks for a concession; the Principal approves it from her inbox with OTP', async () => {
  await as('priya'); await say('10% sibling concession for Aarav Sharma because sibling in class 5'); await tap('.msg [data-act="plan-ok"]');
  assert.match(await page.textContent('.result'), /Sibling concession[\s\S]*₹/); await tap('[data-act="approve"]');
  assert.match(await page.textContent('.result'), /Waiting for Dr\. Kavitha Menon/); await shot('08-concession-waiting');
  await as('principal'); await page.click('.nav[data-v="inbox"]'); await page.waitForSelector('[data-act="decide"]');
  assert.match(await page.textContent('.page'), /Sibling concession · Aarav Sharma/); await shot('09-principal-inbox');
  await page.fill('input[id^="otp-"]', '111222'); await page.click('[data-act="decide"][data-d="APPROVE"]'); await idle();
  assert.match(await page.textContent('.result'), /concession applied/);
});

test('OP07 Principal: student 360 and subject analysis answer at once', async () => {
  await page.click('.nav[data-v="canvas"]'); await say('Everything about Aarav Sharma');
  assert.match(await page.textContent('.result'), /Attendance this term[\s\S]*Fees due[\s\S]*Transport/); await shot('10-student-360');
  await say('Subject performance report for class 9'); assert.match(await page.textContent('.result'), /Weakest/); await shot('11-result-analysis');
  assert.deepEqual(errors, []);
});
