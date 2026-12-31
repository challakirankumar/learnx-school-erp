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
// Self-hosted OCR (marks sheets read in the browser): the Tesseract worker, its WebAssembly
// cores and the English model are copied into public/ocr so no CDN is needed at run time.
{
  const fs = await import("node:fs"); const path = await import("node:path");
  const out = path.join("public", "ocr"); fs.mkdirSync(path.join(out, "lang"), { recursive: true });
  const cp = (from, to) => { if (fs.existsSync(from)) fs.copyFileSync(from, path.join(out, to)); else console.warn(`[ocr] missing ${from}`); };
  cp("node_modules/tesseract.js/dist/worker.min.js", "worker.min.js");
  for (const f of ["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"]) cp(`node_modules/tesseract.js-core/${f}`, f);
  cp("node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "lang/eng.traineddata.gz");
}
run("npx", ["next", "build", "--webpack"]);
run("node", ["scripts/postbuild.mjs"]);
