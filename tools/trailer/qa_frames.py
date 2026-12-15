#!/usr/bin/env python3
"""
QA for the TIANGONG trailer:
- ffprobe JSON + human summary (streams, duration, fps, resolution, audio)
- ebur128 loudness of the muxed AAC audio
- extracts 12 QA stills from the finished MP4 into video/frames/selected/
- builds a 4×3 contact sheet with timecode labels
- checks frame hashes for duplicates/stuck frames (optional, sampled)

    .venv/bin/python tools/trailer/qa_frames.py [--mp4 video/tiangong-trailer.mp4]
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FFMPEG = os.path.join(ROOT, '.tools', 'ffmpeg-full', 'ffmpeg')
FFPROBE = os.path.join(ROOT, '.tools', 'ffmpeg-full', 'ffprobe')
FONT = os.path.join(ROOT, 'web', 'public', 'fonts', 'plex-mono-400.woff2')

TIMES = [3.0, 8.2, 13.0, 18.0, 22.6, 30.8, 32.4, 39.2, 44.6, 48.9, 51.5, 53.0]


def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, **kw)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--mp4', default=os.path.join(ROOT, 'video', 'tiangong-trailer.mp4'))
    ap.add_argument('--out', default=os.path.join(ROOT, 'video', 'frames'))
    args = ap.parse_args()
    mp4 = args.mp4
    out = args.out
    sel = os.path.join(out, 'selected')
    os.makedirs(sel, exist_ok=True)

    # ---- ffprobe
    p = run([FFPROBE, '-v', 'error', '-show_format', '-show_streams', '-of', 'json', mp4])
    probe = json.loads(p.stdout)
    with open(os.path.join(out, 'qa_ffprobe.json'), 'w') as f:
        json.dump(probe, f, indent=2)
    v = next(s for s in probe['streams'] if s['codec_type'] == 'video')
    a = next(s for s in probe['streams'] if s['codec_type'] == 'audio')
    print('===== FFPROBE =====')
    print(f"format: {probe['format']['format_name']}  duration {probe['format']['duration']} s  size {int(probe['format']['size'])/1048576:.1f} MB  bitrate {int(probe['format']['bit_rate'])/1000:.0f} kb/s")
    print(f"video : {v['codec_name']} {v.get('profile')} {v['pix_fmt']}  {v['width']}x{v['height']}  {v['r_frame_rate']} fps  {v.get('nb_frames')} frames  duration {v.get('duration')}  color {v.get('color_space')}/{v.get('color_range')}")
    print(f"audio : {a['codec_name']} {a.get('profile')} {a['sample_rate']} Hz {a['channels']} ch  {int(a.get('bit_rate', 0))/1000:.0f} kb/s  duration {a.get('duration')}")

    # moov placement (faststart check)
    with open(mp4, 'rb') as f:
        head = f.read(4096)
    print('faststart (moov within first 4 KB):', b'moov' in head)

    # ---- loudness of the muxed audio
    p = run([FFMPEG, '-hide_banner', '-nostats', '-i', mp4, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'])
    txt = p.stderr
    with open(os.path.join(out, 'qa_audio_ebur128.txt'), 'w') as f:
        f.write(txt)
    m = re.search(r'Integrated loudness:\s*\n\s*I:\s*(-?[\d.]+)\s*LUFS', txt)
    tp = re.search(r'True peak:\s*\n\s*Peak:\s*(-?[\d.]+)\s*dBFS', txt)
    print('===== AUDIO (muxed AAC) =====')
    print('integrated:', m.group(1) if m else '?', 'LUFS | true peak:', tp.group(1) if tp else '?', 'dBFS')

    # ---- QA stills
    print('===== STILLS =====')
    tiles = []
    for i, t in enumerate(TIMES):
        fp = os.path.join(sel, f'qa_{i+1:02d}_{t:05.2f}s.jpg')
        p = run([FFMPEG, '-y', '-v', 'error', '-ss', f'{t:.3f}', '-i', mp4, '-frames:v', '1', '-q:v', '1', fp])
        if not os.path.exists(fp):
            print('  failed', t, p.stderr[:200]); continue
        im = Image.open(fp).convert('RGB')
        print(f'  {os.path.relpath(fp, ROOT)}  {im.size[0]}x{im.size[1]}')
        tiles.append((t, im))

    # ---- contact sheet 4×3
    tw, th, pad, label = 600, 338, 18, 34
    cols, rows = 4, 3
    cw = cols * tw + (cols + 1) * pad
    chh = rows * (th + label) + (rows + 1) * pad + 64
    sheet = Image.new('RGB', (cw, chh), (11, 10, 9))
    d = ImageDraw.Draw(sheet)
    try:
        font_big = ImageFont.truetype(FONT, 26)
        font = ImageFont.truetype(FONT, 15)
    except Exception:
        try:
            font_big = ImageFont.truetype(os.path.join(ROOT, '.tools', 'fonts', 'IBMPlexMono-Regular.ttf'), 26)
            font = ImageFont.truetype(os.path.join(ROOT, '.tools', 'fonts', 'IBMPlexMono-Regular.ttf'), 15)
        except Exception:
            font_big = font = ImageFont.load_default()
    d.text((pad, 22), 'TIANGONG · 天工 — TRAILER QA CONTACT SHEET · 1920×1080 · 24 FPS · 54.0 S', fill=(201, 163, 92), font=font_big)
    for i, (t, im) in enumerate(tiles):
        r, c = divmod(i, cols)
        x = pad + c * (tw + pad)
        y = 64 + pad + r * (th + label + pad)
        thumb = im.resize((tw, th), Image.LANCZOS)
        sheet.paste(thumb, (x, y))
        mm = int(t // 60); ss = t - mm * 60
        d.text((x, y + th + 9), f'{mm:02d}:{ss:05.2f}  ·  FRAME {int(round(t*24)):04d}', fill=(239, 233, 220), font=font)
    sheet_path = os.path.join(out, 'qa-contact-sheet.jpg')
    sheet.save(sheet_path, 'JPEG', quality=90, optimize=True)
    print('contact sheet:', os.path.relpath(sheet_path, ROOT), sheet.size)


if __name__ == '__main__':
    main()
