// Completes the self-contained server in .next/standalone after `next build`:
// Next leaves static assets and public/ out of the standalone tree by design, so
// they are copied in here. The result runs with `node .next/standalone/server.js`
// (this is exactly what the Docker image ships). Harmless on Vercel.
import { cpSync, existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const standalone = join(root, ".next", "standalone");
if (!existsSync(standalone)) {
  console.log("[postbuild] no .next/standalone (output is not 'standalone') — nothing to do");
  process.exit(0);
}
for (const [from, to] of [[".next/static", ".next/static"], ["public", "public"]]) {
  const src = join(root, from), dst = join(standalone, to);
  if (!existsSync(src)) continue;
  rmSync(dst, { recursive: true, force: true });
  cpSync(src, dst, { recursive: true });
}
const must = ["server.js", "mini-services/api/index.js", "db/school.db.gz", "node_modules/express", "node_modules/better-sqlite3"];
const missing = must.filter((p) => !existsSync(join(standalone, p)));
if (missing.length) {
  console.error(`[postbuild] standalone output is missing: ${missing.join(", ")}`);
  process.exit(1);
}
console.log("[postbuild] .next/standalone is complete (static, public, Express API, database snapshot)");
