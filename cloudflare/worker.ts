/**
 * LearnX School ERP on Cloudflare Workers.
 *
 * The full application (Next.js web app, Express API with the SQLite school
 * database, Python analytics) is one Docker image. This Worker is the public
 * front door at *.workers.dev and runs in one of two modes:
 *
 *   • ORIGIN mode (Workers Free plan) — `LEARNX_ORIGIN` is set (wrangler.jsonc):
 *     every request is forwarded to the LearnX server running on another host,
 *     e.g. a Hugging Face Docker Space. Set the secret `LEARNX_ORIGIN_TOKEN` when
 *     that host is private (sent as `Authorization: Bearer …`).
 *   • CONTAINER mode (Workers Paid plan) — wrangler.containers.jsonc: the image
 *     runs in a Cloudflare Container managed by the `LEARNX` Durable Object.
 *
 * In both modes, a browser that arrives while the server is waking up gets a
 * branded "starting" screen that polls /__learnx/status and opens the app the
 * moment it is ready.
 */
import { Container, getContainer } from "@cloudflare/containers";

const APP_PORT = 3000;
const INSTANCE = "learnx-main";

export class LearnXContainer extends Container<Env> {
  defaultPort = APP_PORT;
  // Stay warm between visits. The container disk is not persistent: when the
  // instance sleeps, the next start restores the bundled demo database.
  sleepAfter = "1h";
  envVars = {
    PORT: String(APP_PORT),
    HOSTNAME: "0.0.0.0",
    LEARNX_DATA_DIR: "/data",
  };

  private lastError: string | null = null;

  /** Current lifecycle status (and the last start-up error), for the warm-up screen. */
  async status(): Promise<{ status: string; error: string | null }> {
    const { status } = await this.getState();
    return { status, error: status === "healthy" ? null : this.lastError };
  }

  /** Start the container (if needed) and wait until the web server listens. */
  async warm(): Promise<string> {
    const state = await this.getState();
    if (state.status !== "healthy") {
      try {
        await this.startAndWaitForPorts(APP_PORT, { portReadyTimeoutMS: 180_000 });
        this.lastError = null;
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : String(err);
        throw err;
      }
    }
    return (await this.getState()).status;
  }
}

interface Env {
  LEARNX: DurableObjectNamespace<LearnXContainer>;
  /** Base URL of the LearnX server (origin mode), e.g. https://owner-learnx.hf.space */
  LEARNX_ORIGIN?: string;
  /** Optional bearer token for a private origin (Worker secret). */
  LEARNX_ORIGIN_TOKEN?: string;
}

type Readiness = { ready: boolean; status: string; error: string | null };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const warmupPage = () =>
  new Response(WARMUP_HTML, {
    status: 503,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "5" },
  });

const wantsPage = (request: Request) =>
  request.method === "GET" && (request.headers.get("accept") || "").includes("text/html");

/* ------------------------------ origin mode ------------------------------ */

// Per-isolate memo so a warm origin costs one probe every 20 s, not one per request.
let originReadyUntil = 0;

function originRequestHeaders(env: Env, from?: Headers): Headers {
  const h = new Headers(from);
  h.delete("host");
  if (env.LEARNX_ORIGIN_TOKEN) h.set("authorization", `Bearer ${env.LEARNX_ORIGIN_TOKEN}`);
  return h;
}

async function originReadiness(env: Env, origin: string): Promise<Readiness> {
  if (Date.now() < originReadyUntil) return { ready: true, status: "healthy", error: null };
  try {
    const res = await fetch(`${origin}/api/boot`, {
      headers: originRequestHeaders(env, new Headers({ accept: "application/json" })),
      signal: AbortSignal.timeout(15_000),
      redirect: "manual",
    });
    const body = (await res.json().catch(() => null)) as { api?: boolean; error?: string } | null;
    if (res.ok && body?.api) {
      originReadyUntil = Date.now() + 20_000;
      return { ready: true, status: "healthy", error: null };
    }
    if (res.status === 401 || res.status === 403) {
      return { ready: false, status: "denied", error: `origin answered HTTP ${res.status}` };
    }
    // Non-JSON (e.g. the host's own "starting / building" page) or API still booting.
    return { ready: false, status: body ? "booting" : "waking", error: body?.error ?? null };
  } catch (err) {
    return { ready: false, status: "waking", error: err instanceof Error ? err.message : String(err) };
  }
}

