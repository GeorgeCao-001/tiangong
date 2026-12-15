#!/usr/bin/env python3
"""
Stage trailer assets from the exhibition masters into tools/trailer/assets/.

- Picks FINAL hero masters (renders/<chap>-hero.png) when present, otherwise
  the best available draft, and normalises everything to a 2400×1600 JPEG.
- Extracts the armillary turntable MP4 to a numbered JPEG frame sequence.
- Computes the real triangle total for the end credits from chapter metadata.
- Writes assets/manifest.json consumed by trailer.js.

Re-run any time (e.g. when final masters land) and then re-render frames:
    .venv/bin/python tools/trailer/prepare_assets.py
"""
from __future__ import annotations

import glob
import json
import os
import re
import shutil
import subprocess
import sys
import time

from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ASSETS = os.path.join(ROOT, 'tools', 'trailer', 'assets')
FFMPEG = os.path.join(ROOT, '.tools', 'ffmpeg-full', 'ffmpeg')
FFPROBE = os.path.join(ROOT, '.tools', 'ffmpeg-full', 'ffprobe')

HERO_TARGET = (2400, 1600)

CHAPTERS = [
    # key, final path, fallback candidates (first existing wins)
    ('obs', 'renders/obs-hero.png', [
        'scenes/observatory/iterations/r14-mid.png',
        'scenes/observatory/iterations/r13-post.png',
        'scenes/observatory/iterations/r12-post.png',
    ]),
    ('crystal', 'renders/crystal-hero.png', [
        'renders/raw/crystal-preview-1200.png',
        'renders/raw/crystal-preview-1200-post.jpg',
    ]),
    ('armillary', 'renders/armillary-hero.png', [
        'scenes/armillary/iterations/hero-t11-post.png',
        'scenes/armillary/iterations/hero-t10-post.png',
    ]),
    ('terraces', 'renders/terraces-hero.png', [
        'scenes/terraces/iterations/draft20_lookdev.png',
        'scenes/terraces/iterations/draft18.png',
    ]),
]


def latest(pattern):
    files = sorted(glob.glob(os.path.join(ROOT, pattern)), key=os.path.getmtime)
    return files[-1] if files else None


def stage_hero(key, final_rel, fallbacks, manifest):
    final_abs = os.path.join(ROOT, final_rel)
    src = None
    status = 'missing'
    if os.path.exists(final_abs):
        src = final_abs
        status = 'FINAL'
    else:
        for rel in fallbacks:
            if os.path.exists(os.path.join(ROOT, rel)):
                src = os.path.join(ROOT, rel)
                status = 'draft'
                break
    if src is None:
        raise SystemExit(f'No source image found for {key}')
    im = Image.open(src).convert('RGB')
    orig = im.size
    # fit to 3:2 2400×1600 canvas, cover-crop (masters are 3:2 already)
    if im.size != HERO_TARGET:
        im = ImageOps.fit(im, HERO_TARGET, method=Image.LANCZOS, centering=(0.5, 0.5))
    out = os.path.join(ASSETS, f'hero-{key}.jpg')
    im.save(out, 'JPEG', quality=93, subsampling=1, optimize=True, progressive=True)
    manifest['images'][key] = {
        'file': f'hero-{key}.jpg',
        'source': os.path.relpath(src, ROOT),
        'status': status,
        'source_size': list(orig),
        'mtime': time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(os.path.getmtime(src))),
    }
    print(f'[assets] {key:9s} <- {os.path.relpath(src, ROOT)}  ({status}, {orig[0]}x{orig[1]})')


def stage_turntable(manifest):
    candidates = ['video/armillary-turntable.mp4', 'web/public/assets/video/armillary-turntable.mp4']
    src = next((os.path.join(ROOT, c) for c in candidates if os.path.exists(os.path.join(ROOT, c))), None)
    if not src:
        manifest['turntable'] = {'available': False}
        print('[assets] turntable: not found yet (placeholder will be used)')
        return
    outdir = os.path.join(ASSETS, 'turntable')
    if os.path.isdir(outdir):
        shutil.rmtree(outdir)
    os.makedirs(outdir, exist_ok=True)
    probe = subprocess.run([FFPROBE, '-v', 'error', '-select_streams', 'v:0', '-show_entries',
                            'stream=width,height,r_frame_rate,nb_frames,duration', '-of', 'json', src],
                           capture_output=True, text=True)
    info = {}
    try:
        info = json.loads(probe.stdout)['streams'][0]
    except Exception:
        pass
    fps_txt = info.get('r_frame_rate', '24/1')
    try:
        num, den = fps_txt.split('/')
        fps = float(num) / float(den)
    except Exception:
        fps = 24.0
    # sample at 24 fps, 720×720 (enough for the 430 px insert; keeps frames light)
    cmd = [FFMPEG, '-y', '-v', 'error', '-i', src, '-vf', 'fps=24,scale=720:720:flags=lanczos',
           '-q:v', '2', os.path.join(outdir, 'f_%04d.jpg')]
    subprocess.run(cmd, check=True)
    frames = sorted(glob.glob(os.path.join(outdir, 'f_*.jpg')))
    manifest['turntable'] = {
        'available': True, 'source': os.path.relpath(src, ROOT), 'fps': 24,
        'frames': len(frames), 'runtime_s': round(len(frames) / 24.0, 3),
        'source_fps': round(fps, 3), 'source_size': [info.get('width'), info.get('height')],
    }
    print(f'[assets] turntable <- {os.path.relpath(src, ROOT)} ({len(frames)} frames @24fps)')


