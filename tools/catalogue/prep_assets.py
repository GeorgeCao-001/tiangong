#!/usr/bin/env python3
"""TIANGONG — Atlas of Procedural Worlds: prepare print assets for the catalogue.

Reads final masters from renders/ (and web/public/assets/renders as a secondary
source), converts them to PDF-friendly high-quality JPEGs in docs/catalogue/assets/,
and writes a manifest. Missing masters become clearly labelled ink placeholders so
the layout can be built before the last renders land.

Run:  .venv/bin/python tools/catalogue/prep_assets.py
Idempotent: re-run after new masters arrive to refresh assets.
"""
from __future__ import annotations

import json
import os
import sys
import time
from datetime import datetime, timezone

from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = "/home/george/dev/entertainment/tiangong"
RENDERS = os.path.join(ROOT, "renders")
WEB_RENDERS = os.path.join(ROOT, "web/public/assets/renders")
OUT = os.path.join(ROOT, "docs/catalogue/assets")
FONTS = os.path.join(ROOT, ".tools/fonts")

# name -> (kind, source stems tried in order)
# heroes and details land in renders/<stem>.png; passes may live in renders/ or web jpg
ASSETS = [
    # heroes — 3:2, 2400x1600
    ("obs-hero", "hero"), ("crystal-hero", "hero"),
    ("armillary-hero", "hero"), ("terraces-hero", "hero"),
    # passes — 1440x960
    ("obs-clay", "pass"), ("obs-wire", "pass"), ("obs-normal", "pass"),
    ("crystal-clay", "pass"), ("crystal-wire", "pass"), ("crystal-normal", "pass"),
    ("armillary-clay", "pass"), ("armillary-wire", "pass"), ("armillary-normal", "pass"),
    ("terraces-clay", "pass"), ("terraces-wire", "pass"), ("terraces-normal", "pass"),
    # details — optional, variable size
    ("obs-detail", "detail"), ("crystal-detail", "detail"),
    ("armillary-detail", "detail"), ("terraces-detail", "detail"),
    ("armillary-mech-detail", "detail"),
]

MAX_W = {"hero": 2400, "pass": 1440, "detail": 1800}
JPEG_Q = {"hero": 91, "pass": 89, "detail": 90}


def find_source(name: str) -> str | None:
    cands = [
        os.path.join(RENDERS, name + ".png"),
        os.path.join(RENDERS, name + ".jpg"),
        os.path.join(WEB_RENDERS, name + ".jpg"),
        os.path.join(WEB_RENDERS, name + ".png"),
    ]
    for p in cands:
        if os.path.exists(p) and os.path.getsize(p) > 4096:
            return p
    return None


