// End-to-end: drives the Command Canvas in a real browser against the real API server, through every journey.
// Run: npm run e2e   (needs Playwright + Chromium; screenshots → e2e/screens/)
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
const shot = n => page.screenshot({ path: SHOTS + n + '.png', style: '.toast{display:none!important}' });
const say = async t => { await page.fill('#say', t); await page.press('#say', 'Enter'); await page.waitForFunction(() => !document.querySelector('.typing')); };
const tap = async sel => { await page.locator(sel).last().click(); await page.waitForFunction(() => !document.querySelector('.typing')); };
const lastMsg = () => page.locator('.conv .msg').last();

before(async () => {
  server = createServer(); await new Promise(r => server.listen(0, r)); base = `http://localhost:${server.address().port}/`;
  browser = await chromium.launch(); page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base); await page.waitForSelector('.tile');
});
after(async () => { await browser?.close(); server?.close(); });

test('E01 Super Admin signs in: greeting, full access, copilot briefing with live numbers', async () => {
  assert.match(await page.textContent('.conv .msg'), /full access/);
  assert.match(await page.textContent('.result'), /₹3,42,750/);
  await shot('01-briefing');
});

test('E02 Ask: "How much did we collect yesterday?" → instant answer, by campus, lineage, no approval', async () => {
  await say('How much did we collect yesterday?');
  assert.match(await page.textContent('.result'), /₹3,42,750[\s\S]*BNR Main[\s\S]*₹2,35,750[\s\S]*BNR North[\s\S]*₹1,07,000/);
  assert.match(await page.textContent('.result'), /no approval needed/);
  await shot('02-answer');
});

