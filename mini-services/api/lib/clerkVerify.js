// Clerk authentication helpers for the Express API.
// Parents open alert links delivered over SMS/email (https://clerk.com/ sign-in).
// Keys live in .env (NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY / CLERK_SECRET_KEY).
// When keys are absent (not yet provisioned) the API reports clerk_required=false
// and alert links fall back to their unique 48-char capability token.
import fs from "node:fs";
import path from "node:path";
import { verifyToken } from "@clerk/backend";

/* Env resolution: process.env first; fall back to parsing the project .env
   (the Express service is spawned by the babysitter without a dotenv loader).
   Never throws — worst case returns empty strings. */
function envOrDotenv(name) {
  const fromProcess = process.env[name];
  if (fromProcess && fromProcess.trim()) return fromProcess.trim();
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), ".env"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && m[1] === name) {
        const v = m[2].replace(/^["']|["']$/g, "").trim();
        if (v) return v;
      }
    }
  } catch { /* .env missing → keys not configured */ }
  return "";
}

export function clerkKeys() {
  const publishable = envOrDotenv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY");
  const secret = envOrDotenv("CLERK_SECRET_KEY");
  // Real Clerk keys use pk_…/sk_… prefixes (pk_test, sk_live, …).
  const configured = publishable.startsWith("pk_") && secret.startsWith("sk_");
  return { publishable, secret, configured };
}

/* Verify "Authorization: Bearer <clerk session token>" against the Clerk instance.
   Returns { configured, authed, claims?, reason? }. */
export async function clerkSessionFromRequest(req) {
  const { secret, configured } = clerkKeys();
  if (!configured) return { configured: false, authed: false };
  const h = String(req.headers["authorization"] || "");
  const m = h.match(/^Bearer\s+(.+)$/i);
  if (!m) return { configured: true, authed: false, reason: "missing_session_token" };
  try {
    const claims = await verifyToken(m[1], { secretKey: secret });
    return { configured: true, authed: true, claims };
  } catch (e) {
    return { configured: true, authed: false, reason: "invalid_session_token", detail: e.message };
  }
}

/* Normalise a phone number for comparison (keep digits only, compare last 10). */
const phoneTail = (p) => String(p || "").replace(/\D/g, "").slice(-10);
const emailNorm = (e) => String(e || "").trim().toLowerCase();

/* Does the verified Clerk session belong to this alert's guardian?
   Clerk sessions expose phone_number / email_address claims for phone-code and
   magic-link sign-ins — the two flows parents use. A match on either is enough.
   When the guardian has no contact on file we accept any valid Clerk session
   (the school chose to deliver; the 48-char token already gates access). */
export function sessionMatchesGuardian(claims, guardian) {
  if (!claims) return false;
  const sessionPhone = phoneTail(claims.phone_number);
  const sessionEmail = emailNorm(claims.email_address || claims.email);
  if (sessionPhone && phoneTail(guardian?.phone) && sessionPhone === phoneTail(guardian.phone)) return true;
  if (sessionEmail && emailNorm(guardian?.email) && sessionEmail === emailNorm(guardian.email)) return true;
  const hasGuardianContact = phoneTail(guardian?.phone).length >= 10 || !!emailNorm(guardian?.email);
  if (!hasGuardianContact) return true; // nothing to match against → valid session suffices
  return false;
}
