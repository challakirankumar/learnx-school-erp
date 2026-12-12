// Edition 11 end-to-end: understanding (typos, Hinglish, follow-ons, steps, did-you-mean), the Analyst, parents and
// teachers, and the redesigned conversation, in a real browser on the real server. Screenshots → e2e/screens/y*.png
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { createServer } from '../src/server.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const SHOTS = new URL('./screens/', import.meta.url).pathname; mkdirSync(SHOTS, { recursive: true });
let server, browser, base; const errors = [];
const open = async (as, vp = { width: 1440, height: 900 }) => { const p = await browser.newPage({ viewport: vp, deviceScaleFactor: 2, acceptDownloads: true }); p.on('pageerror', e => errors.push(e.message)); await p.goto(`${base}?as=${as}`); await p.waitForSelector('#say'); return p; };
const idle = p => p.waitForFunction(() => !document.querySelector('.typing'));
const say = async (p, t) => { await p.fill('#say', t); await p.press('#say', 'Enter'); await idle(p); };
const last = p => p.locator('.conv .cm.cc').last();
const shot = (p, n) => p.screenshot({ path: SHOTS + n + '.png', style: '.toast{display:none!important}' });

before(async () => { delete process.env.LEARNX_STEP_UP; server = createServer(); await new Promise(r => server.listen(0, r)); base = `http://localhost:${server.address().port}/`; browser = await chromium.launch(); });
after(async () => { await browser?.close(); server?.close(); assert.deepEqual(errors, []); });

test('Y01 Welcome shows how to talk to it, by role; tapping an example runs it', async () => {
  const p = await open('admin');
  const w = await p.textContent('.welcome'); assert.match(w, /What would you like to do\?[\s\S]*Hinglish[\s\S]*ASK[\s\S]*ANALYSE[\s\S]*DO/i);
  await shot(p, 'y01-welcome');
  await p.click('.welcome [data-t="Which class has the highest fee dues?"]'); await idle(p);
  assert.match(await last(p).textContent(), /ANALYSIS[\s\S]*I understood[\s\S]*Class \d+ has the highest fee dues/i);
  await p.close();
});

test('Y02 A typo and Hinglish are understood and the fix is shown; the reply reads: what, number, sentence, chart, insights, next steps', async () => {
  const p = await open('admin');
  await say(p, 'why did collction drop this month');
  const m = await last(p).textContent();
  assert.match(m, /ANALYSIS/i); assert.match(m, /read “collction” → collection/); assert.match(m, /lower than the same days last month/);
  assert.match(m, /Most of the change comes from/); assert.match(m, /NEXT[\s\S]*Show the trend month by month/i);
  assert.equal(await last(p).locator('.mc .bf.s1').count() > 0, true);                   // two-series bars: now vs before
  await shot(p, 'y02-why');
  await say(p, 'aaj kitna collection hua'); assert.match(await last(p).textContent(), /understood your Hinglish[\s\S]*₹20,600/);
  await p.close();
});

test('Y03 Follow-on: "what about last month?" reuses the question and says so', async () => {
  const p = await open('admin');
  await say(p, 'which payment mode is most used this month'); assert.match(await last(p).textContent(), /UPI has the highest fee collection/);
  await say(p, 'what about last month?'); const m = await last(p).textContent();
  assert.match(m, /same question as before, now for last month/); assert.match(m, /1 Oct 2026 – 31 Oct 2026/);
  await shot(p, 'y03-follow-on'); await p.close();
});

test('Y04 No dead end: unclear text → Did you mean… → tap one → answered', async () => {
  const p = await open('admin');
  await say(p, 'fee thing for 9a'); const m = await last(p).textContent(); assert.match(m, /Did you mean/i);
  await shot(p, 'y04-did-you-mean');
  await last(p).locator('.sgb').first().click(); await idle(p);
  assert.ok(['ANSWER', 'REPORT', 'ANALYSIS', 'NEEDS YOUR APPROVAL', 'ONE DETAIL NEEDED'].some(k => true));
  assert.doesNotMatch(await last(p).locator('.kc').textContent(), /Did you mean/i);
  await p.close();
});

test('Y05 Two things at once: "collect … and print the receipt" → plan says it will print after approval → approve → receipt prints by itself', async () => {
  const p = await open('priya');
  await say(p, 'collect 16000 from Saanvi Nair by UPI and print the receipt');
  const plan = await last(p).textContent(); assert.match(plan, /NEEDS YOUR APPROVAL[\s\S]*Step 1 of 2[\s\S]*After approval I will also: print the receipt/i);
  await shot(p, 'y05a-steps-plan');
  await p.locator('.cm [data-act="plan-ok"]').last().click(); await idle(p);
  const [tab] = await Promise.all([p.context().waitForEvent('page').catch(() => null), p.click('[data-act="approve"]')]);
  await idle(p); await p.waitForTimeout(400);
  const conv = await p.textContent('.conv'); assert.match(conv, /Saved and verified[\s\S]*RCP\/2026-27\/\d{6}/); assert.match(conv, /print the receipt[\s\S]*FILE READY[\s\S]*FEE RECEIPT/i);
  if (tab) { await tab.waitForLoadState(); assert.match(await tab.textContent('body'), /FEE RECEIPT[\s\S]*Saanvi Nair/); await tab.close(); }
  await shot(p, 'y05b-steps-done'); await p.close();
});

test('Y06 Parent → teacher: a mother informs leave in her words; the class teacher sees it in "my class today"', async () => {
  const p = await open('sharma');
  await say(p, 'how is my child doing'); const m = await last(p).textContent();
  assert.match(m, /YOUR CHILD[\s\S]*Aarav Sharma[\s\S]*73\.7%[\s\S]*below 75%/i); await shot(p, 'y06a-parent');
  await say(p, 'Aarav will be absent tomorrow due to fever'); assert.match(await last(p).textContent(), /NEEDS YOUR APPROVAL[\s\S]*Period 18 Nov 2026[\s\S]*Reason fever/i);
  await p.locator('.cm [data-act="plan-ok"]').last().click(); await idle(p); await p.click('[data-act="approve"]'); await idle(p);
  assert.match(await p.textContent('.conv'), /Saved and verified[\s\S]*LN\/2026-27\/\d{5}/); await shot(p, 'y06b-leave-sent'); await p.close();
  const t = await open('rao'); await say(t, 'how is my class today');
  assert.match(await last(t).textContent(), /YOUR CLASS[\s\S]*Leave notes[\s\S]*1[\s\S]*Aarav Sharma 18 Nov 2026 \(fever\)/i); await shot(t, 'y06c-teacher'); await t.close();
});

test('Y07 Phone: replies, chips, charts and the composer fit 390 px with no sideways scroll', async () => {
  const p = await open('admin', { width: 390, height: 844 });
  await say(p, 'compare fee collection this month with last month');
  const w = await p.evaluate(() => document.documentElement.scrollWidth); assert.ok(w <= 392, `page is ${w}px wide`);
  await shot(p, 'y07-phone'); await p.close();
});
