// LearnX API — shared DB helper + auth middleware
import { openDatabase, dirOf, dataDir } from "./runtime.js";
import path from "path";
import fs from "fs";
import zlib from "zlib";
import { spawnSync } from "child_process";

// Resolve the SQLite path across run layouts:
//   sandbox source   : /home/z/my-project/mini-services/api/lib  -> project/db/school.db
//   published bundle  : <pkg>/mini-services-dist (bundled file, cwd=<pkg>) -> <pkg>/db/school.db
//   published tree    : cwd=<pkg> or <pkg>/next-service-dist -> <pkg>/db/school.db
// A candidate only counts when it is a REAL database (exists, non-trivial size,
// SQLite header) — never a 0-byte or placeholder file.
function validDbFile(p) {
  try {
    if (!p || !fs.existsSync(p)) return false;
    if (fs.statSync(p).size < 4096) return false;
    const fd = fs.openSync(p, "r");
    try {
      const buf = Buffer.alloc(16);
      const n = fs.readSync(fd, buf, 0, 16, 0);
      return n === 16 && buf.toString("latin1") === "SQLite format 3\x00";
    } finally { fs.closeSync(fd); }
  } catch { return false; }
}

function resolveDbPath() {
  const envDb = process.env.LEARNX_DB;
  if (envDb && validDbFile(envDb)) return envDb;
  const here = dirOf(import.meta.url);
  const cwd = process.cwd();
  // Writable data dir (LEARNX_DATA_DIR / Vercel /tmp): the live db sits there and is
  // restored from the bundled snapshot when missing.
  const dd = dataDir();
  if (dd) {
    const live = path.join(dd, "school.db");
    if (validDbFile(live)) return live;
    const snapDirs = [
      process.env.LEARNX_DB_SNAPSHOT ? path.dirname(path.resolve(process.env.LEARNX_DB_SNAPSHOT)) : null,
      path.resolve(here, "../../../db"), path.resolve(cwd, "db"), path.resolve(cwd, "../db"),
    ].filter(Boolean);
    const restored = restoreFromSnapshot(snapDirs.map((d) => path.join(d, "school.db")), dd);
    if (restored) return restored;
  }
  const candidates = [
    path.resolve(here, "../../../db/school.db"),   // sandbox: mini-services/api/lib
    path.resolve(here, "../../db/school.db"),      // sandbox: mini-services/api
    path.resolve(cwd, "db/school.db"),            // published: cwd = package root
    path.resolve(cwd, "next-service-dist/db/school.db"), // published: cwd = package root, standalone tree
    path.resolve(cwd, "../db/school.db"),         // published: cwd = next-service-dist
    "/home/z/my-project/db/school.db",            // sandbox absolute
  ];
  for (const c of candidates) { try { if (validDbFile(c)) return c; } catch { } }
  // Last resort: no live db anywhere (container recycle wiped the gitignored
  // runtime files) — rebuild it from the git-tracked snapshot db/school.db.gz.
  // The snapshot is refreshed by scripts/persist_db.sh at every task commit, so
  // a recycle can never lose the school's data again.
  const restored = restoreFromSnapshot(candidates);
  if (restored) return restored;
  return null; // nothing valid right now (restore window) — do NOT fall back to creating one
}

function restoreFromSnapshot(candidates, targetDir) {
  const dirs = [...new Set(candidates.map((c) => path.dirname(c)))];
  for (const src of dirs) {
    const gz = (process.env.LEARNX_DB_SNAPSHOT && path.dirname(path.resolve(process.env.LEARNX_DB_SNAPSHOT)) === src)
      ? path.resolve(process.env.LEARNX_DB_SNAPSHOT) : path.join(src, "school.db.gz");
    const d = targetDir || src;
    try {
      if (!fs.existsSync(gz) || fs.statSync(gz).size < 1024) continue;
      if (targetDir) fs.mkdirSync(targetDir, { recursive: true });
      const tmp = path.join(d, `.school.db.restore-${process.pid}.tmp`);
      fs.writeFileSync(tmp, zlib.gunzipSync(fs.readFileSync(gz)));
      if (!validDbFile(tmp)) { try { fs.unlinkSync(tmp); } catch { } continue; }
      fs.renameSync(tmp, path.join(d, "school.db"));
      // stale WAL/SHM from a previous life must never mix into the restored db
      for (const side of ["school.db-wal", "school.db-shm"]) {
        try { fs.unlinkSync(path.join(d, side)); } catch { }
      }
      console.error(`[db] restored ${path.join(d, "school.db")} from snapshot (${gz})`);
      return path.join(d, "school.db");
    } catch (e) {
      console.error(`[db] snapshot restore from ${gz} failed: ${e.message}`);
    }
  }
  return null;
}

