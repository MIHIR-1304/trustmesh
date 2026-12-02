#!/bin/sh
set -e

cd /app/backend
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 &
BACKEND_PID=$!

# Wait briefly for backend to accept connections before starting Next.js
i=0
while [ "$i" -lt 30 ]; do
  if .venv/bin/python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=1)" >/dev/null 2>&1; then
    break
  fi
  i=$((i + 1))
  sleep 0.5
done

trap "kill $BACKEND_PID 2>/dev/null || true" EXIT INT TERM

cd /app/frontend
exec node node_modules/next/dist/bin/next start -H 0.0.0.0 -p "${PORT:-3000}"
