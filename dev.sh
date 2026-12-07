#!/usr/bin/env bash
# Start the API (port 8000) and the Vite dev server (port 5173) together.
set -e
cd "$(dirname "$0")"
if [ ! -d backend/.venv ]; then
  python3 -m venv backend/.venv
  backend/.venv/bin/pip install -r backend/requirements.txt -r backend/requirements-dev.txt
fi
[ -d frontend/node_modules ] || (cd frontend && npm install)
(cd backend && [ -f .env ] && set -a && . ./.env && set +a; .venv/bin/uvicorn app.main:app --reload --port 8000) &
API=$!
trap 'kill $API' EXIT
cd frontend && npm run dev
