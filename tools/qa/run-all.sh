#!/usr/bin/env bash
# TIANGONG QA — one-shot run: isolated build → local server → browser suites →
# static asset integrity → screenshot pixel analysis. Stops the server on exit.
#
#   tools/qa/run-all.sh [suite]        # suite = all | desktop | mobile | static | reduced
#   QA_OUT=docs/qa/baseline tools/qa/run-all.sh desktop
#
# Never touches web/dist (the delivery build) or ports 4173/4174.
set -uo pipefail
cd "$(dirname "$0")/../.."
ROOT="$(pwd)"
SUITE="${1:-all}"
OUT="${QA_OUT:-docs/qa/final}"
PORT="${QA_PORT:-4175}"
case "$OUT" in /*) ;; *) OUT="$ROOT/$OUT" ;; esac
mkdir -p "$OUT"

echo "== build web/dist-qa =="
npx vite build --outDir dist-qa --emptyOutDir || { echo "BUILD FAILED"; exit 1; }

echo "== serve $ROOT/web/dist-qa on 127.0.0.1:$PORT =="
python3 -m http.server "$PORT" -d web/dist-qa --bind 127.0.0.1 >/tmp/tiangong-qa-server.log 2>&1 &
SERVER_PID=$!
cleanup() { kill "$SERVER_PID" 2>/dev/null; wait "$SERVER_PID" 2>/dev/null; }
trap cleanup EXIT
for i in $(seq 1 40); do
  if curl -s -o /dev/null "http://127.0.0.1:$PORT/"; then break; fi
  sleep 0.25
done

echo "== browser suites: $SUITE =="
QA_BASE_URL="http://127.0.0.1:$PORT/" QA_OUT="$OUT" tools/chromium_env.sh node tools/qa/qa-run.mjs --suite="$SUITE" --out="$OUT"
echo "== static asset integrity =="
.venv/bin/python tools/qa/qa_assets.py --out "$OUT"
if [ "$SUITE" = "all" ] || [ "$SUITE" = "desktop" ]; then
  echo "== screenshot pixel analysis =="
  .venv/bin/python tools/qa/analyze_shots.py --out "$OUT"
fi
echo "== done → $OUT =="
