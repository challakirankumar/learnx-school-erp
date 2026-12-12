# LearnX School ERP — production image (Hugging Face Spaces, Railway, Render, Fly.io, Cloudflare Containers,
# any VPS / Kubernetes). One container runs everything:
#   • Next.js web app             :$PORT (default 3000)
#   • Express API (in-process)    127.0.0.1:3001
#   • Python analytics (FastAPI)  127.0.0.1:8000

# ---------- 1) dependencies ----------
FROM node:22-bookworm-slim AS deps
WORKDIR /app
# toolchain only used if better-sqlite3 has no prebuilt binary for the platform
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund

# ---------- 2) build ----------
FROM deps AS build
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN npm run build

# ---------- 3) runtime ----------
FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    LEARNX_DATA_DIR=/data \
    PYTHONUNBUFFERED=1

# Python + WeasyPrint (PDF transcripts/reports) system libraries, poppler for PNG export
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 python3-venv tini ca-certificates \
      libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 fonts-dejavu-core fonts-noto-core \
      poppler-utils \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt /tmp/requirements.txt
RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir -r /tmp/requirements.txt

WORKDIR /app
COPY --from=build /app/.next/standalone ./
COPY mini-services/analytics ./mini-services/analytics
COPY docker/start.sh /usr/local/bin/learnx-start
COPY docker/port-bridge.mjs ./docker/port-bridge.mjs

# Writable by any user id: Hugging Face Spaces (and some Kubernetes setups) run the
# container as a non-root user.
RUN mkdir -p /data /app/.next/cache && chmod -R a+rwX /data /app/.next/cache
EXPOSE 3000 8080
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/boot').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["learnx-start"]
