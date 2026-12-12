// Records the Edition 12 practical demonstration: Academics → Nigerian schools, from school structure to published
// end-of-session report cards. Output: e2e/screens/learnx-nigeria-report-cards-demo.webm (convert to MP4 with ffmpeg).
// Run: node e2e/demo-video.mjs
import { createRequire } from 'node:module';
import { mkdirSync, renameSync, readdirSync } from 'node:fs';
import { createServer } from '../src/server.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const OUT = new URL('./screens/video/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
const server = createServer(); await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: OUT, size: { width: 1280, height: 800 } } });
const p = await ctx.newPage();
const wait = ms => p.waitForTimeout(ms);
const idle = () => p.waitForFunction(() => !document.querySelector('.typing'));

// Overlay: a caption bar, a step counter and a visible pointer (videos do not show the mouse).
const overlay = () => p.evaluate(() => {
  if (document.getElementById('demo-cap')) return;
  const st = document.createElement('style'); st.textContent = `#demo-cap{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);max-width:1080px;background:rgba(15,30,69,.94);color:#fff;font:600 17px/1.4 Inter,system-ui,sans-serif;padding:12px 18px 12px 14px;border-radius:12px;z-index:99999;box-shadow:0 10px 30px rgba(0,0,0,.3);display:flex;gap:12px;align-items:center;transition:opacity .3s}
  #demo-cap b{background:#12A834;border-radius:8px;padding:3px 9px;font-size:13px;white-space:nowrap} #demo-cap.hide{opacity:0}
  #demo-ptr{position:fixed;left:640px;top:400px;width:22px;height:22px;border-radius:50%;background:rgba(232,131,58,.55);border:2px solid #E8833A;z-index:99998;pointer-events:none;transition:left .45s ease,top .45s ease,transform .15s;transform:translate(-50%,-50%)}
  #demo-ptr.down{transform:translate(-50%,-50%) scale(.7)}
  #demo-title{position:fixed;inset:0;background:linear-gradient(135deg,#0F1E45,#12A834);color:#fff;z-index:100000;display:grid;place-content:center;text-align:center;font-family:Inter,system-ui,sans-serif;gap:14px;padding:40px}
  #demo-title h1{font:800 40px/1.15 "Plus Jakarta Sans",Inter,sans-serif;margin:0} #demo-title p{font-size:19px;margin:0;opacity:.92;max-width:900px} #demo-title small{font-size:14px;opacity:.8}`;
  document.head.appendChild(st);
  const c = document.createElement('div'); c.id = 'demo-cap'; c.className = 'hide'; document.body.appendChild(c);
  const d = document.createElement('div'); d.id = 'demo-ptr'; document.body.appendChild(d);
});
const cap = async (step, text) => { await overlay(); await p.evaluate(([s, t]) => { const c = document.getElementById('demo-cap'); c.innerHTML = (s ? `<b>${s}</b>` : '') + `<span>${t}</span>`; c.className = ''; }, [step, text]); };
const title = (h, sub, small) => p.evaluate(([h, s, m]) => { const t = document.createElement('div'); t.id = 'demo-title'; t.innerHTML = `<h1>${h}</h1><p>${s}</p><small>${m}</small>`; document.body.appendChild(t); }, [h, sub, small]);
const untitle = () => p.evaluate(() => document.getElementById('demo-title')?.remove());
async function point(loc) { const el = typeof loc === 'string' ? p.locator(loc).first() : loc; await el.scrollIntoViewIfNeeded(); const b = await el.boundingBox(); if (b) { await p.evaluate(([x, y]) => { const d = document.getElementById('demo-ptr'); d.style.left = x + 'px'; d.style.top = y + 'px'; }, [b.x + b.width / 2, b.y + b.height / 2]); await wait(550); } return el; }
async function click(loc, after = 700) { const el = await point(loc); await p.evaluate(() => document.getElementById('demo-ptr').classList.add('down')); await el.click(); await wait(150); await p.evaluate(() => document.getElementById('demo-ptr')?.classList.remove('down')); await wait(after); }
async function type(sel, text, delay = 32) { await click(sel, 200); await p.locator(sel).fill(''); await p.locator(sel).pressSequentially(text, { delay }); }
async function say(text, step, caption) { if (caption) await cap(step, caption); if (!(await p.locator('#say').count())) await click('.side .nav.sub[data-v="canvas"]', 800); await type('#say', text, 28); await wait(300); await p.press('#say', 'Enter'); await idle(); await wait(1600); }
async function approveFlow(note) {
  await click(p.locator('.cm [data-act="plan-ok"]').last(), 400); await idle(); await p.waitForSelector('.doc'); await wait(2600);
  if (note) await cap(...note);
  const work = p.locator('.work .scroll').first(); for (let i = 0; i < 3; i++) { await work.evaluate(el => el.scrollBy({ top: 260, behavior: 'smooth' })).catch(() => {}); await wait(900); }
  if (await p.locator('#confirm').count()) { await click('#confirm', 300); await type('#reason', 'End of session results', 20); }
  await click('[data-act="approve"]', 400); await idle(); await wait(2200);
}
const scrollPage = async (n = 3, dy = 300, ms = 1100) => { for (let i = 0; i < n; i++) { await p.mouse.wheel(0, dy); await wait(ms); } };

await p.goto(base + '?as=nghead'); await p.waitForSelector('#say'); await overlay();
await title('LearnX · Academics → Nigerian schools', 'How to set up a school, configure report cards, enter scores and generate termly and cumulative end-of-session report cards — with a preview before anything is saved.', 'Demonstration · Bright Heritage Nursery &amp; Primary School (fictional demo school) · LearnX AI Command Centre, Edition 12');
await wait(4200); await untitle();

