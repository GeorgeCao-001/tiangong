#!/usr/bin/env python3
"""Finish the CHRYSALIS hero: downsample, dissolve reflection into the void, grade, export."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__)))
import numpy as np
from PIL import Image, ImageFilter
from post import finish_art

ROOT = "/home/george/dev/entertainment/tiangong"
RAW = os.path.join(ROOT, "renders/raw/crystal-hero-raw.png")
HERO = os.path.join(ROOT, "renders/crystal-hero.png")
WEB = os.path.join(ROOT, "web/public/assets/renders/crystal-hero.jpg")
DETAIL = os.path.join(ROOT, "renders/crystal-detail.png")
DETAIL_WEB = os.path.join(ROOT, "web/public/assets/renders/crystal-detail.jpg")

def bottom_dissolve(img, start=0.80, strength=0.96):
    arr = np.asarray(img.convert("RGB")).astype(np.float32) / 255.0
    h, w, _ = arr.shape
    # background colour sampled from the upper-side corners (dark ink/teal)
    corners = np.concatenate([arr[:40, :40].reshape(-1, 3), arr[:40, -40:].reshape(-1, 3)], axis=0)
    bg = np.median(corners, axis=0) * 0.72
    yy = np.arange(h, dtype=np.float32) / (h - 1)
    t = np.clip((yy - start) / (1.0 - start), 0.0, 1.0)
    t = t * t * (3.0 - 2.0 * t)
    fade = (t * strength)[:, None, None]
    arr = arr * (1.0 - fade) + bg[None, None, :] * fade
    return Image.fromarray((np.clip(arr, 0, 1) * 255.0 + 0.5).astype(np.uint8), "RGB")

def main():
    raw = Image.open(RAW).convert("RGB")
    print("raw", raw.size)
    # 3000x2000 -> 2400x1600 Lanczos (1.25x supersampling)
    hero = raw.resize((2400, 1600), Image.LANCZOS)
    hero = bottom_dissolve(hero, start=0.80, strength=0.97)
    out = finish_art(hero, bloom=0.16, bloom_threshold=0.64, bloom_radius=30.0,
                     bloom_radius2=72.0, vignette=0.24, grain=0.022,
                     contrast=1.045, saturation=1.08, sharpen=0.40, seed=2026)
    out.save(HERO, optimize=True)
    print("hero", HERO, out.size, round(os.path.getsize(HERO)/1e6, 2), "MB")
    web = out.resize((1920, 1280), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=1.0, percent=30, threshold=2))
    os.makedirs(os.path.dirname(WEB), exist_ok=True)
    web.save(WEB, quality=90, optimize=True, progressive=True, subsampling=1)
    print("web", WEB, web.size, round(os.path.getsize(WEB)/1e6, 2), "MB")
    # detail: close-up crop of bloom + core from the raw 3000x2000 capture
    dw, dh = 1600, 1200
    x0, y0 = 820, 90
    crop = raw.crop((x0, y0, x0 + dw, y0 + dh))
    crop = bottom_dissolve(crop, start=0.86, strength=0.85)
    det = finish_art(crop, bloom=0.14, bloom_threshold=0.66, bloom_radius=24.0,
                     bloom_radius2=56.0, vignette=0.22, grain=0.020,
                     contrast=1.045, saturation=1.07, sharpen=0.42, seed=2027)
    det.save(DETAIL, optimize=True)
    det_w = det.resize((1440, 1080), Image.LANCZOS)
    det_w.save(DETAIL_WEB, quality=90, optimize=True, progressive=True, subsampling=1)
    print("detail", DETAIL, det.size, round(os.path.getsize(DETAIL)/1e6, 2), "MB")

if __name__ == "__main__":
    main()
