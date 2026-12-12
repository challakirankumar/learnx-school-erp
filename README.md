<p align="center">
  <img src="public/learnx-logo.png" alt="LearnX" height="72">
</p>

<h1 align="center">LearnX School ERP</h1>

<p align="center">
  <b>The complete school operating system</b> — admissions to alumni, academics, LMS, staff,
  finance, communication and AI insights, in one application.
</p>

<p align="center">
  <a href="../../actions/workflows/ci.yml"><img alt="CI" src="../../actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs">
  <img alt="Node 22" src="https://img.shields.io/badge/Node-22-339933?logo=nodedotjs&logoColor=white">
  <img alt="Cloudflare" src="https://img.shields.io/badge/Cloudflare-Workers%20%2B%20Containers-F38020?logo=cloudflare&logoColor=white">
  <img alt="Docker" src="https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white">
</p>

---

## Contents

- [What's inside](#whats-inside)
- [Demo accounts](#demo-accounts)
- [Architecture](#architecture)
- [Deploy](#deploy): [Cloudflare](#1-cloudflare-workers--containers) · [Railway](#2-railway) · [Docker](#3-any-docker-host)
- [Local development](#local-development)
- [Configuration](#configuration)
- [Troubleshooting](#troubleshooting)
- [Repository layout](#repository-layout)

## What's inside

Two fully populated demo schools: **Silver Oak High School** (India, ₹, CBSE) with 2,500+ students and 150 staff, and **Bright Heritage** (Nigeria, ₦).

| Area | Highlights |
| --- | --- |
| **Admissions** | Enquiry → application → offer pipeline, online admission forms, document checks |
| **Academics** | Smart timetable, attendance, homework, syllabus & coverage tracker, exams, question papers, report cards, verified transcripts, board exports, Nigeria three-term results and Report Card Studio |
| **LMS** | Courses, assignments, submissions, live classroom |
| **Students & Staff** | 360° profiles, longitudinal progress, HRMS, payroll, staff attendance |
| **Finance** | Fees, invoices, receipts with QR verification, ledger, vouchers, payouts, 80C certificates |
| **Operations** | Transport and fleet, store and procurement, assets, events, wallet |
| **Communication** | Notices, parent alerts, consent-aware messaging |
| **AI Center** | AI Command Centre (plain-language actions with preview → approve → verified record), AI Academic Studio, agent matrix, risk insights and forecasts |
| **Control Tower** | Role dashboards, approvals inbox, audit readiness, data health |

## Demo accounts

All demo accounts use the password **`demo123`**. You can also click any of them on the sign-in screen.

| Role | Email |
| --- | --- |
| School Admin (every module) | `admin@silveroak.edu.in` |
| Principal | `principal@silveroak.edu.in` |
| Registrar | `registrar@silveroak.edu.in` |
| Accounts | `accounts@silveroak.edu.in` |
| Teacher / HOD | `hod.science@silveroak.edu.in` |

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|same origin| W
  subgraph CF[Cloudflare — optional front door]
    W[Worker<br/>cloudflare/worker.ts] --> C
  end
  subgraph C[One container · Dockerfile]
    N[Next.js 16 server<br/>:3000] -->|/api/* proxy| E[Express API<br/>127.0.0.1:3001]
    E --> D[(SQLite<br/>/data/school.db)]
    N -->|reports · AI| P[Python analytics<br/>127.0.0.1:8000]
  end
```

| Layer | Technology |
| --- | --- |
| Web app | Next.js 16 · React 19 · Tailwind CSS 4 · shadcn/ui |
| API | Express (`mini-services/api`), started **inside** the Next.js process by `src/server/learnx-api.ts` |
| Database | SQLite via `better-sqlite3`, restored from `db/school.db.gz` on first start |
| Analytics | Python FastAPI + WeasyPrint (`mini-services/analytics`): insights, forecasts, PDF reports |

The app is a stateful server with a real database. It runs anywhere a **Docker container** runs. A bare serverless function or a plain Cloudflare Worker can't run it.

## Deploy

### 1. Cloudflare (Workers + Containers)

`wrangler.jsonc` at the repository root deploys a Worker named **`learnx-school-erp`**. The Worker fronts one **Cloudflare Container** built from the `Dockerfile`.

While the container is waking from sleep, visitors see a branded "Starting your school workspace" screen. The app then opens on its own.

> **Requires the Workers Paid plan** ($5/month), because Containers are not available on the free plan.

**With Cloudflare's Git integration (Workers Builds):**

1. Go to **Cloudflare dashboard → Workers & Pages → learnx-school-erp → Settings → Build**. If you're starting fresh, use **Create → Import a repository** and pick this repo.
2. Enter these settings:

   | Setting | Value |
   | --- | --- |
   | Git branch | `main` |
   | Build command | *(leave empty)* |
   | Deploy command | `npx wrangler deploy` |
   | Root directory | `/` |

3. **Give the build token Containers access** (one time). Cloudflare's auto-created Workers Builds token can deploy Workers but **not Containers**. Without it the deploy stops with `A request to the Cloudflare API (/accounts/…/containers/me) failed`. To fix it:
   - In the same **Settings → Build** page, find **API token** and choose **Create new token**.
   - Keep the Workers permissions and add **Account → Containers → Edit**.
   - Save and select that token.
4. Push to `main`, or click **Retry build**. The first deploy builds the image and takes about 10–15 minutes. Later deploys reuse the cached layers.
5. Open `https://learnx-school-erp.<your-subdomain>.workers.dev`. The first visit wakes the container, which takes about 30 seconds.

**From GitHub Actions:** add the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets, then run **Actions → Deploy to Cloudflare**. Use either this or Workers Builds, not both.

**From your computer** (Docker must be running):

```bash
npx wrangler login
```

```bash
npm run deploy:cloudflare
```

How the container behaves:
- It sleeps after one hour without visitors (`sleepAfter` in `cloudflare/worker.ts`).
- Its disk is not persistent. When it sleeps, the next start restores the demo database.
- For permanent data, use Railway or Docker with a volume.

### 2. Railway

1. Go to [railway.com](https://railway.com), choose **New Project → Deploy from GitHub repo**, and pick this repository. `railway.json` builds the `Dockerfile` and health-checks `/api/boot`.
2. Go to **Settings → Networking → Generate Domain**.
3. To keep data across redeploys, right-click the service, choose **Attach Volume**, and set the mount path to **`/data`**.

No variables are needed. Railway's `PORT` is picked up automatically.

### 3. Any Docker host

This covers a VPS, Render, Fly.io, Kubernetes and similar hosts.

```bash
docker build -t learnx-erp .
```

```bash
docker run -d --name learnx -p 3000:3000 -v learnx-data:/data learnx-erp
```

Each push to `main` also publishes a ready-made image to `ghcr.io/<owner>/learnx-school-erp:latest`.

### CI/CD

| Workflow | What it does |
| --- | --- |
| `ci.yml` | Runs on every push and PR. It type-checks and bundles the Cloudflare Worker and builds the app. It then starts the production server and runs `scripts/smoke-test.mjs`, which covers sign-in for every demo role, dashboards and core modules. It also builds the Docker image and smoke-tests the container. |
| `docker-publish.yml` | Publishes the image to GitHub Container Registry on `main` and on `v*` tags. |
| `deploy-cloudflare.yml` | Manual deploy to Cloudflare Workers + Containers. |

## Local development

Requirements: Node 22. Python 3.11+ is optional, for analytics.

```bash
npm install
```

```bash
npm run dev
```

Open <http://localhost:3000>. The Express API starts in-process automatically.

| Command | Purpose |
| --- | --- |
| `npm run dev:analytics` | Python analytics on :8000. Run `pip install -r requirements.txt` first. |
| `npm run build` | Production build (`.next/standalone`) |
| `npm run start:standalone` | Run the production build |
| `npm run smoke` | End-to-end smoke test against a running server (`npm run smoke -- https://your-url`) |
| `npm run cf:check` | Type-check and bundle the Cloudflare Worker without deploying |

## Configuration

Every variable is optional (see `.env.example`).

| Variable | Purpose |
| --- | --- |
| `LEARNX_DATA_DIR` | Folder for the live database and uploads (`/data` in Docker) |
| `LEARNX_ANALYTICS_URL` | Use a Python analytics service hosted elsewhere |
| `LEARNX_MODEL_PROVIDER`, `LEARNX_MODEL_BASE_URL`, `LEARNX_MODEL_API_KEY`, `LEARNX_MODEL_NAME` | Connect an LLM to the AI Command Centre. Without them it runs on rules only. |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_BRIDGE_SECRET` | Clerk sign-in for parent alert links |

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Sign-in shows **"Connecting to LearnX…"** forever, or `/api/boot` says *plain Worker (OpenNext)* | Cloudflare deployed only the web pages, without the server. Set the Workers Builds **Build command** to empty and the **Deploy command** to `npx wrangler deploy` (see [Cloudflare](#1-cloudflare-workers--containers)), then redeploy. |
| The deploy log ends with `…/containers/me) failed`, or the site says *no container application* | The account isn't on Workers Paid, or the Workers Builds API token lacks **Containers: Edit**. See step 3 of [Cloudflare](#1-cloudflare-workers--containers). |
| The Cloudflare build fails with a *Containers / Paid plan* error | Upgrade to Workers Paid (**Workers & Pages → Plans**), or deploy to Railway instead. |
| The first visit shows **"Starting your school workspace"** | Normal after the container slept. It opens on its own in about 30 seconds. |
| Data resets after a while | The host has no persistent disk. Use Railway or Docker with a volume at `/data`. |
| Anything else | Open `/api/boot` on your deployment. It reports whether the API and analytics are up and why not. |

## Repository layout

```
src/                       Next.js app — pages, components, /api proxy, in-process API host
mini-services/api/         Express API — routes, AI Command Centre engine, cc-kit data
mini-services/analytics/   Python FastAPI analytics and PDF engines
db/school.db.gz            Demo database snapshot (restored on first start)
cloudflare/worker.ts       Cloudflare Worker + Container front door
wrangler.jsonc             Cloudflare deployment config
Dockerfile, docker/        Production image (web + API + analytics)
railway.json               Railway config
scripts/                   Post-build packaging and the smoke test
.github/workflows/         CI, image publishing, Cloudflare deploy
kit-v10..12/, download/    AI Command Centre developer kits and readiness reports
```