async function forward(request: Request, env: Env, origin: string): Promise<Response> {
  const incoming = new URL(request.url);
  const target = new URL(incoming.pathname + incoming.search, origin);
  const headers = originRequestHeaders(env, request.headers);
  headers.set("x-forwarded-host", incoming.host);
  headers.set("x-forwarded-proto", incoming.protocol.replace(":", ""));

  const upstream = await fetch(target.toString(), {
    method: request.method,
    headers,
    body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
    redirect: "manual",
  });

  // Keep the visitor on the public hostname when the origin redirects to itself.
  const location = upstream.headers.get("location");
  if (location) {
    const loc = new URL(location, origin);
    if (loc.origin === new URL(origin).origin) {
      const res = new Response(upstream.body, upstream);
      res.headers.set("location", incoming.origin + loc.pathname + loc.search + loc.hash);
      return res;
    }
  }
  return upstream;
}

/* ------------------------------- entry point ------------------------------ */

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const origin = (env.LEARNX_ORIGIN || "").trim().replace(/\/+$/, "");

    if (origin) {
      if (url.pathname === "/__learnx/status") {
        const r = await originReadiness(env, origin);
        if (!r.ready) ctx.waitUntil(fetch(origin, { headers: originRequestHeaders(env) }).catch(() => undefined));
        return json({ ...r, hint: r.status === "denied" ? hintFor("denied") : null });
      }
      if (wantsPage(request) && !(await originReadiness(env, origin)).ready) {
        ctx.waitUntil(fetch(origin, { headers: originRequestHeaders(env) }).catch(() => undefined));
        return warmupPage();
      }
      try {
        return await forward(request, env, origin);
      } catch (err) {
        originReadyUntil = 0;
        const message = err instanceof Error ? err.message : String(err);
        return json({ ok: false, gateway: true, error: "LearnX is starting — please retry in a few seconds", detail: message }, 503);
      }
    }

    // ---- container mode ----
    const app = getContainer(env.LEARNX, INSTANCE);

    if (url.pathname === "/__learnx/status") {
      let status = "unknown";
      let error: string | null = null;
      try {
        ({ status, error } = await app.status());
      } catch {
        /* first contact: the Durable Object is still initialising */
      }
      if (status !== "healthy") ctx.waitUntil(app.warm().catch(() => undefined));
      return json({ ready: status === "healthy", status, error, hint: error ? hintFor(error) : null });
    }

    if (wantsPage(request)) {
      let status = "unknown";
      try {
        ({ status } = await app.status());
      } catch {
        /* treat as cold */
      }
      if (status !== "healthy") {
        ctx.waitUntil(app.warm().catch(() => undefined));
        return warmupPage();
      }
    }

    try {
      return await app.fetch(request);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return json(
        { ok: false, gateway: true, error: "LearnX is starting — please retry in a few seconds", detail: message },
        503,
      );
    }
  },
} satisfies ExportedHandler<Env>;

/** Plain-language explanation for start-up failures the site owner can fix. */
function hintFor(error: string): string | null {
  if (error === "denied") {
    return "The LearnX server refused the Worker (private host). Set the Worker secret " +
      "LEARNX_ORIGIN_TOKEN to a read token for that host, or make the host public.";
  }
  if (/no container application/i.test(error)) {
    return "The LearnX server is not connected yet. On the Workers Free plan, run the \"Deploy to " +
      "Hugging Face\" GitHub Action (needs the HF_TOKEN repository secret); it creates the server and " +
      "links this Worker to it automatically. On Workers Paid, deploy wrangler.containers.jsonc instead.";
  }
  return null;
}

