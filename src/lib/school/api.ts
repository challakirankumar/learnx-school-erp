"use client";
import { money, NLOC } from "./locale";
export { CUR, NLOC, DLOC, TZ, money, fmtDay, fmtStamp, t } from "./locale";
// LearnX API client — gateway-aware transport with retry + waitForApi (self-healing login fix).

const API_PORT = 3001, PY_PORT = 8000;
const GATEWAY_STATUSES = new Set([502, 503, 504]);
const RETRY_DELAYS_MS = [1000, 1500, 2500, 4000];

export class ApiError extends Error {
  status: number; gateway: boolean; payload: any;
  constructor(message: string, status: number, gateway: boolean, payload: any) {
    super(message); this.status = status; this.gateway = gateway; this.payload = payload;
  }
}

async function nudgeBoot() {
  try { await fetch("/api/boot", { cache: "no-store" }); } catch { /* best effort */ }
}

async function rawFetch(path: string, init: RequestInit, timeoutMs = 45000): Promise<Response> {
  const method = (init.method || "GET").toUpperCase();
  const isGet = method === "GET" || method === "HEAD";
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(path, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if (GATEWAY_STATUSES.has(res.status)) {
        // Request provably never reached the app → safe to retry any method.
        if (attempt < RETRY_DELAYS_MS.length) {
          nudgeBoot();
          await new Promise(r => setTimeout(r, RETRY_DELAYS_MS[attempt]));
          continue;
        }
        throw new ApiError("LearnX services are starting up — please try again in a moment.", res.status, true, null);
      }
      // Transient 500 (hot-reload window / brief backend hiccup): one extra
      // GET-only pass through the retry ladder before surfacing the error.
      if (res.status === 500 && isGet && !(init as any).__retried500) {
        await new Promise(r => setTimeout(r, 1200));
        return rawFetch(path, { ...init, __retried500: true } as RequestInit, timeoutMs);
      }
      return res;
    } catch (e) {
      clearTimeout(timer);
      if (e instanceof ApiError) throw e;
      // Network-level failure: only GET retries (mutations may have applied).
      if (isGet && attempt < RETRY_DELAYS_MS.length) {
        nudgeBoot();
        await new Promise(r => setTimeout(r, RETRY_DELAYS_MS[attempt]));
        continue;
      }
      throw new ApiError("Cannot reach LearnX services — please check your connection and retry.", 0, true, null);
    }
  }
  throw new ApiError("Request failed after retries.", 0, true, null);
}

// Python analytics endpoints (everything else under /api goes to Express :3001).
const PY_PATHS = [
  "/api/ai/insights", "/api/ai/yield-scores", "/api/ai/defaulter-scan", "/api/ai/route-optimizer/run",
  "/api/ai/attendance-forecast", "/api/ai/performance-forecast", "/api/ai/lesson-plan", "/api/ai/anomaly-radar",
  "/api/students/duplicates",
];
function portFor(path: string): number {
  const clean = path.split("?")[0];
  if (clean.startsWith("/api/reports/")) return PY_PORT;
  if (clean.startsWith("/api/ai/ptm-brief/")) return PY_PORT;
  if (clean.startsWith("/api/ai/student-brief/")) return PY_PORT;
  if (PY_PATHS.includes(clean)) return PY_PORT;
  return API_PORT;
}

function withPort(path: string, forcePort?: number): string {
  // Deep-module views call e.g. `/attendance/sessions` without the `/api` prefix.
  // Normalize every call to `/api/...` so the gateway, the Next.js catch-all proxy
  // and portFor() (which matches `/api/reports/*`, `/api/ai/ptm-brief/*`) all see
  // the canonical path. Calls that already carry the prefix are untouched.
  if (!path.startsWith("/api/") && !path.startsWith("/api?")) path = "/api" + path;
  const port = forcePort ?? portFor(path);
  if (path.includes("XTransformPort=")) return path;
  // `_` cache-buster: prevents an upstream proxy/CDN from serving a cached
  // error page for this URL after a transient outage.
  return path + (path.includes("?") ? "&" : "?") + "XTransformPort=" + port + "&_=" + Date.now();
}

/** Build a gateway-routed URL for non-fetch usage (<img src>, downloads, print). */
export function apiUrl(path: string): string {
  return withPort(path);
}

