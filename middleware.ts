import { NextResponse, type NextRequest } from "next/server";

// Clerk route protection for parent alert links (/alerts/<token>) delivered via
// SMS/email. Scoped to /alerts/* ONLY — no other route in the app passes through
// this middleware, so behaviour elsewhere is untouched.
//
// When Clerk keys are provisioned (.env: NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_…,
// CLERK_SECRET_KEY=sk_…) unauthenticated visitors are redirected to /sign-in and
// sent back after verifying (phone code / magic link — the flows parents use).
// When keys are absent the middleware is a pure passthrough and the alert link
// stays protected by its unique 48-character capability token.
const CLERK_ON =
  (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || "").startsWith("pk_") &&
  (process.env.CLERK_SECRET_KEY || "").startsWith("sk_");

type Guard = (req: NextRequest) => Promise<Response>;
let guard: Guard | null = null;

async function getGuard(): Promise<Guard> {
  if (!guard) {
    // Imported lazily so nothing Clerk-related executes when keys are absent.
    const { clerkMiddleware, createRouteMatcher } = await import("@clerk/nextjs/server");
    const isProtected = createRouteMatcher(["/alerts(.*)"]);
    const mw = clerkMiddleware(async (auth, req) => {
      if (isProtected(req)) await auth.protect();
    });
    guard = (req: NextRequest) => mw(req as any, undefined as any) as unknown as Promise<Response>;
  }
  return guard;
}

export async function middleware(req: NextRequest) {
  if (!CLERK_ON) return NextResponse.next();
  const g = await getGuard();
  return g(req);
}

export const config = {
  matcher: ["/alerts/:path*"],
};
