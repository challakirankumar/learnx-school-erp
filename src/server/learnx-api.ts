import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { traceLearnxApiDependencies } from "./api-deps";

/**
 * LearnX Express API — in-process host.
 *
 * The Express API (mini-services/api) listens on a private loopback port (3001 by
 * default) and the Next.js catch-all route (src/app/api/[...path]/route.ts) proxies
 * /api/* to it. On any Node host — `next start`, the standalone server in Docker,
 * Railway, Render, Fly, Cloudflare Containers or a Vercel function — the API is
 * loaded INTO the Next.js server process on first need, so one process (and one
 * deploy) runs the whole app.
 *
 * Set LEARNX_API_MODE=external to skip this and run the API yourself
 * (e.g. `bun --hot mini-services/api/index.js` in development).
 */

// Keep the tracing manifest in the server bundle (the variable is never set, so it
// never runs; a plain unused reference would be tree-shaken away).
if (process.env.LEARNX_TRACE_ONLY_NEVER_SET === "1") void traceLearnxApiDependencies();

export const API_PORT = Number(process.env.LEARNX_API_PORT) || 3001;

type G = typeof globalThis & {
  __LEARNX_API_BOOT__?: Promise<boolean>;
  __LEARNX_API_ERROR__?: string | null;
  __LEARNX_EMBEDDED__?: boolean;
  __LEARNX_SQLITE__?: unknown;
};
const g = globalThis as G;

export async function apiHealthy(timeoutMs = 2500): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${API_PORT}/api/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function findEntry(): string | null {
  const explicit = process.env.LEARNX_API_ENTRY;
  const candidates = [
    explicit ? path.resolve(explicit) : null,
    path.join(process.cwd(), "mini-services", "api", "index.js"),
    path.join(process.cwd(), "..", "mini-services", "api", "index.js"),
  ].filter(Boolean) as string[];
  return candidates.find((c) => fs.existsSync(c)) ?? null;
}

async function boot(): Promise<boolean> {
  if (await apiHealthy(1500)) return true; // already running (external or earlier boot)
  if ((process.env.LEARNX_API_MODE || "").toLowerCase() === "external") return false;

  const entry = findEntry();
  if (!entry) {
    return fail(`Express API entry (mini-services/api/index.js) not found under ${process.cwd()} — the deployment is missing the API files`);
  }
  g.__LEARNX_EMBEDDED__ = true;
  if (typeof (globalThis as { Bun?: unknown }).Bun === "undefined" && !g.__LEARNX_SQLITE__) {
    // Loaded here (not inside the API) so the bundler/file-tracer ships the native module.
    g.__LEARNX_SQLITE__ = await import("better-sqlite3");
  }
  const started = Date.now();
  await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ pathToFileURL(entry).href);
  for (let i = 0; i < 60; i++) {
    if (await apiHealthy(1000)) {
      console.log(`[learnx] Express API ready on 127.0.0.1:${API_PORT} (${Date.now() - started} ms)`);
      return true;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return fail(`Express API was loaded but did not answer on 127.0.0.1:${API_PORT} (is the port in use?)`);
}

function fail(message: string): false {
  console.error(`[learnx] ${message}`);
  g.__LEARNX_API_ERROR__ = message;
  return false;
}

/** Why the last start attempt failed (null when the API is up or was never tried). */
export function apiBootError(): string | null {
  return g.__LEARNX_API_ERROR__ ?? null;
}

/** Start the API once per process; concurrent callers share the same boot. */
export function ensureApi(): Promise<boolean> {
  if (!g.__LEARNX_API_BOOT__) {
    const attempt = boot()
      .catch((e) => fail(`Express API failed to start: ${e?.message || e}`))
      .then((ok) => {
        if (ok) g.__LEARNX_API_ERROR__ = null;
        // A failed attempt must not stick: let the next request (after a short pause) retry.
        else setTimeout(() => { if (g.__LEARNX_API_BOOT__ === attempt) g.__LEARNX_API_BOOT__ = undefined; }, 3000);
        return ok;
      });
    g.__LEARNX_API_BOOT__ = attempt;
  }
  return g.__LEARNX_API_BOOT__;
}
