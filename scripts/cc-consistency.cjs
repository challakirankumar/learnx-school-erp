// AI Command Centre consistency check: node scripts/cc-consistency.cjs <app URL>  (needs Playwright)
// Ask the Command Centre about every class and the headline money figures; compare with the app's own APIs.
const { chromium } = require("playwright");
const BASE = process.argv[2];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs=[]; p.on("pageerror", e => errs.push(e.message));
  await p.goto(BASE + "/login", { waitUntil: "networkidle" });
  await p.fill('input[autocomplete="username"]', "admin@silveroak.edu.in"); await p.fill('input[type="password"]', "demo123");
  await p.click('button[type="submit"]'); await p.waitForTimeout(5000);
  const api = async (u) => p.evaluate(async (u) => { const t = localStorage.getItem("learnx_token"); const r = await fetch(u, { headers: { Authorization: "Bearer " + t } }); return r.json(); }, u);
  let sections = null;   // retried: a server that is just restarting answers with an error for a moment
  for (let i = 0; i < 20 && !Array.isArray(sections); i++) { const secs = await api("/api/academics/sections").catch(() => ({})); sections = secs.sections ?? secs.data?.sections; if (!Array.isArray(sections)) await p.waitForTimeout(5000); }
  const dash = (await api("/api/dashboard")).metrics;
  await p.locator("aside").getByText("AI Center", { exact: true }).click(); await p.waitForTimeout(2500);
  await p.locator("#lx-main").getByText("AI Command Centre", { exact: true }).first().click(); await p.waitForTimeout(5000);
  await p.keyboard.press("Escape");
  const ask = async (q) => { const n = await p.locator('.lxcc .card').count(); await p.fill(".lxcc textarea", q); await p.click(".lxcc .send");
    await p.waitForFunction((n) => document.querySelectorAll('.lxcc .card').length > n && !document.querySelector('.lxcc .typing'), n, { timeout: 30000 });
    return p.evaluate(() => { const c = [...document.querySelectorAll('.lxcc .card')].pop(); return { h: c.querySelector('h3')?.innerText, hl: c.querySelector('.hl')?.innerText ?? '', sum: c.querySelector('.sum')?.innerText ?? '', tiles: [...c.querySelectorAll('.tile')].map(t => t.innerText.replace(/\n/g, ': ')) }; }); };
  let bad = 0, n = 0;
  for (const s of sections) {
    const g = String(s.grade).replace(/^Grade /, '');
    const q = /^\d+$/.test(g) ? `how many students in grade ${g} section ${s.name}` : `how many students in ${g} ${s.name}`;
    const r = await ask(q); const got = Number((r.hl.match(/[\d,]+/) || ['-1'])[0].replace(/,/g, ''));
    const want = s.students ?? s.strength ?? s.student_count; n++;
    if (got !== want) { bad++; console.log(`MISMATCH ${s.grade}-${s.name}: app ${want}, Command Centre ${got} (${r.h} · ${r.hl})`); }
  }
  console.log(`classes: ${n - bad}/${n} match`);
  const num = (x) => Number(String(x).replace(/[^\d.]/g, ''));
  const out = await ask("who owes fees"); console.log(`outstanding: app ₹${Math.round(dash.outstandingFees)} · CC ${out.hl}`);
  const col = await ask("fees collected this month"); console.log(`collected this month: app ₹${dash.collectedMtd} · CC ${col.hl}`);
  const tot = await ask("how many students"); console.log(`enrolled: app ${dash.enrolledStudents} · CC ${tot.hl}`);
  const exp = await ask("expenses this month"); console.log(`expenses this month: CC ${exp.hl} (${exp.sum.slice(0, 120)})`);
  const stf = await ask("how many staff"); console.log(`staff: CC ${stf.hl} ${stf.h}`);
  console.log("errors", errs); await b.close();
})();
