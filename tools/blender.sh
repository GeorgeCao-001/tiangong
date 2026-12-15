#!/usr/bin/env bash
export LD_LIBRARY_PATH="/home/george/dev/entertainment/tiangong/.tools/sysroot/usr/lib/x86_64-linux-gnu:${LD_LIBRARY_PATH:-}"
exec /home/george/dev/entertainment/tiangong/.tools/blender-4.3.2-linux-x64/blender "$@"
