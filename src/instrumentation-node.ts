/**
 * LearnX server start-up (Node runtime only — loaded from instrumentation.ts).
 *
 * On long-running servers (`next start`, the standalone server in Docker / Railway /
 * Cloudflare Containers) the Express API is started eagerly at boot so the first
 * request is fast. On serverless hosts the API starts lazily on the first /api
 * request instead (src/app/api/[...path]/route.ts).
 */
import { ensureApi } from "./server/learnx-api";

const serverless = !!process.env.AWS_LAMBDA_FUNCTION_NAME;
const optedOut = (process.env.LEARNX_API_MODE || "").toLowerCase() === "external";
const buildPhase = process.env.NEXT_PHASE === "phase-production-build";

if (!serverless && !optedOut && !buildPhase) {
  ensureApi().catch((e) => console.error("[learnx] boot error:", e?.message || e));
}
