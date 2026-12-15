#!/usr/bin/env python3
"""Generate vector ornaments / marks for the TIANGONG Atlas (SVG, print-safe).

Outputs into docs/catalogue/assets/:
  cover-seed.svg        faceted SDF seed with orbital rings (gold line-art emblem)
  armillary-ornament.svg  graduated ring study in brass
  contour-ornament.svg    terraced contour study in jade
  qr.svg                  QR code to the local exhibition
"""
from __future__ import annotations

import math
import os

from PIL import Image

ROOT = "/home/george/dev/entertainment/tiangong"
OUT = os.path.join(ROOT, "docs/catalogue/assets")
os.makedirs(OUT, exist_ok=True)

GOLD = "#C9A35C"
GOLD2 = "#E4C487"
INK = "#0B0A09"
VERM = "#D24B2A"


def write(name: str, svg: str) -> None:
    path = os.path.join(OUT, name)
    with open(path, "w", encoding="utf-8") as f:
        f.write(svg)
    print("[graphics]", name, len(svg), "bytes")


# --------------------------------------------------------------- cover seed --
def cover_seed() -> str:
    W, H = 440, 560
    cx, cy = 220, 300
    s = []
    s.append(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">')
    # NOTE: no SVG gradients here on purpose — Chromium's PDF backend rasterizes
    # gradient-filled SVG images at screen resolution. Flat fills + strokes stay vector.
    # vertical plumb line
    s.append(f'<line x1="{cx}" y1="26" x2="{cx}" y2="{H-30}" stroke="{GOLD}" stroke-width="0.6" stroke-opacity="0.18"/>')

    # ---- orbit ellipses + pearls
    def orbit(rx, ry, rot, sw, op, dash=""):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" transform="rotate({rot} {cx} {cy})" fill="none" stroke="{GOLD}" stroke-width="{sw}" stroke-opacity="{op}"{d}/>'

    s.append(orbit(186, 54, -24, 0.7, 0.42))
    s.append(orbit(186, 54, 24, 0.7, 0.28))
    s.append(orbit(160, 38, 70, 0.55, 0.2, "1.2 5"))
    # pearls on the orbits
    def on_orbit(rx, ry, rot, t):
        a = math.radians(t)
        th = math.radians(rot)
        x = cx + rx * math.cos(a) * math.cos(th) - ry * math.sin(a) * math.sin(th)
        y = cy + rx * math.cos(a) * math.sin(th) + ry * math.sin(a) * math.cos(th)
        return x, y

    for (rx, ry, rot, t, r, op) in [(186, 54, -24, 28, 3.4, 0.95), (186, 54, -24, 204, 2.2, 0.7),
                                    (186, 54, 24, 158, 3.0, 0.9), (186, 54, 24, 332, 2.0, 0.65),
                                    (160, 38, 70, 112, 1.6, 0.7)]:
        x, y = on_orbit(rx, ry, rot, t)
        s.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="{GOLD2}" fill-opacity="{op}"/>')

    # ---- faceted seed
    T = (220, 70)
    U = (176, 128); Up = (264, 128)
    L = (126, 204); Lp = (314, 204)
    M = (108, 292); Mp = (332, 292)
    L2 = (136, 384); L2p = (304, 384)
    B1 = (180, 452); B1p = (260, 452)
    B = (220, 498)
    # ridge nodes (slight asymmetry for an organic feel)
    r0 = T
    r1 = (217, 128); r2 = (224, 204); r3 = (218, 292); r4 = (222, 384); r5 = (219, 452); r6 = B

    def poly(pts, fill="none", fop=1.0, stroke=GOLD, sw=0.8, sop=0.85, close=True):
        d = " ".join(f"{p[0]},{p[1]}" for p in pts)
        tag = "polygon" if close else "polyline"
        return f'<{tag} points="{d}" fill="{fill}" fill-opacity="{fop}" stroke="{stroke}" stroke-width="{sw}" stroke-opacity="{sop}" stroke-linejoin="round"/>'

    def line(a, b, sw=0.6, op=0.55, dash=""):
        dd = f' stroke-dasharray="{dash}"' if dash else ""
        return f'<line x1="{a[0]}" y1="{a[1]}" x2="{b[0]}" y2="{b[1]}" stroke="{GOLD}" stroke-width="{sw}" stroke-opacity="{op}"{dd}/>'

    # filled facets (foil emboss suggestion) — flat gold tints, fully vector
    s.append(poly([T, U, r1], GOLD2, 0.13, "none", 0, 0))
    s.append(poly([r2, r3, M, L], GOLD2, 0.08, "none", 0, 0))
    s.append(poly([r2, r3, Mp, Lp], GOLD2, 0.05, "none", 0, 0))
    s.append(poly([r4, r5, B1p, L2p], GOLD2, 0.08, "none", 0, 0))
    s.append(poly([r4, r5, B1, L2], GOLD2, 0.04, "none", 0, 0))
    s.append(poly([r1, r2, U, L], GOLD2, 0.045, "none", 0, 0))

    # outline
    outline = [T, Up, Lp, Mp, L2p, B1p, B, B1, L2, M, L, U]
    s.append(poly(outline, "none", 0, GOLD2, 1.0, 0.95))

    # ridge
    s.append(f'<path d="M{r0[0]} {r0[1]} L{r1[0]} {r1[1]} L{r2[0]} {r2[1]} L{r3[0]} {r3[1]} L{r4[0]} {r4[1]} L{r5[0]} {r5[1]} L{r6[0]} {r6[1]}" fill="none" stroke="{GOLD2}" stroke-width="0.9" stroke-opacity="0.9"/>')

    # facet lines: ridge -> outline
    for (r, a), (_, b) in [((r1, U), (0, Up)), ((r2, L), (0, Lp)), ((r3, M), (0, Mp)), ((r4, L2), (0, L2p)), ((r5, B1), (0, B1p))]:
        s.append(line(r, a, 0.6, 0.6))
        s.append(line(r, b, 0.6, 0.6))
    # rim-to-rim diagonals (secondary, quieter)
    for a, b, op in [(U, L, 0.38), (Up, Lp, 0.38), (L, L2, 0.34), (Lp, L2p, 0.34),
                     (U, r3, 0.24), (Up, r3, 0.24), (M, r5, 0.24), (Mp, r5, 0.24),
                     (L2, B, 0.3), (L2p, B, 0.3), (L, r4, 0.2), (Lp, r4, 0.2)]:
        s.append(line(a, b, 0.5, op))
    # small inner "seed" glow
    s.append(f'<circle cx="{cx}" cy="300" r="26" fill="none" stroke="{GOLD2}" stroke-width="0.7" stroke-opacity="0.55"/>')
    s.append(f'<circle cx="{cx}" cy="300" r="17" fill="{GOLD2}" fill-opacity="0.10" stroke="{GOLD}" stroke-width="0.5" stroke-opacity="0.5"/>')
    s.append(f'<circle cx="{cx}" cy="300" r="4.2" fill="{GOLD2}" fill-opacity="0.95"/>')
    s.append(f'<line x1="{cx-52}" y1="300" x2="{cx-30}" y2="300" stroke="{GOLD}" stroke-width="0.5" stroke-opacity="0.5"/>')
    s.append(f'<line x1="{cx+30}" y1="300" x2="{cx+52}" y2="300" stroke="{GOLD}" stroke-width="0.5" stroke-opacity="0.5"/>')

    # scattered motes
    import random
    rnd = random.Random(71)
    for _ in range(26):
        x = rnd.uniform(40, W - 40); y = rnd.uniform(40, H - 40)
        if 100 < x < 340 and 70 < y < 500:
            continue
        r = rnd.choice([0.8, 0.9, 1.1, 1.4])
        s.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="{GOLD2}" fill-opacity="{rnd.uniform(0.25, 0.7):.2f}"/>')
    s.append('</svg>')
    return "\n".join(s)


# --------------------------------------------------------- armillary rings ---
def armillary() -> str:
    W = H = 460
    cx = cy = 230
    s = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">']
    s.append(f'<circle cx="{cx}" cy="{cy}" r="214" fill="none" stroke="{GOLD}" stroke-width="0.7" stroke-opacity="0.55"/>')
    # tick ring: 360 ticks (every degree) — dashes on a circle
    circ_deg = 2 * math.pi * 196
    s.append(f'<circle cx="{cx}" cy="{cy}" r="196" fill="none" stroke="{GOLD}" stroke-width="7" stroke-opacity="0.55" stroke-dasharray="0.55 {circ_deg/360 - 0.55:.3f}" transform="rotate(-90 {cx} {cy})"/>')
    circ_12 = 2 * math.pi * 196
    s.append(f'<circle cx="{cx}" cy="{cy}" r="180" fill="none" stroke="{GOLD}" stroke-width="9" stroke-opacity="0.75" stroke-dasharray="1.2 {circ_12/12 - 1.2:.3f}" transform="rotate(-90 {cx} {cy})"/>')
    # rings
    for r, sw, op in [(168, 2.2, 0.95), (150, 0.8, 0.6), (128, 1.4, 0.8), (104, 0.7, 0.55), (80, 1.1, 0.75), (52, 0.6, 0.5)]:
        s.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="{GOLD}" stroke-width="{sw}" stroke-opacity="{op}"/>')
    # eccentric / tilted rings (armillary look)
    s.append(f'<ellipse cx="{cx}" cy="{cy}" rx="176" ry="62" transform="rotate(-28 {cx} {cy})" fill="none" stroke="{GOLD}" stroke-width="1.0" stroke-opacity="0.7"/>')
    s.append(f'<ellipse cx="{cx}" cy="{cy}" rx="176" ry="62" transform="rotate(28 {cx} {cy})" fill="none" stroke="{GOLD}" stroke-width="0.8" stroke-opacity="0.5"/>')
    s.append(f'<ellipse cx="{cx}" cy="{cy}" rx="118" ry="34" transform="rotate(62 {cx} {cy})" fill="none" stroke="{GOLD}" stroke-width="0.6" stroke-opacity="0.45"/>')
    # axis
    s.append(f'<line x1="{cx}" y1="18" x2="{cx}" y2="{H-18}" stroke="{GOLD}" stroke-width="0.6" stroke-opacity="0.3" stroke-dasharray="1.5 4"/>')
    # centre jewel + ruby marker
    s.append(f'<circle cx="{cx}" cy="{cy}" r="26" fill="none" stroke="{GOLD}" stroke-width="0.6" stroke-opacity="0.7"/>')
    s.append(f'<circle cx="{cx}" cy="{cy}" r="11" fill="{VERM}" fill-opacity="0.9"/>')
    s.append(f'<circle cx="{cx}" cy="{cy}" r="11" fill="none" stroke="{GOLD2}" stroke-width="0.6" stroke-opacity="0.8"/>')
    # 12 sigil markers around the 180 ring + 4 diamond marks
    for i in range(12):
        a = math.radians(i * 30 - 90)
        x = cx + 180 * math.cos(a); y = cy + 180 * math.sin(a)
        s.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="3.4" fill="{INK}" stroke="{GOLD}" stroke-width="0.9" stroke-opacity="0.95"/>')
    for i in range(4):
        a = math.radians(i * 90 - 90)
        x = cx + 196 * math.cos(a); y = cy + 196 * math.sin(a)
        s.append(f'<rect x="{x-4:.1f}" y="{y-4:.1f}" width="8" height="8" transform="rotate(45 {x:.1f} {y:.1f})" fill="{GOLD}" fill-opacity="0.9"/>')
    s.append('</svg>')
    return "\n".join(s)


# ------------------------------------------------------------- contours ------
def contour() -> str:
    blades = [
        "M8 196c38-10 46-42 84-40s44 30 86 22 42-54 86-50 44 46 88 34 38-42 60-50",
        "M2 214c44-10 56-40 96-36s46 28 86 18 46-50 90-44 48 42 92 30 30-36 48-44",
        "M22 172c34-12 44-40 78-38s40 26 76 18 40-48 80-44 40 40 80 30 34-34 52-42",
        "M56 142c26-14 34-34 62-32s36 22 64 14 34-38 68-34 34 32 68 24 28-26 42-32",
        "M102 112c20-14 26-26 48-24s30 16 52 10 28-28 52-24 28 22 52 18 22-18 32-22",
        "M160 88c14-10 20-18 36-16s24 12 40 8 22-18 40-16 24 14 38 12",
        "M210 66c9-6 13-11 23-10s15 8 25 5 14-11 25-10 15 9 24 8",
    ]
    s = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 250" width="420" height="250">']
    for i, b in enumerate(blades):
        s.append(f'<path d="{b}" fill="none" stroke="#6E9F86" stroke-width="{0.9 - i*0.06:.2f}" stroke-opacity="{0.9 - i*0.08:.2f}"/>')
    s.append('<circle cx="312" cy="52" r="15" fill="none" stroke="#F4B58C" stroke-width="0.9"/>')
    s.append('<circle cx="312" cy="52" r="5.5" fill="none" stroke="#F4B58C" stroke-width="0.9"/>')
    s.append('<line x1="8" y1="236" x2="412" y2="236" stroke="#6E9F86" stroke-opacity="0.45" stroke-width="0.8"/>')
    # small ticks along baseline
    for x in range(20, 412, 16):
        s.append(f'<line x1="{x}" y1="236" x2="{x}" y2="{240}" stroke="#6E9F86" stroke-opacity="0.5" stroke-width="0.6"/>')
    s.append('</svg>')
    return "\n".join(s)


# ------------------------------------------------------------- backdrops -----
def backdrops() -> None:
    """Pre-rendered high-resolution ink backdrops (radial dawn glow) for cover/back.
    CSS radial-gradients are rasterized by Chromium's PDF backend at ~72 dpi; a
    high-res JPEG keeps the cover glow smooth in print."""
    import random
    W, H = 1680, 2376  # 203 dpi at 210 × 297 mm
    rnd = random.Random(11)
    for name, cx, cy, radius, strength, tint in [
        ("cover-bg.jpg", 0.50, 0.335, 0.52, 0.92, (52, 40, 24)),
        ("back-bg.jpg", 0.50, 0.40, 0.44, 0.62, (44, 34, 21)),
    ]:
        im = Image.new("RGB", (W, H), (11, 10, 9))
        px = im.load()
        maxr = radius * H
        for y in range(H):
            dy = y - cy * H
            for x in range(W):
                dx = x - cx * W
                d = (dx * dx + dy * dy) ** 0.5
                t = max(0.0, 1.0 - d / maxr)
                t = t * t * (3 - 2 * t) * strength
                px[x, y] = (
                    min(255, int(11 + (tint[0] - 11) * t)),
                    min(255, int(10 + (tint[1] - 10) * t)),
                    min(255, int(9 + (tint[2] - 9) * t)),
                )
        im.save(os.path.join(OUT, name), "JPEG", quality=93, optimize=True, subsampling=0, progressive=False)
        print("[graphics]", name, os.path.getsize(os.path.join(OUT, name)) // 1024, "KB")


# ----------------------------------------------------------------- QR --------
def qr() -> None:
    import qrcode
    import qrcode.image.svg
    img = qrcode.make("http://127.0.0.1:4173", image_factory=qrcode.image.svg.SvgPathImage,
                      box_size=14, border=2, error_correction=qrcode.constants.ERROR_CORRECT_M)
    raw = img.to_string(encoding="unicode")
    # recolour to ink; keep a transparent background (page supplies paper plate)
    raw = raw.replace("black", "#0B0A09")
    write("qr.svg", raw)


if __name__ == "__main__":
    write("cover-seed.svg", cover_seed())
    write("armillary-ornament.svg", armillary())
    write("contour-ornament.svg", contour())
    qr()
    backdrops()