async function apiOnce<T = any>(path: string, options: RequestInit, port: number): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem("learnx_token") : null;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await rawFetch(withPort(path, port), { ...options, headers });
  let body: any = null;
  try { body = await res.json(); } catch { body = null; }
  if (!res.ok || (body && body.ok === false)) {
    throw new ApiError(body?.error || `Request failed (${res.status})`, res.status, false, body);
  }
  return body as T;
}

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  // Published-bundle resilience: the Python analytics service only runs in the live
  // preview — the published package ships just the Express bridge (routes/reports.js
  // mirrors the report endpoints there). When a Python-routed call exhausts its retry
  // ladder with a gateway/network error (:8000 unreachable — e.g. all five Reports
  // modules sitting on loading skeletons in the published app), retry ONCE against
  // the Express bridge on :3001. No effect whenever the Python service is up: the
  // first attempt succeeds and this branch is never taken.
  const canonical = path.startsWith("/api/") || path.startsWith("/api?") ? path : "/api" + path;
  const firstPort = portFor(canonical.split("?")[0]);
  if (firstPort === PY_PORT && !(options as any).__pyFallback) {
    try {
      return await apiOnce<T>(path, options, PY_PORT);
    } catch (e: any) {
      if (e instanceof ApiError && e.gateway) {
        return apiOnce<T>(path, { ...options, __pyFallback: true } as RequestInit, API_PORT);
      }
      throw e;
    }
  }
  return apiOnce<T>(path, options, firstPort);
}

/* Self-healing school-database conditions — the backend recovers by itself (restore
   windows, brief locks), so callers can transparently retry instead of failing. */
const TRANSIENT_DB = /school database|database (is )?not available|unable to open database|disk I\/O error|database is locked/i;

/** api() + automatic reconnection for transient DB outages: retries every 5s for up
 *  to 3 minutes while the backend reports a self-healing condition. onWaiting lets
 *  the caller surface a "reconnecting" state instead of a hard error. */
export async function apiWithReconnect<T = any>(path: string, options: RequestInit = {}, onWaiting?: (waiting: boolean) => void): Promise<T> {
  const MAX = 36, INTERVAL = 5000;
  for (let i = 0; i <= MAX; i++) {
    try {
      const out = await api<T>(path, options);
      onWaiting?.(false);
      return out;
    } catch (e: any) {
      const msg = e?.message || "";
      if (i < MAX && TRANSIENT_DB.test(msg)) {
        onWaiting?.(true);
        await new Promise(r => setTimeout(r, INTERVAL));
        continue;
      }
      onWaiting?.(false);
      throw e;
    }
  }
  throw new ApiError("Request failed after retries.", 0, true, null);
}

async function serviceUp(port: number, timeoutMs = 4000): Promise<boolean> {
  // Cache-buster (`_`) defeats any upstream/CDN 5xx caching; AbortController
  // guarantees the probe resolves even if a gateway hangs the connection.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`/api/health?XTransformPort=${port}&_=${Date.now()}`, { cache: "no-store", signal: controller.signal });
    return res.ok;
  } catch { return false; } finally { clearTimeout(timer); }
}

/** Triggers boot supervision and waits for the auth/API backend. Login gate —
 *  sign-in can never race a cold start. Only the Express auth service is
 *  required; the Python analytics service warms up in the background and its
 *  views carry their own loading/error states, so a slow Python boot can never
 *  block a user from signing in. */
export async function waitForApi(timeoutMs = 75000): Promise<void> {
  const start = Date.now();
  nudgeBoot();
  serviceUp(PY_PORT).catch(() => {}); // background prewarm — non-blocking
  let polls = 0;
  while (Date.now() - start < timeoutMs) {
    if (await serviceUp(API_PORT)) return;
    // Every few polls ask the server WHY it is not up, so a broken deployment shows a
    // clear reason instead of an endless "Connecting…" spinner.
    if (++polls % 4 === 0) {
      const why = await bootDiagnosis();
      if (why) throw new ApiError(why, 503, false, null);
    }
    await new Promise(r => setTimeout(r, 800));
  }
  throw new ApiError((await bootDiagnosis()) || "LearnX services are taking longer than expected to start. Please retry in a moment.", 0, true, null);
}

/** A definitive reason the backend cannot start, or null while it may still be warming up. */
async function bootDiagnosis(): Promise<string | null> {
  try {
    const res = await fetch(`/api/boot?_=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(20000) });
    const text = await res.text();
    let body: any = null;
    try { body = JSON.parse(text); } catch { /* not JSON */ }
    if (!body) {
      return `This site is not running the LearnX server (GET /api/boot answered HTTP ${res.status} without data). ` +
        "The deployment only serves web pages — redeploy the latest code from the main branch with Cloudflare Workers + Containers, Railway or Docker (see README).";
    }
    if (body.api === false && body.error) return `LearnX server could not start: ${body.error}`;
    return null;
  } catch {
    return null; // network blip — keep waiting
  }
}

/** Money in the school's currency (Settings → Regional defaults). Name kept for the many existing callers. */
export const INR = (n: number | null | undefined) => money(n);

export const fmt = (n: number | null | undefined, d = 1) =>
  n === null || n === undefined ? "—" : Number(n).toLocaleString(NLOC(), { maximumFractionDigits: d, minimumFractionDigits: 0 });
