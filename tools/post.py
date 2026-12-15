#!/usr/bin/env python3
"""TIANGONG render finishing: subtle bloom, vignette, grain, sharpening + web export.

Art mode:
    .venv/bin/python tools/post.py --input renders/raw/obs-hero-raw.png \
        --out renders/obs-hero.png --web web/public/assets/renders/obs-hero.jpg --kind art
Pass mode (no cinematic finish, just optimize/resize):
    .venv/bin/python tools/post.py --input renders/raw/obs-clay-raw.png \
        --out renders/obs-clay.png --web web/public/assets/renders/obs-clay.jpg --kind pass
"""
import argparse
import os
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance, ImageChops


def gaussian_blur_np(arr, radius):
    """Fast approximate gaussian blur using PIL on a float buffer (through 8-bit)."""
    img = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))
    return np.asarray(img.filter(ImageFilter.GaussianBlur(radius=radius))).astype(np.float32) / 255.0


def finish_art(img, bloom=0.16, bloom_threshold=0.70, bloom_radius=26.0,
               bloom_radius2=64.0, vignette=0.20, grain=0.016,
               contrast=1.035, saturation=1.03, sharpen=0.35,
               warmth=0.0, seed=2026):
    arr = np.asarray(img.convert("RGB")).astype(np.float32) / 255.0
    h, w, _ = arr.shape

    # --- bloom: threshold highlights, blur at two scales, screen-blend ---
    if bloom > 0:
        luma = 0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]
        m = np.clip((luma - bloom_threshold) / max(1e-5, 1.0 - bloom_threshold), 0.0, 1.0)
        m = m * m * (3.0 - 2.0 * m)
        hi = arr * m[..., None]
        # downscale for fast large-radius blur
        small = Image.fromarray(np.clip(hi * 255, 0, 255).astype(np.uint8)).resize((max(1, w // 2), max(1, h // 2)), Image.BILINEAR)
        s_arr = np.asarray(small).astype(np.float32) / 255.0
        b1 = gaussian_blur_np(s_arr, bloom_radius * 0.5)
        b2 = gaussian_blur_np(s_arr, bloom_radius2 * 0.5)
        blur = (0.55 * b1 + 0.45 * b2)
        blur = np.asarray(Image.fromarray(np.clip(blur * 255, 0, 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)).astype(np.float32) / 255.0
        glow = np.clip(blur * bloom * 2.2, 0.0, 1.0)
        arr = 1.0 - (1.0 - arr) * (1.0 - glow)  # screen

    # --- gentle tone / colour ---
    if warmth != 0:
        arr[..., 0] *= (1.0 + warmth)
        arr[..., 2] *= (1.0 - warmth)
    out_img = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))
    if contrast != 1.0:
        out_img = ImageEnhance.Contrast(out_img).enhance(contrast)
    if saturation != 1.0:
        out_img = ImageEnhance.Color(out_img).enhance(saturation)
    if sharpen > 0:
        out_img = out_img.filter(ImageFilter.UnsharpMask(radius=2.2, percent=int(sharpen * 100), threshold=2))
    arr = np.asarray(out_img).astype(np.float32) / 255.0

    # --- vignette (soft, cinematic) ---
    if vignette > 0:
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        cx, cy = (w - 1) / 2.0, (h - 1) / 2.0
        r = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / math_hypot(cx, cy)
        v = 1.0 - vignette * np.clip((r - 0.35) / 0.65, 0.0, 1.0) ** 1.8
        arr *= v[..., None]

    # --- fine film grain (luma-weighted, not in deepest shadows) ---
    if grain > 0:
        rng = np.random.default_rng(seed)
        n = rng.normal(0.0, 1.0, size=(h, w)).astype(np.float32)
        n = np.asarray(Image.fromarray(np.clip(n * 48 + 128, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.55))).astype(np.float32) / 255.0
        n = (n - 0.5) / (48.0 / 255.0)
        luma = 0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]
        wgt = np.clip(0.35 + 0.65 * luma, 0.0, 1.0)
        arr = arr + np.clip(n * grain * wgt, -0.08, 0.08)[..., None]

    arr = np.clip(arr, 0.0, 1.0)
    return Image.fromarray((arr * 255.0 + 0.5).astype(np.uint8), "RGB")


def math_hypot(a, b):
    return (a * a + b * b) ** 0.5


def resize_max(img, max_w):
    w, h = img.size
    if w <= max_w:
        return img
    nh = round(h * max_w / w)
    return img.resize((max_w, nh), Image.LANCZOS)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--web", default=None)
    ap.add_argument("--kind", choices=["art", "pass"], default="art")
    ap.add_argument("--bloom", type=float, default=0.16)
    ap.add_argument("--bloom-threshold", type=float, default=0.70)
    ap.add_argument("--bloom-radius", type=float, default=26.0)
    ap.add_argument("--vignette", type=float, default=0.20)
    ap.add_argument("--grain", type=float, default=0.016)
    ap.add_argument("--contrast", type=float, default=1.035)
    ap.add_argument("--saturation", type=float, default=1.03)
    ap.add_argument("--sharpen", type=float, default=0.35)
    ap.add_argument("--warmth", type=float, default=0.0)
    ap.add_argument("--web-width", type=int, default=None)
    ap.add_argument("--jpg-quality", type=int, default=88)
    ap.add_argument("--seed", type=int, default=2026)
    args = ap.parse_args()

    img = Image.open(args.input).convert("RGB")
    if args.kind == "art":
        out = finish_art(img, bloom=args.bloom, bloom_threshold=args.bloom_threshold,
                         bloom_radius=args.bloom_radius, vignette=args.vignette,
                         grain=args.grain, contrast=args.contrast,
                         saturation=args.saturation, sharpen=args.sharpen,
                         warmth=args.warmth, seed=args.seed)
    else:
        out = img
    if args.kind == "pass":
        # pass images are diagnostic: keep colours untouched
        pass

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    out.save(args.out, optimize=True)
    print(f"[post] {args.out}: {out.size[0]}x{out.size[1]} ({os.path.getsize(args.out)/1e6:.2f} MB)")

    if args.web:
        os.makedirs(os.path.dirname(os.path.abspath(args.web)), exist_ok=True)
        web_w = args.web_width or (1920 if args.kind == "art" else 1440)
        web = resize_max(out, web_w)
        if args.kind == "art":
            # tiny extra web sharpening after downscale
            web = web.filter(ImageFilter.UnsharpMask(radius=1.0, percent=35, threshold=2))
        web.save(args.web, quality=args.jpg_quality, optimize=True, progressive=True, subsampling=1)
        print(f"[post] {args.web}: {web.size[0]}x{web.size[1]} ({os.path.getsize(args.web)/1e6:.2f} MB)")


if __name__ == "__main__":
    main()
