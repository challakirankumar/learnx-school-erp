"use client";
// Clerk sign-in for parents opening secure alert links (/alerts/<token>).
// Reached via the middleware redirect when Clerk keys are configured. When keys
// are not yet provisioned (sandbox / pre-setup), shows the setup guide instead —
// the ERP itself keeps its own login and is unaffected.
import * as React from "react";
import { SignIn, useAuth } from "@clerk/nextjs";

const CLERK_ON =
  (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || "").startsWith("pk_") &&
  (process.env.CLERK_SECRET_KEY || "").startsWith("sk_");

function SignInCard() {
  const { isLoaded } = useAuth();
  if (!isLoaded) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-slate-400">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#3048B8] border-t-transparent" />
        Loading secure sign-in…
      </div>
    );
  }
  return <SignIn signUpUrl="/sign-up" />;
}

export default function ClerkSignInPage() {
  const back = typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("redirect_url") || new URLSearchParams(window.location.search).get("redirectUrl")
    : null;
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F4F6FB] px-4 py-10">
      <div className="mb-5 flex items-center justify-center gap-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/learnx-logo.png" alt="LearnX" height={34} className="w-auto" style={{ height: 34 }} />
      </div>
      {CLERK_ON ? (
        <>
          <SignInCard />
          {back ? (
            <a href={back} className="mt-4 text-[12.5px] font-medium text-[#3048B8] hover:underline">
              ← Back to the attendance alert
            </a>
          ) : null}
        </>
      ) : (
        <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#D7DFED] bg-white shadow-[0_20px_60px_rgba(23,43,85,0.10)]">
          <div className="border-b border-[#D7DFED] bg-gradient-to-br from-[#EDF1FD] to-[#F3F0FB] px-6 py-4">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#172B55]">
              <span className="text-base">🔐</span> Secure parent sign-in
            </div>
            <div className="mt-0.5 text-[11.5px] text-slate-500">Authentication for attendance alert links — powered by Clerk</div>
          </div>
          <div className="px-6 py-5 text-[12.5px] leading-relaxed text-slate-600">
            <p>
              Parent alert links are delivered by SMS / email with a unique 48-character secure code.
              School-wide sign-in (via <a href="https://clerk.com/" target="_blank" rel="noreferrer" className="font-semibold text-[#3048B8] hover:underline">clerk.com</a>)
              activates as soon as the school provisions its Clerk keys:
            </p>
            <ol className="mt-3 list-decimal space-y-1.5 pl-5">
              <li>Create an application at <b>clerk.com</b> → copy the <b>Publishable</b> and <b>Secret</b> keys.</li>
              <li>Add them to the school server&apos;s <code className="rounded bg-[#F4F6FB] px-1.5 py-0.5 text-[11px]">.env</code> file
                (<code className="rounded bg-[#F4F6FB] px-1.5 py-0.5 text-[11px]">NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> and <code className="rounded bg-[#F4F6FB] px-1.5 py-0.5 text-[11px]">CLERK_SECRET_KEY</code>).</li>
              <li>Restart the LearnX services — this page becomes the live Clerk sign-in (phone code / magic link).</li>
            </ol>
            <p className="mt-3 text-[11.5px] text-slate-400">
              Setup status is visible to administrators in Settings → School Settings → Alert Delivery.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
