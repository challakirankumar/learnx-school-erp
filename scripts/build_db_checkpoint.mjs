// Build-time DB hygiene for platform deploys.
//
// The platform's database-runtime-build.sh copies db/. into the deploy package
// WHILE the sandbox dev API is running — school.db gets copied together with its
// live school.db-wal / school.db-shm sidecars. A WAL copied next to a snapshot of
// its database is only coherent by luck (the two files are copied sequentially,
// not atomically); a torn pair can corrupt or stall the published app's database
// at boot — one of the nondeterministic "problem deploying the code" causes.
//
// The same platform script runs `DATABASE_URL=file:<builddir>/db/custom.db bun run
// db:push` — this hook rides on that call: when (and only when) DATABASE_URL
// points into a /tmp/build_fullstack_*/db directory, we checkpoint the COPIED
// school.db (folding its WAL into the file) and delete the sidecars, leaving the
// package with one clean, self-contained database. It NEVER touches the live
// sandbox database (no-op when DATABASE_URL is unset or points elsewhere).
import { Database } from "bun:sqlite";
import fs from "fs";
import path from "path";

const url = process.env.DATABASE_URL || "";
function log(msg) { console.log(`[db-checkpoint] ${msg}`); }

try {
  if (!url.startsWith("file:")) {
    log("no file: DATABASE_URL — nothing to do (dev usage)");
    process.exit(0);
  }
  const target = path.resolve(url.slice(5));           // <builddir>/db/custom.db
  const dir = path.dirname(target);                    // <builddir>/db
  // Only ever act inside a platform build directory — never the live project db.
  const isPlatformBuildDir = /^\/tmp\/build_fullstack_[^/]+\/db$/.test(dir);
  const school = path.join(dir, "school.db");
  if (!isPlatformBuildDir || !fs.existsSync(school)) {
    log(`skipping (dir=${dir} is not a platform build db dir or school.db absent)`);
    process.exit(0);
  }

  const before = ["school.db", "school.db-wal", "school.db-shm"].map((f) => {
    const p = path.join(dir, f);
    return `${f}=${fs.existsSync(p) ? fs.statSync(p).size + "B" : "-"}`;
  }).join(" ");
  log(`package db before: ${before}`);

  // Open the COPY (never the live db) and fold the WAL into the main file.
  const db = new Database(school);
  db.exec("PRAGMA busy_timeout=8000");
  db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  const chk = db.prepare("PRAGMA integrity_check").get();
  db.close();
  log(`integrity_check: ${JSON.stringify(chk)}`);

  // The sidecars are dead weight now — remove them so a stale SHM can never
  // poison the first boot in production.
  for (const side of ["school.db-wal", "school.db-shm"]) {
    const p = path.join(dir, side);
    if (fs.existsSync(p)) { fs.unlinkSync(p); log(`removed ${side}`); }
  }
  const after = fs.statSync(school).size;
  log(`package db after: school.db=${after}B (wal folded in, sidecars removed)`);
} catch (e) {
  // Hygiene must never fail the platform build — the copied trio is at worst as
  // good as it was before.
  log(`checkpoint skipped (${e?.message})`);
}
