# LearnX School ERP

A school management system for two demo schools (Silver Oak High School ₹ · Bright Heritage ₦). It covers admissions, academics, LMS, students, staff, finance and accounting, operations, communication, reports, and the AI Command Centre.

| Layer | Technology | Where it runs |
| --- | --- | --- |
| Web app | Next.js 16 · React 19 · Tailwind 4 · shadcn/ui | the Next.js server |
| API | Express (`mini-services/api`) | **inside** the Next.js server process, on private port 127.0.0.1:3001 |
| Database | SQLite (`better-sqlite3` on Node, `bun:sqlite` on Bun), restored from `db/school.db.gz` | a writable data folder |
| Analytics | Python FastAPI (`mini-services/analytics`): AI insights, forecasts, PDF transcripts | 127.0.0.1:8000 in the Docker image (optional) |

The browser calls `/api/*` on the same origin. `src/app/api/[...path]/route.ts` forwards those calls to the Express API, which `src/server/learnx-api.ts` starts on demand. Because the whole app runs as one Node process, it deploys anywhere Node 22 or Docker runs.

**Demo sign-in:** `admin@silveroak.edu.in` / `demo123`. The principal, registrar, accounts and hod.science accounts at `@silveroak.edu.in` use the same password.

---

## Deploy

### Option A — Railway (recommended: full features + persistent data)

1. On [railway.com](https://railway.com), choose **New Project → Deploy from GitHub repo** and pick this repository. `railway.json` tells Railway to build the `Dockerfile` and health-check `/api/boot`.
2. Under **Settings → Networking**, click **Generate Domain**.
3. **Persistent data:** right-click the service, choose **Attach Volume**, and set the mount path to `/data`. Without a volume, every redeploy resets to the demo data.

No environment variables are needed. Railway sets `PORT`, which the app reads.

### Option B — Vercel

1. On [vercel.com](https://vercel.com), choose **Add New → Project** and import this repository. Keep the detected settings: `vercel.json` runs `npm ci` and `npm run build`.
2. Click **Deploy**.

How it runs: the `/api` function starts the Express API in-process on its first request (a cold start takes about 1 s) and restores the demo database into `/tmp`.

⚠️ **Vercel limits:**
- Serverless instances don't share a disk, so changes (marks, payments, new records) last only while an instance stays warm. They are not permanent. For real school use, deploy on Railway or Docker with a volume.
- The Python analytics service doesn't run on Vercel. Reports fall back to the Express versions, and the Python-only AI panels (insights, yield scores, defaulter scan, anomaly radar, lesson plan, PTM brief) will show errors. To get them, host the Docker image elsewhere and set `LEARNX_ANALYTICS_URL` to it.
- The live-classroom WebSocket can't run on Vercel.

### Option C — Cloudflare (Workers + Containers)

Cloudflare Workers and Pages can't run native SQLite, Express or a Python service directly. The app instead runs on **Cloudflare Containers**: a small Worker (`deploy/cloudflare/`) forwards every request to a container built from the same `Dockerfile`. This requires the Workers Paid plan.

```bash
cd deploy/cloudflare
```

```bash
npm install
```

```bash
npx wrangler login
```

```bash
npx wrangler deploy
```

You can also use the **Deploy to Cloudflare Containers** GitHub Action after adding the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets. Container disks are not persistent: data resets to the demo database when the container sleeps (`sleepAfter = "2h"` in `deploy/cloudflare/src/index.ts`).

### Option D — Any Docker host (VPS, Render, Fly.io, Kubernetes…)

```bash
docker build -t learnx-erp .
```

```bash
docker run -d -p 3000:3000 -v learnx-data:/data --name learnx learnx-erp
```

Each push to `main` also publishes a ready-made image to `ghcr.io/<owner>/<repo>:latest` (see `.github/workflows/docker-publish.yml`).

### GitHub Actions

| Workflow | What it does |
| --- | --- |
| `ci.yml` | Runs on every push and PR: installs, builds, starts the production server, and runs `scripts/smoke-test.mjs` (sign-in, dashboard, core modules). It also builds the Docker image and smoke-tests the container. |
| `docker-publish.yml` | Pushes the image to GitHub Container Registry on `main` and on `v*` tags. |
| `deploy-cloudflare.yml` | Deploys to Cloudflare Containers when run manually. |

GitHub Pages can't host this app because it needs a server. Vercel and Railway deploy automatically from GitHub once the repository is connected.

---

## Configuration

Every variable is optional; see `.env.example`. The most useful ones:

| Variable | Purpose |
| --- | --- |
| `LEARNX_DATA_DIR` | Where the live database and uploads live (`/data` in Docker, `/tmp/learnx` on Vercel) |
| `LEARNX_ANALYTICS_URL` | Use a Python analytics service hosted elsewhere |
| `LEARNX_MODEL_PROVIDER`, `LEARNX_MODEL_BASE_URL`, `LEARNX_MODEL_API_KEY`, `LEARNX_MODEL_NAME` | Put an LLM behind the AI Command Centre (rules-only without them) |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clerk sign-in for parent alert links |
| `CLERK_BRIDGE_SECRET` | Change from the default in production if Clerk is used |

## Local development

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. The Express API starts in-process automatically. Optional extras:

```bash
npm run dev:analytics   # Python analytics on :8000 (pip install -r requirements.txt first)
```

```bash
LEARNX_API_MODE=external npm run dev   # with `npm run dev:api` (Bun hot reload) in another terminal
```

Production build and check:

```bash
npm run build
```

```bash
npm run start:standalone
```

```bash
npm run smoke
```

## Repository layout

```
src/                     Next.js app (pages, components, API proxy, in-process API host)
mini-services/api/       Express API (routes, Command Centre engine, cc-kit data)
mini-services/analytics/ Python FastAPI analytics + PDF engines
db/school.db.gz          Demo database snapshot (restored at first start)
Dockerfile, docker/      Production image (web + API + analytics)
railway.json, vercel.json, deploy/cloudflare/   Platform configs
.github/workflows/       CI, image publishing, Cloudflare deploy
kit-v10..12/, download/  AI Command Centre developer kits and readiness reports (docs)
.zscripts/, Caddyfile, mini-services/babysitter.js   Legacy files from the original dev sandbox (not used by these deployments)
```