test('E03 Approve: the recording\'s failing command now completes (reason asked, did-you-mean, OTP, verified)', async () => {
  await page.selectOption('#campus', 'main');
  await say('Change voucher 58 amount to 2550');
  assert.match(await lastMsg().textContent(), /reason/i);
  await say('pump bill was 2550');
  assert.match(await page.textContent('.conv'), /couldn't find expense 58[\s\S]*Nothing was written/);
  await shot('03-did-you-mean');
  await tap('.opt[data-v="V/2026-27/000057"]');
  await tap('.msg [data-act="plan-ok"]');
  assert.match(await page.textContent('.result'), /Current amount[\s\S]*₹2,500[\s\S]*Amount[\s\S]*₹2,550/);
  await page.fill('#otp', '482910'); await page.fill('#reason', 'Pump bill was ₹2,550');
  await shot('04-preview-otp');
  await tap('[data-act="approve"]');
  assert.match(await page.textContent('.result'), /Done · V\/2026-27\/000057 R2/);
  await page.click('[data-act="ws-tab"][data-t="steps"]'); assert.match(await page.textContent('.result'), /Verified/); await page.click('[data-act="ws-tab"][data-t="preview"]');   // Edition 10: steps are a workspace tab
  await shot('05-done');
  await page.selectOption('#campus', 'ALL');
});

test('E04 Context: "Pending fees class 8" then "Send them reminders on WhatsApp" → 29 recipients, 3 excluded', async () => {
  await say('Pending fees class 8');
  await say('Send them reminders on WhatsApp');
  await tap('.msg [data-act="plan-ok"]');
  assert.match(await page.textContent('.result'), /29 parents[\s\S]*3 \(no consent\)/);
  await shot('06-message');
  await tap('[data-act="cancel"]');
});

test('E05 Create: bilingual circular → edit by text → OTP → published to 1,186 families with provenance', async () => {
  await say('Annual Day circular for 12 Dec at 4 pm for classes 1 to 10 in English and Kannada');
  await tap('.msg [data-act="plan-ok"]');
  assert.match(await page.textContent('.result'), /ವಾರ್ಷಿಕೋತ್ಸವ/);
  await shot('07-document');
  await page.fill('#editbar', 'make it more formal and reporting time 2:30 pm'); await page.press('#editbar', 'Enter');
  await page.waitForFunction(() => document.querySelector('.ver.on')?.textContent === 'v2');
  assert.match(await page.textContent('.result'), /2:30 pm/);
  await shot('08-document-v2');
  await page.fill('#otp', '482910'); await page.fill('#reason', 'Annual Day 2026');
  await tap('[data-act="approve"]');
  assert.match(await page.textContent('.result'), /BNR\/CIR\/2026-27\/046[\s\S]*1,186 families notified/);
  await tap('.banner [data-act="out"][data-f="html"]');
  await page.waitForSelector('.modal iframe');
  await shot('09-print');
  await tap('.modal [data-act="close"]');
});

test('E06 Report Studio: one sentence → grouped report, totals, parity check, Excel', async () => {
  await say('Fee collection report by campus and mode for yesterday as Excel');
  assert.match(await page.textContent('.result'), /Parity check[\s\S]*equal/);
  await shot('10-report');
});

test('E07 Automate: a plain-language rule with caps and a dry run, enabled with OTP', async () => {
  await say('Every weekday at 10 am remind parents with dues over 10000 on WhatsApp, at most once a week');
  await tap('.msg [data-act="plan-ok"]');
  assert.match(await page.textContent('.result'), /Every weekday at 10:00[\s\S]*Dry run today/);
  await shot('11-automation');
  await page.fill('#otp', '482910'); await page.fill('#reason', 'Dues follow-up');
  await tap('[data-act="approve"]');
  assert.match(await page.textContent('.result'), /enabled/);
});

test('E08 Accountant: missing details asked with options, edit by text, saved, then a correction routed to the Principal', async () => {
  await page.selectOption('#persona', 'priya'); await page.waitForSelector('.tile');
  await say('Add diesel expense 2500 today');
  await shot('12-clarify');
  await tap('.opt[data-v="Ramesh K. (Driver)"]'); await tap('.opt[data-v="UPI"]'); await tap('.opt[data-v="SBI Current"]');
  await tap('.msg [data-act="plan-ok"]');
  await page.fill('#editbar', 'narration diesel for route 3 bus'); await page.press('#editbar', 'Enter');
  await page.waitForFunction(() => document.querySelector('.ver.on')?.textContent === 'v2');
  await shot('13-voucher-v2');
  await tap('[data-act="approve"]');
  assert.match(await page.textContent('.result'), /Done · V\/2026-27\/000059/);
  await say('Change V-57 amount to 2600 reason revised bill');
  assert.match(await lastMsg().textContent(), /Kavitha Menon/);
  await tap('.msg [data-act="plan-ok"]'); await tap('[data-act="approve"]');
  assert.match(await page.textContent('.result'), /Waiting for Dr. Kavitha Menon/);
  await shot('14-waiting');
});

test('E09 Principal approves from the inbox with OTP; the accountant\'s run completes', async () => {
  await page.selectOption('#persona', 'principal'); await page.waitForSelector('.tile');
  await page.click('.side [data-v="inbox"]'); await page.waitForSelector('[data-act="decide"]');
  await page.fill('.page input[placeholder="OTP"]', '111222');
  await shot('15-inbox');
  await tap('[data-act="decide"][data-d="APPROVE"]');
  assert.match(await page.textContent('.result'), /V\/2026-27\/000057 R/);
});

test('E10 Teacher: attendance in one sentence; asking for finance is refused with who can help', async () => {
  await page.selectOption('#persona', 'rao'); await page.waitForSelector('.tile');
  await say('Mark attendance for 9A, all present except roll 4 and 17');
  await tap('.msg [data-act="plan-ok"]');
  assert.match(await page.textContent('.result'), /28 of 30/);
  await shot('16-attendance');
  await tap('[data-act="approve"]');
  await say('How much did we collect yesterday?');
  assert.match(await lastMsg().textContent(), /Who can/);
  await shot('17-refusal');
});

test('E11 Run history shows every run with intact proof; Command health hides the unconnected command', async () => {
  await page.selectOption('#persona', 'admin'); await page.waitForSelector('.tile');
  await page.click('.side [data-v="history"]'); await page.waitForSelector('.page tbody tr');
  assert.equal(await page.locator('.page .bad-r').count(), 0);
  await shot('18-history');
  await page.click('.side [data-v="health"]'); await page.waitForSelector('.page tbody tr');
  assert.match(await page.textContent('.page'), /get_route_buses[\s\S]*RED · hidden/);
  await shot('19-health');
});

test('E13 Work order: a completed run prints a full A4 record (request, sources, approvals, proof)', async () => {
  await page.click('.side [data-v="history"]'); await page.waitForSelector('.page tbody tr');
  await page.locator('tr[data-act="open-run"]', { hasText: 'Change voucher 58' }).first().click();
  await page.waitForSelector('.banner [data-f="workorder"]'); await tap('.banner [data-f="workorder"]');
  await page.waitForSelector('.modal iframe');
  const html = await page.locator('.modal iframe').getAttribute('srcdoc');
  assert.match(html, /WORK ORDER[\s\S]*Request, as captured[\s\S]*What was understood[\s\S]*Approvals[\s\S]*Verification code/);
  await shot('22-work-order'); await tap('.modal [data-act="close"]');
});

test('E14 Visitor: published fees, enquiry with campus question, phone OTP, enquiry number', async () => {
  await page.selectOption('#persona', 'visitor'); await page.waitForSelector('.result .hero');
  assert.match(await page.textContent('.result'), /How admission works/);
  await say('What are the fees for class 5?');
  assert.match(await page.textContent('.result'), /₹80,000/);
  await say('I want admission for my son Aarav in class 3, I am Neha Sharma, my number is 9876543210');
  await tap('.opt[data-v="main"]'); await tap('.msg [data-act="plan-ok"]');
  assert.match(await page.textContent('.result'), /Admission enquiry[\s\S]*Aarav/);
  await page.fill('#otp', '777777'); await shot('23-visitor-enquiry');
  await tap('[data-act="approve"]');
  assert.match(await page.textContent('.result'), /ENQ-2027-0043/);
});

test('E15 AI agent over MCP: tools for the role, preview, OTP on the LearnX approval page, completed, work order', async () => {
  await page.selectOption('#persona', 'admin'); await page.waitForSelector('.tile');
  await page.click('.side [data-v="agents"]'); await page.waitForSelector('.ag td.mono');
  assert.ok(!(await page.textContent('.ag')).match(/\bapprove\b<\/td>/));
  await page.fill('#ag-req', 'Change V-57 amount to 2650 reason second revision'); await page.press('#ag-req', 'Enter');
  await page.waitForSelector('[data-act="ag-submit"]'); await shot('24-mcp-preview');
  await page.click('[data-act="ag-submit"]'); await page.waitForSelector('#ag-otp');
  await page.fill('#ag-otp', '482910'); await shot('25-mcp-approval');
  await page.click('[data-act="ag-learnx"][data-d="APPROVE"]');
  await page.waitForFunction(() => document.querySelector('.ag-log')?.textContent.includes('COMPLETED'));
  await shot('26-mcp-done');
  await page.locator('[data-act="ag-wo"]').last().click(); await page.waitForSelector('.modal iframe');
  assert.match(await page.locator('.modal iframe').getAttribute('srcdoc'), /AI agent via MCP/);
  await tap('.modal [data-act="close"]');
  await page.click('.side [data-v="history"]'); await page.waitForSelector('.page tbody tr');
  assert.match(await page.textContent('.page tbody tr'), /AI agent \(MCP\)/);
});

test('E16 The LearnX approval page (opened from an AI client or WhatsApp) approves with OTP in a real browser', async () => {
  const r = await fetch(base + 'api/v1/cc/conversations/say', { method: 'POST', headers: { 'content-type': 'application/json', 'x-demo-user': 'priya' }, body: JSON.stringify({ text: 'add diesel expense 700 today paid to the school driver by cash' }) }).then(x => x.json());
  const id = r.cards.find(c => c.type === 'plan').run.id;
  await fetch(base + `api/v1/cc/runs/${id}/plan/approve`, { method: 'POST', headers: { 'x-demo-user': 'priya' } });
  const { token } = await fetch(base + `api/v1/cc/runs/${id}/approval-link`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-demo-user': 'priya' }, body: '{}' }).then(x => x.json());
  const a = await browser.newPage({ viewport: { width: 420, height: 900 }, deviceScaleFactor: 2 });
  await a.goto(base + 'approve?t=' + token); await a.waitForSelector('#otp');
  await a.fill('#otp', '246810'); await a.screenshot({ path: SHOTS + '27-approval-page.png' });
  await a.click('button.go'); await a.waitForSelector('.banner.okb');
  assert.match(await a.textContent('.banner'), /Done[\s\S]*V\/2026-27/); await a.close();
});

test('E12 Phone width (390 px) and dark theme', async () => {
  const m = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await m.goto(base); await m.waitForSelector('.mtabs');
  await m.fill('#say', 'How much did we collect yesterday?'); await m.press('#say', 'Enter');
  await m.waitForFunction(() => !document.querySelector('.typing'));
  await m.click('.mtabs [data-t="result"]');
  const w = await m.evaluate(() => document.documentElement.scrollWidth); assert.ok(w <= 390, 'no horizontal scroll: ' + w);
  await m.screenshot({ path: SHOTS + '20-mobile.png' }); await m.close();
  const d = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark', deviceScaleFactor: 2 });
  await d.goto(base); await d.waitForSelector('.tile'); await d.screenshot({ path: SHOTS + '21-dark.png' }); await d.close();
  assert.deepEqual(errors, []);
});
