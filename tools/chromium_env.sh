#!/usr/bin/env bash
export LD_LIBRARY_PATH="/home/george/dev/entertainment/tiangong/.tools/sysroot/usr/lib/x86_64-linux-gnu:${LD_LIBRARY_PATH:-}"
export CHROME_BIN="/home/george/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome"
exec "$@"
