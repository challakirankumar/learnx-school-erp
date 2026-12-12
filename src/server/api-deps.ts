/**
 * File-tracing manifest for the in-process Express API.
 *
 * The API (mini-services/api) is loaded at runtime with a dynamic import that the
 * bundler deliberately ignores, so Next's output file tracer cannot see the npm
 * packages it uses. Referencing them here (as externals — see
 * serverExternalPackages in next.config.ts) makes the tracer copy each package and
 * its dependencies into the deployment (.next/standalone, Vercel functions).
 *
 * This function is never called; it exists only to be traced.
 */
export function traceLearnxApiDependencies() {
  return [
    import("express"),
    import("cors"),
    import("qrcode"),
    import("xlsx"),
    import("ws"),
    import("nodemailer"),
    import("better-sqlite3"),
    import("@clerk/backend"),
    import("z-ai-web-dev-sdk"),
  ];
}

/** Every package above, for next.config.ts → serverExternalPackages. */
export const LEARNX_API_PACKAGES = [
  "express", "cors", "qrcode", "xlsx", "ws", "nodemailer", "better-sqlite3", "@clerk/backend", "z-ai-web-dev-sdk",
];