# ---------------------------------------------------------------------------
# Credits — real triangle totals from chapter metadata
# ---------------------------------------------------------------------------
def _load(path):
    try:
        with open(os.path.join(ROOT, path)) as f:
            return json.load(f)
    except Exception:
        return None


def _find_int(obj, keys):
    """Recursively find the first int under any of `keys`."""
    if isinstance(obj, dict):
        for k in keys:
            if k in obj and isinstance(obj[k], (int, float)) and not isinstance(obj[k], bool):
                return int(obj[k])
        for v in obj.values():
            r = _find_int(v, keys)
            if r is not None:
                return r
    elif isinstance(obj, list):
        for v in obj:
            r = _find_int(v, keys)
            if r is not None:
                return r
    return None


def compute_credits(manifest):
    counts = {}
    notes = {}

    # 01 observatory
    for path in ['renders/obs-meta.json', 'renders/observatory-meta.json', 'scenes/observatory/stats.json']:
        d = _load(path)
        if d:
            v = _find_int(d, ['triangles_total', 'total_triangles', 'triangles'])
            if v:
                counts['obs'] = v
                notes['obs'] = path
                break
    # 02 crystal (mesh derived from the SDF; hero itself is raymarched)
    d = _load('renders/crystal-meta.json')
    if d:
        v = _find_int(d.get('mesh', {}), ['triangles', 'total_triangles'])
        if v:
            counts['crystal'] = v
            notes['crystal'] = 'renders/crystal-meta.json (mesh, derived from 280³ SDF)'
    # 03 armillary — canonical set agreed with the site metas: sculpture triangles
    # (294,360). The studio set dressing (33,738) is excluded to match the site's
    # "scene render triangles" convention; total = 1,757,773.
    arm_total = None
    d = _load('renders/armillary-meta.json')
    if d and isinstance(d.get('triangles'), (int, float)):
        arm_total = int(d['triangles'])
        notes['armillary'] = 'renders/armillary-meta.json (sculpture triangles)'
    if arm_total is None:
        d = _load('scenes/armillary/stats.json')
        if d and isinstance(d.get('sculpture'), dict) and isinstance(d['sculpture'].get('triangles'), (int, float)):
            arm_total = int(d['sculpture']['triangles'])
            notes['armillary'] = 'scenes/armillary/stats.json (sculpture triangles)'
    if arm_total:
        counts['armillary'] = arm_total
    # 04 terraces
    for path in ['renders/terraces-meta.json', 'scenes/terraces/stats.json']:
        d = _load(path)
        if d:
            v = _find_int(d, ['triangles_total', 'total_triangles', 'triangles'])
            if v:
                counts['terraces'] = v
                notes['terraces'] = path
                break

    complete = all(k in counts for k in ('obs', 'crystal', 'armillary', 'terraces'))
    total = sum(counts.values()) if complete else None
    manifest['credits'] = {
        'triangles': counts,
        'sources': notes,
        'complete': complete,
        'total_triangles': total,
        'total_triangles_fmt': f'{total:,}' if total else '1,000,000+',
    }
    print('[assets] triangle counts:', counts, '=>', manifest['credits']['total_triangles_fmt'])


def main():
    os.makedirs(ASSETS, exist_ok=True)
    old_path = os.path.join(ASSETS, 'manifest.json')
    old = {}
    if os.path.exists(old_path):
        try:
            old = json.load(open(old_path))
        except Exception:
            old = {}
    manifest = {'generated': time.strftime('%Y-%m-%d %H:%M:%S'), 'images': {}, 'chapter_thumb': {}}
    for key, final_rel, fallbacks in CHAPTERS:
        stage_hero(key, final_rel, fallbacks, manifest)
        # also small 3:2 thumbs for the finale contact strip
        im = Image.open(os.path.join(ASSETS, f'hero-{key}.jpg'))
        th = ImageOps.fit(im, (720, 480), method=Image.LANCZOS)
        th.save(os.path.join(ASSETS, f'thumb-{key}.jpg'), 'JPEG', quality=90, optimize=True)
        manifest['chapter_thumb'][key] = f'thumb-{key}.jpg'
    stage_turntable(manifest)
    compute_credits(manifest)
    with open(old_path, 'w') as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
    finals = [k for k, v in manifest['images'].items() if v['status'] == 'FINAL']
    drafts = [k for k, v in manifest['images'].items() if v['status'] != 'FINAL']
    print(f'[assets] FINAL: {finals or "none"} | drafts: {drafts or "none"}')


if __name__ == '__main__':
    main()