const WARMUP_HTML = /* html */ `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Starting LearnX…</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center;
    font: 15px/1.55 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Inter, Roboto, sans-serif;
    color: #0f1b3d;
    background:
      radial-gradient(1200px 600px at 10% -10%, #dfe6ff 0%, transparent 60%),
      radial-gradient(900px 500px at 110% 110%, #ffe6d6 0%, transparent 55%),
      #f5f7fc;
  }
  .card {
    width: min(460px, calc(100vw - 32px)); padding: 36px 34px 30px;
    background: #fff; border: 1px solid #e3e8f4; border-radius: 22px;
    box-shadow: 0 24px 60px -24px rgba(23, 42, 110, .28);
  }
  .brand { display: flex; align-items: center; gap: 12px; margin-bottom: 26px; }
  .logo {
    width: 44px; height: 44px; border-radius: 13px; display: flex; align-items: center; justify-content: center;
    letter-spacing: -.04em;
    background: linear-gradient(135deg, #1d3a8a, #3450c9); color: #fff; font-weight: 800; font-size: 20px;
  }
  .logo span { color: #ff8a3d; }
  .brand b { font-size: 19px; letter-spacing: -.01em; }
  .brand small { display: block; color: #6b7593; font-size: 12.5px; }
  h1 { font-size: 21px; margin: 0 0 6px; letter-spacing: -.015em; }
  p { margin: 0; color: #56607d; }
  .bar { height: 6px; margin: 24px 0 18px; border-radius: 99px; background: #edf1fb; overflow: hidden; }
  .bar i {
    display: block; height: 100%; width: 8%; border-radius: 99px;
    background: linear-gradient(90deg, #3450c9, #ff8a3d); transition: width .8s ease;
  }
  ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
  li { display: flex; align-items: center; gap: 10px; color: #8a93ad; font-size: 14px; }
  li::before {
    content: ""; width: 16px; height: 16px; border-radius: 50%; border: 2px solid #d5dcef; flex: none;
  }
  li.active { color: #1d3a8a; font-weight: 600; }
  li.active::before { border-color: #3450c9; border-top-color: transparent; animation: spin .8s linear infinite; }
  li.done { color: #1f7a4d; }
  li.done::before { border-color: #1f9d5c; background: #1f9d5c; box-shadow: inset 0 0 0 3px #fff; }
  .foot { margin-top: 22px; padding-top: 16px; border-top: 1px solid #eef1f8; font-size: 12.5px; color: #8a93ad; }
  .err { display: none; margin-top: 16px; padding: 10px 12px; border-radius: 12px; background: #fff3f0; color: #a3341a; font-size: 13px; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
</head>
<body>
<main class="card" role="status" aria-live="polite">
  <div class="brand">
    <div class="logo">L<span>X</span></div>
    <div><b>LearnX</b><small>School ERP</small></div>
  </div>
  <h1>Starting your school workspace</h1>
  <p>LearnX was resting after a quiet period. This takes about 20–40 seconds — the app opens by itself when ready.</p>
  <div class="bar"><i id="bar"></i></div>
  <ol>
    <li id="s0" class="active">Waking the LearnX server</li>
    <li id="s1">Loading the school database</li>
    <li id="s2">Starting academics, finance &amp; AI services</li>
  </ol>
  <div class="err" id="err">Still starting — this is taking longer than usual. We'll keep trying.</div>
  <div class="err" id="cfg"></div>
  <div class="foot">You don't need to refresh this page.</div>
</main>
<script>
(function () {
  var t0 = Date.now(), step = 0;
  function mark(n) {
    for (var i = 0; i < 3; i++) {
      var el = document.getElementById("s" + i);
      el.className = i < n ? "done" : i === n ? "active" : "";
    }
  }
  function tick() {
    var s = (Date.now() - t0) / 1000;
    var target = s < 8 ? 0 : s < 18 ? 1 : 2;
    if (target > step) { step = target; mark(step); }
    document.getElementById("bar").style.width = Math.min(92, 8 + s * 2.2) + "%";
    if (s > 120) document.getElementById("err").style.display = "block";
  }
  function poll() {
    fetch("/__learnx/status", { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && d.hint) {
          var c = document.getElementById("cfg");
          c.textContent = "Site owner: " + d.hint; c.style.display = "block";
        }
        if (d && d.ready) {
          mark(3);
          document.getElementById("bar").style.width = "100%";
          setTimeout(function () { location.reload(); }, 600);
        } else setTimeout(poll, 2000);
      })
      .catch(function () { setTimeout(poll, 3000); });
  }
  setInterval(tick, 500); tick(); poll();
})();
</script>
</body>
</html>`;
