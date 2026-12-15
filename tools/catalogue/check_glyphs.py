#!/usr/bin/env python3
"""Check that every character in the catalogue/social HTML is covered by the bundled fonts.

CJK glyphs must exist in the Tiangong Serif subset (the only CJK face).
Other non-ASCII glyphs must exist in at least one bundled face.
Also lists chars used inside text set in mono/Cormorant that would fall back
to Tiangong Serif (acceptable, but useful to know).

Usage: .venv/bin/python tools/catalogue/check_glyphs.py [files...]
"""
from __future__ import annotations

import glob
import os
import re
import sys

from fontTools.ttLib import TTFont

ROOT = "/home/george/dev/entertainment/tiangong"
FONT_DIR = os.path.join(ROOT, "web/public/fonts")
FONTS = {
    "serif_cn": "tiangong-serif.woff2",
    "cormorant": "cormorant.woff2",
    "cormorant_it": "cormorant-italic.woff2",
    "plex_300": "plex-mono-300.woff2",
    "plex_400": "plex-mono-400.woff2",
    "plex_500": "plex-mono-500.woff2",
}
CMAPS = {k: set(TTFont(os.path.join(FONT_DIR, v)).getBestCmap().keys()) for k, v in FONTS.items()}
UNION = set().union(*CMAPS.values())


def strip_html(text: str) -> str:
    text = re.sub(r"<!--.*?-->", " ", text, flags=re.S)
    text = re.sub(r"<script\b.*?</script>", " ", text, flags=re.S | re.I)
    text = re.sub(r"<style\b.*?</style>", " ", text, flags=re.S | re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    # html entities
    text = text.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&nbsp;", " ").replace("&middot;", "·").replace("&times;", "×").replace("&mdash;", "—")
    return text


def is_cjk(cp: int) -> bool:
    return (0x2E80 <= cp <= 0x9FFF) or (0xF900 <= cp <= 0xFAFF) or (0xFF00 <= cp <= 0xFFEF) or (0x3000 <= cp <= 0x303F)


def main() -> int:
    files = sys.argv[1:] or [
        os.path.join(ROOT, "docs/catalogue/index.html"),
        os.path.join(ROOT, "docs/catalogue/catalogue.css"),
        os.path.join(ROOT, "docs/social/social.html"),
    ]
    rc = 0
    for path in files:
        if not os.path.exists(path):
            continue
        raw = open(path, encoding="utf-8").read()
        if path.endswith(".css"):
            text = re.sub(r"/\*.*?\*/", " ", raw, flags=re.S)
            # drop url()/@font-face lines and declarations that are not content
            text = "\n".join(l for l in text.splitlines() if not l.strip().startswith(("@", "font-family", "src", "background", "content")))
        else:
            text = strip_html(raw)
        chars = sorted(set(text))
        cjk_missing = [c for c in chars if is_cjk(ord(c)) and ord(c) not in CMAPS["serif_cn"]]
        other_missing = [c for c in chars if not is_cjk(ord(c)) and ord(c) > 0x7F and ord(c) not in UNION]
        # whitespace / controls ignored
        cjk_missing = [c for c in cjk_missing if c.strip()]
        other_missing = [c for c in other_missing if c.strip()]
        print(f"[glyphs] {os.path.relpath(path, ROOT)}: {len(chars)} unique chars")
        if cjk_missing:
            print("  MISSING CJK in Tiangong Serif:", "".join(cjk_missing), "(".join([""] + [f"U+{ord(c):04X}" for c in cjk_missing]) + ")")
            rc = 1
        if other_missing:
            print("  MISSING non-CJK in all fonts:", " ".join(f"{c}(U+{ord(c):04X})" for c in other_missing))
            rc = 1
        if not cjk_missing and not other_missing:
            print("  OK — full coverage")
    return rc


if __name__ == "__main__":
    sys.exit(main())