await cap('1 · Academics', 'Academics now has its own section for Nigerian schools: Early Childhood, Primary 1–6, JSS 1–3 and SSS 1–3.');
await click('.side [data-v="academics"]', 1200); await p.waitForSelector('.ac-stage'); await wait(2200);
await cap('1 · Academics', 'One session, three terms, a report card each term — each term can be term-only or cumulative.'); await scrollPage(2, 320, 1600);
await cap('1 · Academics', 'Everything can be done on screen, or by simply saying it to the Command Centre.'); await scrollPage(2, 320, 1400);

await p.mouse.wheel(0, -3000); await wait(600);
await cap('2 · Structure', 'School structure: levels, classes and arms. Let us open a new arm, Primary 4-A, with its class teacher and pupils.');
await click('.ac-tabs [data-t="structure"]', 900);
await click(p.locator('.ac-crow', { hasText: 'Primary 4' }).locator('[data-act="ac-form"]'), 600);
await type('#ac-arm-teacher', 'Mrs. Ngozi Eze'); await type('#ac-arm-students', 'Ada Obi\nMusa Bello\nTunde Ade\nZainab Yusuf', 26); await wait(700);
await click('form[data-form="ac-arm"] button.btn.p', 300); await idle(); await wait(1500);
await cap('2 · Structure', 'Nothing is saved yet. The plan, then a full preview: pupils, the level’s default subjects, the report card format.');
await approveFlow(['2 · Structure', 'Approved: Primary 4-A is created, verified and filed with proof.']);

await cap('3 · Term dates', 'Term dates print on every card: “Days school opened” and “Next term begins”. Say it in plain words.');
await say('second term 2026/2027 begins 4 January 2027 and ends 1 April 2027, 60 days, next term begins 26 April 2027');
await approveFlow(['3 · Term dates', 'The preview shows what changes and checks the dates make sense.']);

await cap('4 · Formats', 'Report card formats: the three sample cards from Nigeria are reproduced exactly — 69.40 B3, 75.00 A1, 73.87 B2.');
await click('.side [data-v="academics"]', 600); await click('.ac-tabs [data-t="formats"]', 1400); await scrollPage(2, 330, 1500);
await cap('4 · Formats', 'Preview any format with a real pupil before choosing it. Here: the Third Term cumulative end-of-session report.');
await click(p.locator('.ac-fmt', { hasText: 'cumulative end-of-session' }).locator('[data-act="ac-sample"]'), 1200); await p.waitForSelector('.modal iframe'); await wait(1500);
await p.locator('.modal iframe').evaluate(f => f.contentWindow.scrollBy({ top: 420, behavior: 'smooth' })).catch(() => {}); await wait(2600);
await click('.modal [data-act="close"]', 600);
await cap('4 · Formats', 'Choose per class and per term. Example: make JSS 1-A’s Second Term cumulative (First + Second Term averaged).');
await say('make JSS 1-A second term cumulative');
await approveFlow(['4 · Formats', 'The preview compares the set-up now and after. Approve, and the next cards use it.']);

await cap('5 · Scores', 'Enter scores on the score sheet, paste from Excel — or say them. Out-of-range scores are flagged before saving.');
await say('enter JSS 1-A first term mathematics exam scores: Abdullahi Yakubu 44, Blessing Okafor 51, Chiamaka Nnadi 38');
await approveFlow(['5 · Scores', 'Each score is checked against the component maximum (Exam out of 60).']);

await cap('6 · Termly report', 'An individual termly report: Tobi Adeyemi’s First Term card, exactly like sample card 1.');
await say("show Tobi Adeyemi's first term result"); await wait(800);
const prev = p.locator('[data-act="rcout"][data-f="reportcards"]').first(); if (await prev.count()) { await click(prev, 1200); await p.waitForSelector('.modal iframe'); await wait(3500); await click('.modal [data-act="close"]', 500); }

await cap('7 · End of session', 'The cumulative end-of-session report for the whole class: checked, previewed, approved, then printed.');
await say('generate third term cumulative report cards for KG 1');
await approveFlow(['7 · End of session', 'The preview shows all 25 cards, the class average and any problems before they are final.']);
const pa = p.locator('.work [data-act="rcout"][data-f="reportcards"], .conv [data-act="rcout"][data-f="reportcards"]').first();
if (await pa.count()) { await cap('7 · End of session', 'Print all cards — or save them as PDF. Each card carries a verification code.'); await click(pa, 1200); await p.waitForSelector('.modal iframe'); await wait(2500); await p.locator('.modal iframe').evaluate(f => f.contentWindow.scrollBy({ top: 600, behavior: 'smooth' })).catch(() => {}); await wait(2500); await click('.modal [data-act="close"]', 500); }

await cap('8 · Publish', 'Publish to parents: they see the cards in the parent portal; anyone can verify a printed card.');
await say('publish KG 1 third term report cards');
await approveFlow(['8 · Publish', 'Published — with proof of who approved it and when.']);

await cap('', 'Every step can be typed, spoken or clicked — and works for any role the school allows. Nothing is saved without a preview and approval.'); await wait(3500);
await title('LearnX · Academics → Nigerian schools', 'Structure · term calendar · formats · scores · termly and end-of-session report cards · publish and verify', 'All data in this demonstration is fictional.');
await wait(3500);
await ctx.close(); await browser.close(); server.close();
const f = readdirSync(OUT).filter(x => x.endsWith('.webm')).map(x => OUT + x).sort().at(-1);
renameSync(f, OUT + 'learnx-nigeria-report-cards-demo.webm'); console.log(OUT + 'learnx-nigeria-report-cards-demo.webm');
process.exit(0);
