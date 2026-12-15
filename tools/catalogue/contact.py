#!/usr/bin/env python3
"""Assemble preview/page-NN.png into contact sheets for quick visual QA."""
import os, sys
from PIL import Image, ImageDraw
ROOT = "/home/george/dev/entertainment/tiangong"
PREV = os.path.join(ROOT, "docs/catalogue/preview")
def main():
    pages = sorted(f for f in os.listdir(PREV) if f.startswith("page-") and f.endswith(".png"))
    if not pages:
        print("no previews"); return 1
    cols, rows = 5, 2
    for sheet_i in range(0, len(pages), cols * rows):
        chunk = pages[sheet_i:sheet_i + cols * rows]
        thumbs = []
        for f in chunk:
            im = Image.open(os.path.join(PREV, f)).convert("RGB")
            w = 520
            im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
            thumbs.append((f, im))
        tw, th = thumbs[0][1].size
        pad, label = 26, 26
        sw = pad + cols * (tw + pad)
        sh = pad + rows * (th + label + pad)
        sheet = Image.new("RGB", (sw, sh), (28, 28, 28))
        d = ImageDraw.Draw(sheet)
        for i, (f, im) in enumerate(thumbs):
            c, r = i % cols, i // cols
            x = pad + c * (tw + pad)
            y = pad + r * (th + label + pad)
            d.text((x + 2, y + 4), f.replace(".png", ""), fill=(210, 200, 180))
            sheet.paste(im, (x, y + label))
        out = os.path.join(PREV, f"contact-{sheet_i // (cols * rows) + 1:02d}.jpg")
        sheet.save(out, "JPEG", quality=88)
        print("[contact]", out, sheet.size)
    return 0
if __name__ == "__main__":
    sys.exit(main())
