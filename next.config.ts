import type { NextConfig } from "next";

// Packages used by the in-process Express API (see src/server/api-deps.ts). They are
// kept external (plain Node require at runtime) so the output file tracer ships them.
const LEARNX_API_PACKAGES = [
  "express", "cors", "qrcode", "xlsx", "ws", "nodemailer", "better-sqlite3", "@clerk/backend", "z-ai-web-dev-sdk",
];

// Files the Express API reads at runtime (its sources, the AI Command Centre kit, the
// learnx-cc agent and the compressed demo database). They are loaded dynamically, so
// they are listed explicitly for every server route that may boot the API.
const LEARNX_API_FILES = [
  "./mini-services/api/**/*",
  "./src/learnx-cc/src/**/*",
  "./db/school.db.gz",
];

const nextConfig: NextConfig = {
  // Self-contained server in .next/standalone (shipped by the Docker image that
  // Cloudflare Containers, Railway and any Docker host run).
  output: "standalone",
  serverExternalPackages: LEARNX_API_PACKAGES,
  outputFileTracingIncludes: {
    "/api/**/*": LEARNX_API_FILES,
    "/instrumentation": LEARNX_API_FILES,
  },
  outputFileTracingExcludes: {
    "*": [
      "./scripts/**",
      "./upload/**",
      "./skills/**",
      "./tool-results/**",
      "./examples/**",
      "./download/**",
      "./tests/**",
      "./kit-v10/**",
      "./kit-v11/**",
      "./kit-v12/**",
      "./agent-ctx/**",
      "./worklog.md",
      "./mini-services/api/node_modules/**",
      "./mini-services/api/routes/storage/**",
      "./mini-services/analytics/**",
      "./node_modules/typescript/**",
      "./node_modules/@img/**",
      "./node_modules/sharp/**",
    ],
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  // pptxgenjs (lesson slides, built in the browser) references node:fs / node:https in code
  // paths it never runs in a browser; map the "node:" scheme so the client bundle builds.
  webpack(config, { isServer, webpack }) {
    if (!isServer) {
      config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^node:/, (r: { request: string }) => { r.request = r.request.replace(/^node:/, ""); }));
      config.resolve.fallback = { ...(config.resolve.fallback || {}), fs: false, https: false, os: false, path: false };
    }
    return config;
  },
  reactStrictMode: false,
  devIndicators: false,
  async headers() {
    return [
      {
        // The app shell is a single-page document; never let an edge/CDN serve a
        // stale copy after a redeploy.
        source: "/",
        headers: [
          { key: "Cache-Control", value: "no-store, must-revalidate" },
          { key: "Surrogate-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
