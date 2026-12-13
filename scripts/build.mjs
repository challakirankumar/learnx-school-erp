// `npm run build` entry point.
// Cloudflare Workers Builds (WORKERS_CI=1) only deploys the small proxy Worker in
// cloudflare/worker.ts — it never needs the Next.js app, and building it there is slow
// and can run out of memory. Docker/Railway and GitHub CI build the app as usual.
import { spawnSync } from "node:child_process";

if (process.env.WORKERS_CI && !process.env.LEARNX_FORCE_BUILD) {
  console.log("Workers Builds detected: skipping the Next.js build (the Worker needs none).");
  process.exit(0);
}
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
run("npx", ["next", "build", "--webpack"]);
run("node", ["scripts/postbuild.mjs"]);
