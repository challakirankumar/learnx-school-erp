#!/usr/bin/env bun
// LearnX babysitter — detached supervisor daemon of last resort.
// Supervises Next.js :3000, Express :3001, Python :8000. Survives every service death
// (setsid; reparented to init). RSS guard pre-empts kernel OOM kills of the Next tree.
// Respawn hooks: /api/boot (Next) and Express hot-boot revive the babysitter itself.
import { spawn } from "child_process";
import net from "net";
import fs from "fs";
import os from "os";
import path from "path";

const ROOT = "/home/z/my-project";
const MS = path.join(ROOT, "mini-services");
// Runtime state lives OUTSIDE the project tree: the deploy build file-traces
// the workspace, and a traced file that mutates mid-build makes Turbopack
// panic ("Dependency tracking is disabled so invalidation is not allowed") —
// the old mini-services/babysitter.heartbeat (rewritten every tick) is what
// broke the platform's publish flow.
const RT = path.join(os.tmpdir(), "lx-runtime");
try { fs.mkdirSync(RT, { recursive: true }); } catch { }
const HB = path.join(RT, "babysitter.heartbeat");
const LOCK = path.join(RT, "babysitter.lock");
const LOG = path.join(RT, "babysitter.log");
const RSS_WARN_MB = 2000, RSS_LIMIT_MB = 2600;

// ---------- published-package guard ----------
// This daemon's spawn paths are sandbox-only (bun run dev at /home/z/my-project,
// /home/z/.venv python). Inside a published package the platform supervises
// container restarts and instrumentation-node.ts brings the services up —
// reviving (or RSS-restarting) with sandbox paths there can only fail or kill
// the running tree without a way back. Detect the published layout and exit.
{
  const here = import.meta.dir; // <pkg>/next-service-dist/mini-services in published
  const pkgMarkers = [
    path.resolve(here, "..", "mini-services-dist"),        // here = <pkg>/next-service-dist/mini-services -> sibling at pkg root? (defensive)
    path.resolve(here, "..", "..", "mini-services-dist"),  // here = <pkg>/next-service-dist/mini-services -> <pkg>/mini-services-dist
  ];
  if (pkgMarkers.some(p => { try { return fs.existsSync(p); } catch { return false; } })) {
    try { fs.appendFileSync(path.join(here, "babysitter.log"), `[${new Date().toISOString()}] published package layout — platform-supervised, exiting\n`); } catch { }
    process.exit(0);
  }
}


function log(line) { try { fs.appendFileSync(LOG, `[${new Date().toISOString()}] ${line}\n`); } catch { } }

// ---------- single instance ----------
const STATUS_MODE = process.argv.includes("--status");
if (!STATUS_MODE) {
  try {
    if (fs.existsSync(LOCK)) {
      const pid = Number(fs.readFileSync(LOCK, "utf8").trim());
      if (pid > 0 && pid !== process.pid) {
        try { process.kill(pid, 0); log(`another babysitter already running (pid ${pid}) — exiting`); process.exit(0); } catch { log(`removing stale lock (pid ${pid})`); }
      }
    }
    fs.writeFileSync(LOCK, String(process.pid), { flag: "wx" });
  } catch (e) {
    try { fs.writeFileSync(LOCK, String(process.pid)); } catch { log(`lock error: ${e.message}`); process.exit(1); }
  }
  process.on("SIGTERM", () => { try { fs.unlinkSync(LOCK); } catch { }; log("sigterm — shutting down"); process.exit(0); });
  process.on("exit", () => { try { if (fs.readFileSync(LOCK, "utf8").trim() === String(process.pid)) fs.unlinkSync(LOCK); } catch { } });
  log(`babysitter started (pid ${process.pid})`);
}

// ---------- helpers ----------
const httpUp = (port) => fetch(`http://127.0.0.1:${port}/`, { cache: "no-store", signal: AbortSignal.timeout(2500) }).then(r => true).catch(() => false);
const portBound = (port) => new Promise(res => { const s = net.connect({ port, host: "127.0.0.1" }, () => { s.destroy(); res(true); }); s.on("error", () => res(false)); setTimeout(() => { s.destroy(); res(false); }, 1500); });

function listenerPid(port) {
  try {
    const out = Bun.spawnSync(["ss", "-tlnp", `sport = :${port}`], { stdout: "pipe" }).stdout.toString();
    const m = out.match(/pid=(\d+)/);
    return m ? Number(m[1]) : null;
  } catch { return null; }
}
function isMeOrMine(pid) {
  if (!pid || pid === process.pid) return true;
  // walk up: if any ancestor is me, it's my subtree
  let p = pid, guard = 0;
  while (p > 1 && guard++ < 20) {
    try {
      const stat = fs.readFileSync(`/proc/${p}/stat`, "utf8");
      const ppid = Number(stat.split(") ")[1].split(" ")[1]);
      if (p === process.pid) return true;
      p = ppid;
    } catch { return false; }
  }
  return p === process.pid;
}
function treeRoot(pid) {
  // walk to the topmost ancestor below init (1) and below myself
  let p = pid, prev = pid, guard = 0;
  while (p > 1 && guard++ < 30) {
    try {
      const stat = fs.readFileSync(`/proc/${p}/stat`, "utf8");
      const ppid = Number(stat.split(") ")[1].split(" ")[1]);
      if (ppid === 1 || ppid === process.pid) return prev;
      prev = p; p = ppid;
    } catch { return prev; }
  }
  return prev;
}
function treeRssMB(rootPid) {
  let total = 0;
  try {
    // sum RSS of the root and all descendants via /proc scan
    const pids = [rootPid];
    const stack = [rootPid];
    while (stack.length) {
      const cur = stack.pop();
      for (const dir of fs.readdirSync("/proc").filter(d => /^\d+$/.test(d))) {
        try {
          const stat = fs.readFileSync(`/proc/${dir}/stat`, "utf8");
          const ppid = Number(stat.split(") ")[1].split(" ")[1]);
          if (ppid === cur) { stack.push(Number(dir)); pids.push(Number(dir)); }
        } catch { }
      }
    }
    for (const p of pids) {
      try {
        const status = fs.readFileSync(`/proc/${p}/status`, "utf8");
        const m = status.match(/VmRSS:\s+(\d+) kB/);
        if (m) total += Number(m[1]) / 1024;
      } catch { }
    }
  } catch { }
  return total;
}
function killTree(pid) {
  try { process.kill(pid, "SIGTERM"); } catch { }
  setTimeout(() => { try { process.kill(pid, "SIGKILL"); } catch { } }, 4000);
}

