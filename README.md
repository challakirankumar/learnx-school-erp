# LearnX School ERP

A two-school demo school management system (Silver Oak School ₹ · Bright Heritage ₦) — Next.js 16 + TypeScript front end, an Express JSON API, a SQLite datastore and the Edition 14 AI Command Centre.

This repository is the **Vercel deployment source**, assembled from the LearnX development workspace. The files were pushed through the GitHub API; the few pieces too large for that channel (listed below) are uploaded once via the web interface.

## What is already in this repository

- Application glue and Vercel runtime: `src/app/api/**` (the `/api` catch-all proxy and boot route), `src/server/vercel-api.ts`, `src/instrumentation*.ts`, `middleware.ts`
- Build + runtime config: `package.json`, `tsconfig.json`, `tailwind.config.ts`, `postcss.config.mjs`, `components.json`, `next.config.ts`, `vercel.json`, `.npmrc`, `eslint.config.mjs`, `prisma/schema.prisma`
- `vercel-dist/README.md` — what belongs in that folder

## One-time upload (web UI, drag & drop)

The remaining files ship in one download (`learnx-deploy.zip`). Extract it, then on github.com use **Add file → Upload files** in each location below and drag the listed items (a web upload is limited to 100 files per commit, which is why `src/components/school` is split into steps 3–4):

| # | Open this folder on github.com | Drag in (from the extracted zip) | Files |
| --- | --- | --- | --- |
| 1 | `src/` | the folders `app`, `lib`, `hooks`, `learnx-cc` — together | 63 |
| 2 | `src/components/` | the folders `ui` and `live` — together | 51 |
| 3 | `src/components/school/` | all **subfolders** (`academics`, `attendance`, `cms`, `dashboard`, `live`, `shell`, `staff`, `students`, `suite`, `views`) | 78 |
| 4 | `src/components/school/` | all **loose `.tsx` files** in the `school` folder | 38 |
| 5 | repository root | the `public` folder | 9 |
| 6 | repository root | `package-lock.json` | 1 |
| 7 | `vercel-dist/` | the three payload files (see `vercel-dist/README.md`) | 3 |

Each drag lands in one commit — nothing else to configure. The app builds only after steps 1–6; it runs only after step 7.

## Payload checksums (SHA-256)

| File | SHA-256 |
| --- | --- |
| `vercel-dist/mini-service-api-node.js` | `93f52b50fab3da27b71a75adac3df9d216ed57dc25f241a70da2c7d5106b9fd6` |
| `vercel-dist/school.db.gz` | `6537ce50488a11e37c50bd3b33f9e258aa50fb4b4b4477b5293eb2b75b839a8f` |
| `vercel-dist/cc-kit-payload.json` | `43753b693d2e66e16f827993be33bb45d06bd156c6e9627ee8d3254561edf6cf` |

## Deploy to Vercel

1. Sign in at [vercel.com](https://vercel.com) with the account connected to GitHub.
2. **Add New → Project**, import this repository (if it is not listed, click **Adjust GitHub App Permissions** and grant access to it).
3. Keep every detected setting — the framework preset is Next.js, the install uses `package-lock.json` + `.npmrc`, and the build command comes from `vercel.json` (`next build --webpack`). Click **Deploy**.
4. The first build runs `npm install` (with `prisma generate` as postinstall) and `next build --webpack` — a few minutes. The production URL is live when it finishes.

No environment variables are required.

## How the app runs on Vercel

- Pages are served by Next.js; `/api/*` reaches the Express API in-process: the catch-all `src/app/api/[...path]/route.ts` boots `src/server/vercel-api.ts`, which imports `vercel-dist/mini-service-api-node.js` (listening on `127.0.0.1:3001` inside the function instance) — same routing as the published package.
- At cold boot the SQLite database is restored from `vercel-dist/school.db.gz` to `/tmp` and the AI Command Centre kit is extracted from `vercel-dist/cc-kit-payload.json`.
- Writes (marks, payments, AI Command Centre runs) live for the lifetime of a warm instance; a new cold boot restores the snapshot, so the demo baseline always recovers.
- The Python analytics sidecar of the development workspace is not deployed; report endpoints are mirrored by the Express bridge.

## Development

This repository is the deployment source only. The development workspace (Bun + Python services, seeders, regression suites, evidence) is not part of it.
