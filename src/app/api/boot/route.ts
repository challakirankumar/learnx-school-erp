import { NextResponse } from "next/server";
import { ensureApi, apiBootError } from "@/server/learnx-api";

// Readiness probe + warm-up. The browser client calls it when an /api request hits a
// gateway error (src/lib/school/api.ts → nudgeBoot); hosting health checks can use it
// too. It starts the in-process Express API if needed and reports what is reachable.

async function up(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(2500) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function GET() {
  const api = await ensureApi();
  const analyticsBase = (process.env.LEARNX_ANALYTICS_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
  const analytics = await up(`${analyticsBase}/api/health`);
  // A plain Cloudflare Worker (OpenNext) cannot run the Express API + SQLite server.
  const plainWorker = typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
  const error = api
    ? null
    : plainWorker
      ? "This Cloudflare deployment is a plain Worker (OpenNext), which cannot run the LearnX server. " +
        "Deploy with the repository's wrangler.jsonc (Worker + Container): deploy command `npx wrangler deploy`, no build command."
      : apiBootError();
  return NextResponse.json(
    { ok: api, api, analytics, analytics_fallback: analytics ? null : "express-bridge", error },
    { status: api ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