const SPAWN = {
  next: { file: "bun", args: ["run", "dev"], cwd: ROOT },
  api: { file: "bun", args: ["--hot", "index.js"], cwd: path.join(MS, "api") },
  py: { file: "/home/z/.venv/bin/python3", args: ["-m", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"], cwd: path.join(MS, "analytics") },
};

const lastSpawn = {};
const unresponsiveSince = {};

async function spawnService(name) {
  const now = Date.now();
  if (lastSpawn[name] && now - lastSpawn[name] < 15000) return;
  lastSpawn[name] = now;
  const cfg = SPAWN[name];
  log(`${name} down — spawning ${cfg.file} ${cfg.args.join(" ")}`);
  const child = spawn(cfg.file, cfg.args, { cwd: cfg.cwd, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  try {
    // spawn logs live in the runtime dir, never next to traced sources
    const out = fs.openSync(name === "next" ? "/tmp/learnx-dev.log" : path.join(RT, name === "api" ? "api.out.log" : "analytics.out.log"), "a");
    const err = fs.openSync(name === "next" ? "/tmp/learnx-dev.err.log" : path.join(RT, name === "api" ? "api.err.log" : "analytics.err.log"), "a");
    child.stdout?.pipe(fs.createWriteStream("", { fd: out }));
    child.stderr?.pipe(fs.createWriteStream("", { fd: err }));
  } catch { }
  child.unref();
}

async function tick() {
  try { fs.writeFileSync(HB, String(Date.now())); } catch { }
  // babysitter.log maintenance
  try { const st = fs.statSync(LOG); if (st.size > 2_000_000) fs.renameSync(LOG, LOG + ".old"); } catch { }

  for (const [name, port] of [["next", 3000], ["api", 3001], ["py", 8000]]) {
    const http = await httpUp(port);
    const bound = http ? true : await portBound(port);
    if (http) {
      delete unresponsiveSince[name];
      if (name === "next") {
        // RSS guard: pre-empt kernel OOM kill
        const pid = listenerPid(port);
        if (pid && !isMeOrMine(pid)) {
          const root = treeRoot(pid);
          const rss = treeRssMB(root);
          if (rss > RSS_LIMIT_MB) {
            log(`next tree rss ${Math.round(rss)}MB > ${RSS_LIMIT_MB}MB — restarting tree (root ${root})`);
            killTree(root);
            await new Promise(r => setTimeout(r, 3000));
            await spawnService("next");
          } else if (rss > RSS_WARN_MB) {
            log(`next tree rss ${Math.round(rss)}MB approaching limit (warn ${RSS_WARN_MB}MB)`);
          }
        }
      }
      continue;
    }
    if (bound) {
      // port bound but not answering — wedge detector (3 min)
      unresponsiveSince[name] = unresponsiveSince[name] || Date.now();
      if (Date.now() - unresponsiveSince[name] > 180000) {
        log(`${name} port bound but unresponsive for 3min — restarting`);
        const pid = listenerPid(port);
        if (pid && !isMeOrMine(pid)) { killTree(treeRoot(pid)); await new Promise(r => setTimeout(r, 2500)); }
        delete unresponsiveSince[name];
        await spawnService(name);
      }
      continue;
    }
    // api/py: give the in-Next.js watchdog one tick (10s) to revive first
    if (name !== "next") {
      await new Promise(r => setTimeout(r, 10000));
      if (await httpUp(port)) continue;
    }
    await spawnService(name);
  }
}

async function main() {
  if (STATUS_MODE) return;
  // touch maintenance stop file support
  for (;;) {
    if (fs.existsSync(path.join(MS, "babysitter.stop"))) { log("babysitter.stop found — exiting"); try { fs.unlinkSync(LOCK); fs.unlinkSync(path.join(MS, "babysitter.stop")); } catch { } process.exit(0); }
    await tick().catch(e => log(`tick error: ${e?.message}`));
    await new Promise(r => setTimeout(r, 10000));
  }
}
main();

// CLI status
if (process.argv.includes("--status")) {
  (async () => {
    const next = await httpUp(3000), api = await httpUp(3001), py = await httpUp(8000);
    const nextPid = listenerPid(3000);
    const rss = nextPid ? Math.round(treeRssMB(treeRoot(nextPid))) : null;
    console.log(JSON.stringify({
      pid: process.pid, when: new Date().toISOString(),
      services: [
        { name: "next", port: 3000, http: next, bound: next || await portBound(3000), listenerPid: nextPid, treeRssMB: rss, rssLimitMB: RSS_LIMIT_MB },
        { name: "api", port: 3001, http: api, bound: api || await portBound(3001) },
        { name: "py", port: 8000, http: py, bound: py || await portBound(8000) },
      ],
    }, null, 2));
    process.exit(0);
  })();
}
