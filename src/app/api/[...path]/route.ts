import { NextRequest, NextResponse } from "next/server";
import { ensureApi, apiBootError, API_PORT } from "@/server/learnx-api";

// Catch-all API proxy: forwards /api/* requests reaching Next.js directly to the
// correct mini-service. Handles two shapes:
//   1. Explicit: /api/...?XTransformPort=3001|8000 → forwarded to that port.
//   2. Implicit (resilience): no XTransformPort param (e.g. an upstream gateway
//      or proxy stripped query strings) → route by path, mirroring the client's
//      portFor() logic, so the application still works end-to-end.
// Real Next.js routes (e.g. /api/boot) take precedence over this catch-all.

const ALLOWED_PORTS = new Set(["3001", "8000"]);

// Python analytics service. Same host on :8000 by default (Docker image, dev sandbox);
// set LEARNX_ANALYTICS_URL to reach one hosted elsewhere (e.g. a second Railway
// service). When it is unreachable the request falls back to the Express bridge.
const ANALYTICS_URL = (process.env.LEARNX_ANALYTICS_URL || "").replace(/\/+$/, "");

// Python analytics endpoints (everything else under /api goes to Express :3001).
// Keep in sync with PY_PATHS in src/lib/school/api.ts.
const PY_EXACT = new Set([
  "/api/ai/insights", "/api/ai/yield-scores", "/api/ai/defaulter-scan", "/api/ai/route-optimizer/run",
  "/api/ai/attendance-forecast", "/api/ai/performance-forecast", "/api/ai/lesson-plan", "/api/ai/anomaly-radar",
]);
const PY_PREFIXES = ["/api/reports/", "/api/ai/ptm-brief/"];

function defaultPort(pathname: string): string {
  if (PY_PREFIXES.some(p => pathname.startsWith(p))) return "8000";
  if (PY_EXACT.has(pathname)) return "8000";
  return "3001";
}

async function proxy(req: NextRequest) {
  const rawParam = req.nextUrl.searchParams.get("XTransformPort");
  const port = rawParam && ALLOWED_PORTS.has(rawParam) ? rawParam : defaultPort(req.nextUrl.pathname);
  if (port === "3001" || !ANALYTICS_URL) {
    const up = await ensureApi();
    if (!up && port === "3001") {
      // Say WHY instead of a bare gateway error (shown on the sign-in screen).
      return NextResponse.json({ ok: false, error: "LearnX API could not start", detail: apiBootError(), gateway: true }, { status: 503 });
    }
  }
  const makeTarget = (p: string) => {
    const target = new URL(req.nextUrl.toString());
    if (p === "8000" && ANALYTICS_URL) {
      const ext = new URL(ANALYTICS_URL);
      target.protocol = ext.protocol;
      target.host = ext.host;
    } else {
      target.hostname = "127.0.0.1";
      target.port = p === "3001" ? String(API_PORT) : p;
      target.protocol = "http:";
    }
    // strip the transform param so the target sees a clean query
    target.searchParams.delete("XTransformPort");
    return target;
  };

  const headers = new Headers(req.headers);
  headers.delete("host");
  headers.delete("connection");
  headers.delete("content-length");

  // Read the body once: the analytics → Express fallback re-sends the same bytes.
  const body = ["GET", "HEAD"].includes(req.method) ? undefined : await req.arrayBuffer();
  const send = async (target: URL) => {
    const res = await fetch(target.toString(), {
      method: req.method,
      headers,
      body: body && body.byteLength > 0 ? body : undefined,
      redirect: "manual",
      cache: "no-store",
    });
    const resHeaders = new Headers();
    res.headers.forEach((v, k) => {
      if (!["content-encoding", "transfer-encoding", "content-length", "connection"].includes(k.toLowerCase())) resHeaders.set(k, v);
    });
    return new NextResponse(res.body, { status: res.status, statusText: res.statusText, headers: resHeaders });
  };

  try {
    return await send(makeTarget(port));
  } catch {
    // Python analytics (:8000) only runs in the live preview — the published
    // bundle ships just the Express bridge. When :8000 is unreachable (network
    // error, e.g. connection refused), retry the same request once against the
    // Express bridge on :3001 (routes/reports.js mirrors the report endpoints).
    if (port === "8000") {
      try { await ensureApi(); return await send(makeTarget("3001")); } catch { /* fall through to 502 */ }
    }
    return NextResponse.json({ ok: false, error: `Service on port ${port} unreachable`, gateway: true }, { status: 502 });
  }
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE, proxy as HEAD, proxy as OPTIONS };
