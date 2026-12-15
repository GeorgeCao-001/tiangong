#!/usr/bin/env bash
# TIANGONG · 天工 — serve the finished exhibition locally.
# Usage: ./serve.sh [port]   (default 4173)
set -euo pipefail
cd "$(dirname "$0")"
PORT="${1:-4173}"
echo "TIANGONG · 天工 — http://127.0.0.1:${PORT}"
exec python3 -m http.server "${PORT}" -d web/dist --bind 127.0.0.1
