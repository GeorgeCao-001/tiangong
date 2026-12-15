#!/usr/bin/env python3
"""Create static, subsetted WOFF2 faces for the catalogue PDF.

Chromium's PDF backend embeds *static* fonts as proper CID TrueType fonts, but it
falls back to Type3 glyph procedures for variable fonts (as supplied for the web).
For a print-ready catalogue we therefore instantiate the bundled variable sources
at the exact weights used by the layout, subset them to the catalogue's glyph set
and write them to docs/catalogue/fonts/ (the web fonts folder is never modified).

Run: .venv/bin/python tools/catalogue/fonts_static.py
"""
from __future__ import annotations

import os
import string
import subprocess
import sys
import tempfile
import time

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = "/home/george/dev/entertainment/tiangong"
SRC = os.path.join(ROOT, ".tools/fonts")
OUT = os.path.join(ROOT, "docs/catalogue/fonts")
os.makedirs(OUT, exist_ok=True)

EXTRA = (
    string.printable
    + "·—–…‘’“”《》〈〉「」『』【】〔〕、。，；：？！（）％‰°′″→←↑↓↗↙×÷±≈≠≤≥∞√∑∆πµΩ©◆"
    + "天工造物图志悬星台晶生浑天云田序卷终章工坊以代码为刻刀光颜料"
    + "零一二三四五六七八九十百千万亿年月日时分秒"
)


def collect_text() -> str:
    parts = []
    for rel in ["docs/catalogue/index.html", "docs/catalogue/catalogue.css"]:
        p = os.path.join(ROOT, rel)
        if os.path.exists(p):
            parts.append(open(p, encoding="utf-8").read())
    return "\n".join(parts) + "\n" + EXTRA


JOBS = [
    # (source, axis value, out name)
    ("NotoSerifSC[wght].ttf", 400, "tiangong-serif-400.woff2"),
    ("NotoSerifSC[wght].ttf", 500, "tiangong-serif-500.woff2"),
    ("NotoSerifSC[wght].ttf", 600, "tiangong-serif-600.woff2"),
    ("NotoSerifSC[wght].ttf", 700, "tiangong-serif-700.woff2"),
    ("NotoSerifSC[wght].ttf", 900, "tiangong-serif-900.woff2"),
    ("CormorantGaramond[wght].ttf", 400, "cormorant-400.woff2"),
    ("CormorantGaramond[wght].ttf", 500, "cormorant-500.woff2"),
    ("CormorantGaramond[wght].ttf", 600, "cormorant-600.woff2"),
    ("CormorantGaramond[wght].ttf", 700, "cormorant-700.woff2"),
    ("CormorantGaramond-Italic[wght].ttf", 400, "cormorant-italic-400.woff2"),
    ("CormorantGaramond-Italic[wght].ttf", 500, "cormorant-italic-500.woff2"),
    ("CormorantGaramond-Italic[wght].ttf", 600, "cormorant-italic-600.woff2"),
]


def main() -> int:
    text = collect_text()
    chars = "".join(sorted(set(text)))
    tpath = os.path.join(tempfile.gettempdir(), "tiangong_catalogue_chars.txt")
    open(tpath, "w", encoding="utf-8").write(chars)
    print(f"[fonts] {len(chars)} unique chars")
    for src_name, wght, out_name in JOBS:
        t0 = time.time()
        src = os.path.join(SRC, src_name)
        f = TTFont(src)
        inst = instantiateVariableFont(f, {"wght": wght}, updateFontNames=False)
        tmp = os.path.join(tempfile.gettempdir(), f"_inst_{out_name}.ttf")
        inst.save(tmp)
        cmd = [
            sys.executable, "-m", "fontTools.subset", tmp,
            f"--text-file={tpath}", "--flavor=woff2", "--layout-features=*",
            "--no-hinting", "--desubroutinize", "--name-IDs=*",
            f"--output-file={os.path.join(OUT, out_name)}",
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
        os.remove(tmp)
        print(f"[fonts] {out_name:28s} wght={wght}  {os.path.getsize(os.path.join(OUT, out_name))/1024:6.1f} KB  {time.time()-t0:4.1f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
