#!/usr/bin/env python3
"""TIANGONG — verify the generated WOFF2 subsets cover every character the site uses.

The site's copy lives in web/index.html and web/src/**.  tools/build_fonts.py subsets
Tiangong Serif from exactly those files; this checker decompiles the generated WOFF2
cmaps and reports any character that would fall back to a system font.

Usage:  .venv/bin/python web/scripts/check-font-coverage.py
Exit:   0 when Tiangong Serif covers the whole corpus, 1 otherwise.
"""
import glob
import os
import sys

from fontTools.ttLib import TTFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
FONT_DIR = os.path.join(ROOT, "web", "public", "fonts")

# Site copy only: what the browser actually renders from index.html + bundled JS/CSS.
# (tools/build_fonts.py also folds in docs/BRIEF.md and README.md — harmless extras.)
PATTERNS = [
    "web/index.html",
    "web/src/**/*.html",
    "web/src/**/*.js",
    "web/src/**/*.css",
]
EXTRA = ""


def corpus():
    texts, files = [], []
    for pattern in PATTERNS:
        for p in glob.glob(os.path.join(ROOT, pattern), recursive=True):
            try:
                texts.append(open(p, encoding="utf-8", errors="ignore").read())
                files.append(os.path.relpath(p, ROOT))
            except OSError:
                pass
    chars = set("\n".join(texts) + EXTRA)
    # ignore non-printing controls
    chars = {c for c in chars if c.isprintable() and not c.isspace()}
    return chars, sorted(files)


def cmap_of(path):
    font = TTFont(path)
    out = set()
    for table in font["cmap"].tables:
        out.update(chr(k) for k in table.cmap.keys() if k >= 0)
    return out


def main():
    chars, files = corpus()
    cjk = {c for c in chars if "\u4e00" <= c <= "\u9fff"}
    print(f"[fonts] corpus: {len(chars)} unique chars ({len(cjk)} CJK) from {len(files)} files")
    critical = "tiangong-serif.woff2"
    failed = False
    for name in sorted(os.listdir(FONT_DIR)):
        if not name.endswith(".woff2"):
            continue
        path = os.path.join(FONT_DIR, name)
        cmap = cmap_of(path)
        missing = sorted(chars - cmap)
        missing_cjk = [c for c in missing if "\u4e00" <= c <= "\u9fff"]
        note = "" if not missing else f"missing {len(missing)} ({len(missing_cjk)} CJK)"
        if name == critical:
            print(f"[fonts] {name}: {len(cmap)} glyphs — {'complete' if not missing else note}")
            if missing:
                failed = True
                print("        MISSING:", "".join(missing))
        else:
            # Latin display fonts intentionally rely on Tiangong Serif for CJK
            latin_missing = [c for c in missing if not ("\u4e00" <= c <= "\u9fff")]
            print(f"[fonts] {name}: {len(cmap)} glyphs — Latin/punct missing: {len(latin_missing)}")
    print("[fonts] result:", "FAIL" if failed else "OK — Tiangong Serif covers all site copy")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