// BOOT GUARD: bun:sqlite opens with CREATE — connecting while db/school.db is missing
// (container restore/rebuild window) would silently create an EMPTY database at the
// canonical path and surface as 'no such table' errors, corrupting WAL state on
// flip-back. Instead: wait for the real file; if it never appears, exit so the
// supervisor (babysitter / boot watchdog) respawns us and the retry loop continues.
let DBP = resolveDbPath();
const guardDeadline = Date.now() + 30000;
while (!DBP) {
  if (Date.now() > guardDeadline) {
    console.error("[db] school.db not available after 30s — exiting for supervisor retry");
    // Embedded in a host process (Next.js server): fail the import, never kill the host.
    if (globalThis.__LEARNX_EMBEDDED__) throw new Error("LearnX database (school.db / school.db.gz) not found");
    process.exit(1);
  }
  spawnSync("sleep", ["0.5"]);
  DBP = resolveDbPath();
}

export const DB_PATH = DBP;
export const db = openDatabase(DB_PATH);
db.exec("PRAGMA journal_mode=WAL");
// Wait (instead of erroring) when another connection briefly holds the write lock
// (Python analytics reads, bulk mark saves, invoice generation bursts).
db.exec("PRAGMA busy_timeout=8000");

export function all(sql, params = []) {
  return db.prepare(sql).all(...params);
}
export function get(sql, params = []) {
  return db.prepare(sql).get(...params);
}
// Polymorphic run: accepts BOTH run(sql, [a, b]) and spread style run(sql, a, b).
// The spread form is used by the deep-module route files (attendance/hr/accounting/...).
export function run(sql, ...args) {
  const params = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
  return db.prepare(sql).run(...params);
}

// ---- spread-style helpers used by the deep-module route files ----
export function q(sql, ...params) {
  return db.prepare(sql).all(...params);
}
export function q1(sql, ...params) {
  return db.prepare(sql).get(...params);
}
export function paginate(rows, total, page, limit) {
  return { rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) };
}
// Activity log (deep modules) — writes to activity_log; falls back to audit_log if missing.
export function logActivity(actor, action, module, detail) {
  try {
    run("INSERT INTO activity_log (actor, action, module, detail, created_at) VALUES (?,?,?,?,datetime('now','localtime'))",
      actor ?? "System", action, module ?? "APP", detail ?? null);
  } catch {
    try { audit({ name: actor ?? "System" }, action, module, null, detail); } catch { }
  }
}
export function getSetting(key) {
  try {
    const row = q1("SELECT value FROM settings WHERE key=?", key);
    return row ? row.value : null;
  } catch { return null; }
}

export function ok(data) { return { ok: true, ...data }; }
export function fail(message, code = 400) { return { ok: false, error: message, code }; }

export function audit(actor, action, entity, entityId, detail) {
  run("INSERT INTO audit_log (actor_id,actor_name,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?)",
    [actor?.id ?? null, actor?.name ?? "System", action, entity, String(entityId ?? ""), detail ? JSON.stringify(detail) : null]);
}

// ---- auth ----
export function userFromRequest(req) {
  const header = req.headers["authorization"] || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return null;
  const row = get(`SELECT u.* FROM auth_tokens t JOIN users u ON u.id = t.user_id WHERE t.token=? AND u.status='Active'`, [token]);
  return row || null;
}

export function requireAuth(roles) {
  return (req, res, next) => {
    const user = userFromRequest(req);
    if (!user) return res.status(401).json(fail("Not authenticated", 401));
    if (roles && roles.length && !roles.includes(user.role)) {
      return res.status(403).json(fail(`Requires role: ${roles.join(" or ")}`, 403));
    }
    req.user = user;
    next();
  };
}

export const ADMIN_ROLES = ["School Admin", "Principal", "Registrar", "Accounts"];

export function int(v, dflt = 0) { const n = parseInt(v, 10); return Number.isNaN(n) ? dflt : n; }
