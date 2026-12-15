#!/usr/bin/env bash
# Encode the TIANGONG trailer: frame sequence (PNG or JPEG) + 48 kHz WAV score
# → H.264 High / yuv420p / bt709 + AAC 256k, faststart MP4.
#
#   tools/trailer/encode.sh [frames_dir] [out_mp4] [wav] [start_number] [fps]
#
# Defaults: /tmp/tiangong-frames  video/tiangong-trailer.mp4  video/tiangong-score.wav  0  24
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
FF="$ROOT/.tools/ffmpeg-full/ffmpeg"
FRAMES="${1:-/tmp/tiangong-frames}"
OUT="${2:-$ROOT/video/tiangong-trailer.mp4}"
WAV="${3:-$ROOT/video/tiangong-score.wav}"
START="${4:-0}"
FPS="${5:-24}"

PAT=""
COLOR=""
if [ -f "$FRAMES/frame_0000.png" ]; then
  PAT="$FRAMES/frame_%04d.png"; COLOR="scale=out_color_matrix=bt709:out_range=tv:flags=lanczos,format=yuv420p"
elif [ -f "$FRAMES/frame_0000.jpg" ]; then
  PAT="$FRAMES/frame_%04d.jpg"; COLOR="scale=in_color_matrix=bt601:in_range=full:out_color_matrix=bt709:out_range=tv:flags=lanczos,format=yuv420p"
else
  echo "No frame_0000.png / frame_0000.jpg found in $FRAMES" >&2; exit 1
fi
mkdir -p "$(dirname "$OUT")"

"$FF" -y -hide_banner -loglevel warning -stats \
  -framerate "$FPS" -start_number "$START" -i "$PAT" \
  -i "$WAV" \
  -vf "$COLOR" \
  -c:v libx264 -preset "${X264_PRESET:-slow}" -crf 17 -profile:v high -level 4.2 -g 48 -bf 3 \
  -x264-params "keyint=48:min-keyint=24:ref=5:aq-mode=3:aq-strength=0.9" \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv \
  -c:a aac -b:a 256k -ar 48000 -ac 2 \
  -map 0:v:0 -map 1:a:0 \
  -shortest -movflags +faststart \
  -metadata title="TIANGONG · 造物图志 — Atlas of Procedural Worlds" \
  -metadata artist="TIANGONG · 天工 — Procedural Exhibition" \
  -metadata comment="Film, typography and score generated procedurally. Four worlds: 悬星台 / 晶生 / 浑天 / 云田." \
  "$OUT"
echo "encoded → $OUT"
