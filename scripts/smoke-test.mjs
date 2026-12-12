// End-to-end smoke test against a running LearnX deployment.
//   node scripts/smoke-test.mjs                       → http://localhost:3000
//   node scripts/smoke-test.mjs https://your-app.example.com
// Checks the page shell, API readiness, sign-in and a set of core module endpoints
// (all through the public origin, exactly like the browser does).
const BASE = (process.argv[2] || process.env.SMOKE_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const EMAIL = process.env.SMOKE_EMAIL || "admin@silveroak.edu.in";
const PASSWORD = process.env.SMOKE_PASSWORD || "demo123";

let failures = 0;
const check = (ok, label, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${extra ? `  — ${extra}` : ""}`);
  if (!ok) failures++;
};
const req = async (path, init = {}) => {
  const res = await fetch(BASE + path, { ...init, signal: AbortSignal.timeout(90_000) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, text, json };
};

console.log(`LearnX smoke test → ${BASE}`);

// 1) readiness (also warms the in-process API on a cold start)
let boot;
for (let i = 0; i < 60; i++) { // up to ~3 min: covers a container cold start
  try { boot = await req("/api/boot"); if (boot.status === 200) break; } catch { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 3000));
}
check(boot?.status === 200 && boot.json?.api === true, "GET /api/boot — Express API ready", boot ? `status ${boot.status}` : "no response");

// 2) page shell
const home = await req("/");
check(home.status === 200 && /<html/i.test(home.text), "GET / — app shell renders", `status ${home.status}`);

// 3) health through the proxy (both proxy shapes the client uses)
const h1 = await req("/api/health?XTransformPort=3001");
check(h1.json?.ok === true, "GET /api/health?XTransformPort=3001");
const h2 = await req("/api/health");
check(h2.json?.ok === true, "GET /api/health (implicit routing)");

// 4) sign in
const login = await req("/api/auth/login?XTransformPort=3001", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
});
const token = login.json?.token;
check(!!token, `POST /api/auth/login as ${EMAIL}`, `status ${login.status}`);

// 5) core modules (auth required)
const auth = { headers: { authorization: `Bearer ${token}` } };
for (const path of [
  "/api/auth/me",
  "/api/dashboard",
  "/api/students?limit=5",
  "/api/staff/hrms",
  "/api/v1/cc/kit/tools",
]) {
  const r = await req(path, auth);
  check(r.status === 200 && r.json?.ok !== false, `GET ${path}`, `status ${r.status}`);
}

// 6) every demo role can sign in and open its dashboard
for (const email of [
  "admin@silveroak.edu.in",
  "principal@silveroak.edu.in",
  "registrar@silveroak.edu.in",
  "accounts@silveroak.edu.in",
  "hod.science@silveroak.edu.in",
]) {
  const r = await req("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  const t = r.json?.token;
  const me = t ? await req("/api/auth/me", { headers: { authorization: `Bearer ${t}` } }) : null;
  const dash = t ? await req("/api/dashboard", { headers: { authorization: `Bearer ${t}` } }) : null;
  check(!!t && me?.status === 200 && dash?.status === 200, `role sign-in + dashboard: ${email}`,
    `login ${r.status}, me ${me?.status ?? "-"}, dashboard ${dash?.status ?? "-"}`);
}

// 7) an analytics/report endpoint (Python service, or the Express mirror when absent)
const rep = await req("/api/reports/board-pack?XTransformPort=8000", auth);
check(rep.status < 500, "GET /api/reports/board-pack (analytics or Express mirror)", `status ${rep.status}`);

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
