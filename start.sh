#!/usr/bin/env bash
set -euo pipefail

PY="${PYTHON_BIN:-python3}"
"$PY" -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 &
BACK_PID=$!
trap 'kill $BACK_PID 2>/dev/null || true' EXIT

cd frontend
npm run dev
