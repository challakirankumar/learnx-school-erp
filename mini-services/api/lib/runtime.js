// LearnX API — runtime portability layer.
//
// The API was written for Bun (bun:sqlite, import.meta.dir). This module lets the
// exact same source run under BOTH runtimes:
//   • Bun  → bun:sqlite (unchanged behaviour of the development workspace)
//   • Node → better-sqlite3 (Vercel, Railway, Docker, Cloudflare Containers, `next start`)
//
// It also decides where runtime-writable state lives (database copy, uploaded scans,
// receipts, the alert-gateway key). By default nothing changes: files stay next to the
// sources as before. Set LEARNX_DATA_DIR (or run on Vercel, where the deployment
// filesystem is read-only and /tmp is used automatically) to move them elsewhere —
// e.g. a mounted volume on Railway/Docker so the data survives restarts.
import path from "node:path";
import { fileURLToPath } from "node:url";

export const IS_BUN = typeof globalThis.Bun !== "undefined";

/** Directory of a module, from its import.meta.url (Node + Bun safe replacement for import.meta.dir). */
export function dirOf(metaUrl) {
  return path.dirname(fileURLToPath(metaUrl));
}

/** Writable data directory, or null for the legacy "next to the sources" layout. */
export function dataDir() {
  const env = (process.env.LEARNX_DATA_DIR || "").trim();
  if (env) return path.resolve(env);
  if (process.env.VERCEL) return "/tmp/learnx"; // Vercel: only /tmp is writable
  return null;
}

/** Where a runtime-written storage folder lives (e.g. "scans", "receipts"). */
export function storageDir(name, legacyBase) {
  const d = dataDir();
  return d ? path.join(d, "storage", name) : path.join(legacyBase, "storage", name);
}

// ---------------------------------------------------------------------------
// SQLite
// ---------------------------------------------------------------------------
// bun:sqlite and better-sqlite3 share the prepare()/all()/get()/run()/exec() API.
// The differences that matter to this code base are smoothed over here:
//   • get() with no row: bun → null, better-sqlite3 → undefined          → always null
//   • all()/get() on a statement that returns no data: bun allows it,
//     better-sqlite3 throws                                             → run it, return []/null
//   • binding booleans / undefined: bun converts, better-sqlite3 throws  → 1/0 and null
let Driver = null;
async function loadDriver() {
  if (Driver) return Driver;
  if (IS_BUN) {
    Driver = { kind: "bun", Database: (await import("bun:sqlite")).Database };
  } else {
    // A host process (e.g. the Next.js server) may hand in its own already-loaded copy.
    const injected = globalThis.__LEARNX_SQLITE__;
    const mod = injected || (await import("better-sqlite3"));
    Driver = { kind: "better-sqlite3", Database: mod.default || mod };
  }
  return Driver;
}
await loadDriver();

const norm = (v) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v);
const normArgs = (args) => args.map((a) =>
  a && typeof a === "object" && !Array.isArray(a) && !(a instanceof Uint8Array) && !(a instanceof Date) && !(a instanceof ArrayBuffer)
    ? Object.fromEntries(Object.entries(a).map(([k, v]) => [k, norm(v)]))
    : norm(a));

// bun:sqlite binds missing positional parameters as NULL (and ignores extras);
// better-sqlite3 throws RangeError. Match bun: pad / trim, then retry.
function call(stmt, method, p) {
  let args = normArgs(p);
  const positional = !args.some((a) => a && typeof a === "object" && !(a instanceof Uint8Array));
  for (let attempt = 0; ; attempt++) {
    try {
      return stmt[method](...args);
    } catch (e) {
      if (!(e instanceof RangeError) || !positional || attempt > 200) throw e;
      if (/Too few parameter/.test(e.message)) args = [...args, null];
      else if (/Too many parameter/.test(e.message) && args.length) args = args.slice(0, -1);
      else throw e;
    }
  }
}

function wrapStatement(stmt) {
  if (Driver.kind === "bun") return stmt;
  const reader = stmt.reader;
  return {
    all: (...p) => (reader ? call(stmt, "all", p) : (call(stmt, "run", p), [])),
    get: (...p) => (reader ? call(stmt, "get", p) ?? null : (call(stmt, "run", p), null)),
    run: (...p) => call(stmt, "run", p),
    values: (...p) => call(stmt.raw(true), "all", p),
    iterate: (...p) => call(stmt, "iterate", p),
    raw: stmt,
  };
}

/** Open a database with a bun:sqlite-compatible surface on either runtime. */
export function openDatabase(file) {
  const raw = new Driver.Database(file);
  if (Driver.kind === "bun") return raw;
  return {
    driver: "better-sqlite3",
    raw,
    prepare: (sql) => wrapStatement(raw.prepare(sql)),
    query: (sql) => wrapStatement(raw.prepare(sql)),
    exec: (sql) => raw.exec(sql),
    run: (sql, ...p) => raw.prepare(sql).run(...normArgs(p.length === 1 && Array.isArray(p[0]) ? p[0] : p)),
    close: () => raw.close(),
    transaction: (fn) => raw.transaction(fn),
    get inTransaction() { return raw.inTransaction; },
  };
}

export const SQLITE_DRIVER = Driver.kind;
