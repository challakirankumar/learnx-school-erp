// LearnX instrumentation entry — Next compiles this for every runtime; the
// service supervisor itself is Node-only, so it is loaded via a guarded
// dynamic import (canonical Next pattern).
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node");
  }
}
