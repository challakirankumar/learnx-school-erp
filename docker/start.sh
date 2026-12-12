#!/bin/sh
# LearnX container entrypoint: database → analytics (optional) → web + API.
set -eu

DATA="${LEARNX_DATA_DIR:-/data}"
mkdir -p "$DATA"

# 1) Live database: restored from the bundled demo snapshot on first start only.
#    Mount a persistent volume at $DATA to keep changes across restarts/redeploys.
if [ ! -s "$DATA/school.db" ]; then
  echo "[start] restoring demo database into $DATA/school.db"
  gunzip -c /app/db/school.db.gz > "$DATA/school.db.tmp"
  mv "$DATA/school.db.tmp" "$DATA/school.db"
  rm -f "$DATA/school.db-wal" "$DATA/school.db-shm"
fi
export LEARNX_DB="$DATA/school.db"

# 2) Python analytics (AI insights, forecasts, report engines, transcripts) on a
#    private port. Set LEARNX_ANALYTICS=off to skip it; the Express API then serves
#    its mirrored report endpoints.
if [ "${LEARNX_ANALYTICS:-on}" != "off" ] && [ -z "${LEARNX_ANALYTICS_URL:-}" ]; then
  (
    cd /app/mini-services/analytics
    while true; do
      /opt/venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8000 --log-level warning || true
      echo "[start] analytics exited — restarting in 5s"
      sleep 5
    done
  ) &
fi

# 3) Also answer on 3000/8080 when the platform assigned another $PORT, so a public
#    domain pointed at either port reaches the app.
node /app/docker/port-bridge.mjs &

# 4) Next.js standalone server; it loads the Express API in-process on boot.
cd /app
exec node server.js