def placeholder(name: str, kind: str, w: int, h: int) -> Image.Image:
    img = Image.new("RGB", (w, h), (11, 10, 9))
    d = ImageDraw.Draw(img)
    # faint ink gradient panel + hairline frame
    for y in range(h):
        t = y / max(1, h - 1)
        c = int(11 + 8 * (1 - abs(t - 0.5) * 2))
        d.line([(0, y), (w, y)], fill=(c, c - 1, c - 2))
    m = int(w * 0.035)
    d.rectangle([m, m, w - m, h - m], outline=(90, 76, 52), width=max(1, w // 800))
    m2 = m + max(4, w // 200)
    d.rectangle([m2, m2, w - m2, h - m2], outline=(50, 44, 34), width=1)
    try:
        f_cn = ImageFont.truetype(os.path.join(FONTS, "NotoSerifSC[wght].ttf"), int(w * 0.045))
        f_en = ImageFont.truetype(os.path.join(FONTS, "IBMPlexMono-Regular.ttf"), int(w * 0.013))
    except Exception:
        f_cn = f_en = ImageFont.load_default()
    label = "图版制作中"
    en = f"{name.upper()} — PLATE IN PREPARATION"
    bb = d.textbbox((0, 0), label, font=f_cn)
    d.text(((w - (bb[2] - bb[0])) / 2, h * 0.46), label, font=f_cn, fill=(201, 163, 92))
    bb2 = d.textbbox((0, 0), en, font=f_en)
    d.text(((w - (bb2[2] - bb2[0])) / 2, h * 0.46 + (bb[3] - bb[1]) + h * 0.03), en, font=f_en, fill=(154, 146, 130))
    return img


def convert(name: str, kind: str) -> dict:
    src = find_source(name)
    w = MAX_W[kind]
    if src:
        im = None
        for attempt in range(4):
            try:
                im = Image.open(src)
                im.load()
                break
            except Exception as e:  # file may still be landing / being written
                im = None
                if attempt == 3:
                    print(f"[assets] WARN {name}: cannot read {os.path.relpath(src, ROOT)} ({e}); using placeholder for now")
                else:
                    time.sleep(2.5)
        if im is None:
            src = None
    if src:
        if im.mode in ("RGBA", "LA", "P"):
            im = im.convert("RGBA")
            bg = Image.new("RGB", im.size, (11, 10, 9))
            bg.paste(im, mask=im.split()[-1])
            im = bg
        else:
            im = im.convert("RGB")
        if im.width > w:
            nh = round(im.height * w / im.width)
            im = im.resize((w, nh), Image.LANCZOS)
        dst = os.path.join(OUT, name + ".jpg")
        im.save(dst, "JPEG", quality=JPEG_Q[kind], optimize=True, progressive=False, subsampling=(0 if kind in ("hero", "detail") else 1))
        return {
            "name": name, "kind": kind, "placeholder": False,
            "source": os.path.relpath(src, ROOT),
            "width": im.width, "height": im.height,
            "bytes": os.path.getsize(dst),
            "source_bytes": os.path.getsize(src),
        }
    # placeholder: keep it small
    if kind == "hero":
        pw, ph = 1600, 1067
    elif kind == "pass":
        pw, ph = 960, 640
    else:
        pw, ph = 1200, 800
    im = placeholder(name, kind, pw, ph)
    dst = os.path.join(OUT, name + ".jpg")
    im.save(dst, "JPEG", quality=80, optimize=True, progressive=False)
    return {
        "name": name, "kind": kind, "placeholder": True, "source": None,
        "width": pw, "height": ph, "bytes": os.path.getsize(dst), "source_bytes": 0,
    }


def make_grain() -> None:
    """Tiled monochrome grain (RGBA) used at very low opacity on ink/paper pages.
    1600px tile shown at 160mm => ~0.10 mm grain (254 dpi), 4-6 tiles per page (PDF-friendly)."""
    import random
    random.seed(20261215)
    size = 1600
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    px = im.load()
    for y in range(size):
        for x in range(size):
            v = random.gauss(0, 1)
            if v > 1.1:
                px[x, y] = (239, 233, 220, min(26, int(7 + v * 9)))
            elif v < -1.1:
                px[x, y] = (0, 0, 0, min(30, int(8 + -v * 9)))
    im.save(os.path.join(OUT, "grain.png"), optimize=True)


def main() -> int:
    os.makedirs(OUT, exist_ok=True)
    records = []
    for name, kind in ASSETS:
        rec = convert(name, kind)
        records.append(rec)
        flag = "PLACEHOLDER" if rec["placeholder"] else "ok"
        print(f"[assets] {name:24s} {flag:11s} {rec['width']}x{rec['height']}  {rec['bytes']/1024:7.0f} KB  <- {rec['source'] or '—'}")
    make_grain()
    manifest = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "assets": {r["name"]: r for r in records},
    }
    with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    missing = [r["name"] for r in records if r["placeholder"]]
    print(f"\n[assets] {len(records) - len(missing)}/{len(records)} real; missing: {', '.join(missing) or 'none'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
