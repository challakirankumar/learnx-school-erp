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
- [Deploy](#deploy): [Cloudflare](#1-cloudflare-workers--free-plan-recommended) · [Railway](#2-railway) · [Docker](#3-any-docker-host)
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
  subgraph CF[Cloudflare Workers — public URL]
    W[Worker<br/>cloudflare/worker.ts]
  end
  W -->|Free plan| C
  W -.->|Paid plan: Cloudflare Container| C
  subgraph C[LearnX server · Dockerfile · Hugging Face Space / Container / Railway / Docker]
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

### 1. Cloudflare Workers — free plan (recommended)

On the **Workers Free plan** the public site is your Worker
(`https://learnx.kamglobal.workers.dev`). It forwards every request to the
LearnX server, which runs from the same `Dockerfile` on a **free Hugging Face Docker Space**
(2 vCPU, 16 GB RAM). Visitors only ever see the workers.dev address. While the server wakes
up, they see a branded "Starting your school workspace" screen, and the app then opens on
its own.

> **Live setup:** `LEARNX_ORIGIN` in `wrangler.jsonc` points at the Railway service
> (see [Railway](#2-railway)). Any LearnX server URL works: Railway, a Hugging Face
> Space or your own Docker host.

**Hugging Face option, one-time setup (about 5 minutes, then about 15 minutes for the first build):**

1. **Cloudflare build settings.** Go to **Workers & Pages → learnx → Settings → Build**:

   | Setting | Value |
   | --- | --- |
   | Git branch | `main` |
   | Build command | *(leave empty)* |
   | Deploy command | `npx wrangler deploy` |

2. **Hugging Face account and token.** Sign up free at [huggingface.co](https://huggingface.co). Then go to
   **Settings → Access Tokens → Create new token**, choose type **Write**, and copy the `hf_…` value.
3. **GitHub secret.** In this repository, go to **Settings → Secrets and variables → Actions →
   New repository secret**. Name it `HF_TOKEN` and paste the token as the value.
4. **Deploy.** Go to **Actions → Deploy to Hugging Face → Run workflow**. The workflow:
   - creates the Space `<your-hf-username>/learnx-school-erp` and uploads the app
   - waits for the Docker build and smoke-tests the running server
   - writes the Space URL into `wrangler.jsonc` (`LEARNX_ORIGIN`) and pushes it, which makes Cloudflare redeploy the Worker
5. Open your workers.dev URL and sign in.

Every later push to `main` redeploys the Space automatically.

Things to know:
- A free Space sleeps after 48 hours without visitors. The next visit wakes it in about 1–2 minutes, behind the warm-up screen.
- The Space's disk is not persistent, so a restart restores the demo database.
- The Space is public, like this repository. To make it private, set the repository variable `HF_SPACE` if you want another name, make the Space private, and add a Worker secret `LEARNX_ORIGIN_TOKEN` holding a read token. The Worker sends it as a bearer token.

### 1b. Cloudflare Workers Paid — everything on Cloudflare

With **Workers Paid** ($5/month), the app can run inside a **Cloudflare Container** instead.
`wrangler.containers.jsonc` holds that setup.

1. Set the Workers Builds **Deploy command** to `npx wrangler deploy -c wrangler.containers.jsonc`.
2. Give the build's API token **Account → Containers → Edit**. Cloudflare's auto-created build token can't deploy Containers.
3. Retry the build.

Without both, the deploy stops with `…/containers/me) failed`. The container sleeps after one hour idle (`sleepAfter` in `cloudflare/worker.ts`).

### 2. Railway

1. Go to [railway.com](https://railway.com), choose **New Project → Deploy from GitHub repo**, and pick this repository. `railway.json` builds the `Dockerfile` and health-checks `/api/boot`.
2. Go to **Settings → Networking → Public Networking → Generate Domain**. The domain ends in `.up.railway.app`. The `.railway.internal` name is private and does not open in a browser. Port `8080` or `3000` both work, because the container answers on both.
3. **Attach a volume — required to keep data.** Without one, every redeploy (every push to `main`) resets the school database to the demo snapshot, and students, receipts or expenses added since are lost. Right-click the service, choose **Attach Volume**, and use any mount path (for example `/data`). The app finds it automatically and logs a warning at start-up when none is attached.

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
| `deploy-huggingface.yml` | Publishes the server to a Hugging Face Space on every push to `main` once the `HF_TOKEN` secret exists, and points the Worker at it. |
| `deploy-cloudflare.yml` | Manual deploy of the Worker from GitHub Actions, as an alternative to Workers Builds. |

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
| Sign-in shows **"Connecting to LearnX…"** forever, or `/api/boot` says *plain Worker (OpenNext)* | Cloudflare deployed only the web pages, without the server. Set the Workers Builds **Build command** to empty and the **Deploy command** to `npx wrangler deploy` (see [Cloudflare](#1-cloudflare-workers--free-plan-recommended)), then redeploy. |
| The warm-up screen says *"The LearnX server is not connected yet"* | `LEARNX_ORIGIN` in `wrangler.jsonc` is empty. Add the `HF_TOKEN` secret and run **Actions → Deploy to Hugging Face** (steps 2–4 above). |
| The "Deploy to Hugging Face" run fails | Open the Space on huggingface.co → **Logs**. A `401` means `HF_TOKEN` is missing or is not a **Write** token. |
| The deploy log ends with `…/containers/me) failed` | Container mode needs Workers Paid **and** a build token with **Containers: Edit**. On the Free plan use `wrangler.jsonc`, the default setup. |
| The first visit shows **"Starting your school workspace"** | Normal after the server slept. It opens on its own, in about 30 seconds on Cloudflare Containers and 1–2 minutes on a Hugging Face Space. |
| Data resets after a while | The host has no persistent disk. Use Railway or Docker with a volume at `/data`. |
| Anything else | Open `/api/boot` on your deployment. It reports whether the API and analytics are up and why not. |

## Repository layout

```
src/                       Next.js app — pages, components, /api proxy, in-process API host
mini-services/api/         Express API — routes, AI Command Centre engine, cc-kit data
mini-services/analytics/   Python FastAPI analytics and PDF engines
db/school.db.gz            Demo database snapshot (restored on first start)
cloudflare/worker.ts       Cloudflare Worker front door (forwards to the server or a Container)
wrangler.jsonc             Cloudflare config, Free plan (Worker → Hugging Face Space)
wrangler.containers.jsonc  Cloudflare config, Paid plan (Worker + Container)
deploy/huggingface/        Script that publishes the server to a Hugging Face Docker Space
Dockerfile, docker/        Production image (web + API + analytics)
railway.json               Railway config
scripts/                   Post-build packaging and the smoke test
.github/workflows/         CI, image publishing, Cloudflare deploy
kit-v10..12/, download/    AI Command Centre developer kits and readiness reports
```
