#!/usr/bin/env python3
"""TIANGONG Atlas QA — rasterize every page, audit fonts/images/metadata, add bookmarks.

Usage: .venv/bin/python tools/catalogue/qa.py [--dpi 130] [--no-bookmarks]
Outputs docs/catalogue/preview/page-NN.png and docs/catalogue/qa-report.json
"""
from __future__ import annotations

import argparse
import json
import os
import sys

import fitz  # PyMuPDF

ROOT = "/home/george/dev/entertainment/tiangong"
PDF = os.path.join(ROOT, "docs/TIANGONG-Atlas.pdf")
PREVIEW = os.path.join(ROOT, "docs/catalogue/preview")
REPORT = os.path.join(ROOT, "docs/catalogue/qa-report.json")

TOC = [
    [1, "封面 Cover", 1],
    [1, "版权页 Imprint", 2],
    [1, "目录 Contents", 3],
    [1, "序 Prologue", 4],
    [1, "第一章 悬星台 The Hanging Observatory", 6],
    [1, "第二章 晶生 Chrysalis", 8],
    [1, "第三章 浑天 The Armillary", 10],
    [1, "第四章 云田 Cloud Terraces", 12],
    [1, "细部 Details", 14],
    [1, "工坊 The Atelier", 16],
    [1, "终章 Epilogue", 18],
    [1, "版权页 Colophon", 19],
]

META = {
    "title": "天工 · 造物图志 — TIANGONG / Atlas of Procedural Worlds",
    "author": "TIANGONG · 天工工坊",
    "subject": "Exhibition catalogue — four procedural worlds, four methods. Vol. I, MMXXVI.",
    "keywords": "TIANGONG, 天工, procedural art, Blender, Cycles, GLSL, raymarching, exhibition catalogue",
    "creator": "HTML/CSS + Playwright Chromium; QA with PyMuPDF",
    "producer": "TIANGONG catalogue pipeline",
}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dpi", type=int, default=130)
    ap.add_argument("--no-bookmarks", action="store_true")
    ap.add_argument("--no-previews", action="store_true")
    args = ap.parse_args()
    if not os.path.exists(PDF):
        print("missing PDF", PDF)
        return 1
    doc = fitz.open(PDF)
    n = doc.page_count
    os.makedirs(PREVIEW, exist_ok=True)
    if not args.no_previews:
        for old in os.listdir(PREVIEW):
            if old.startswith("page-") and old.endswith(".png"):
                os.remove(os.path.join(PREVIEW, old))

    pages_report = []
    all_chars = []
    for i, page in enumerate(doc):
        rect = page.rect
        text = page.get_text("text")
        all_chars.append(text)
        fonts = []
        for f in page.get_fonts(full=True):
            fonts.append({"xref": f[0], "name": f[3], "type": f[2], "encoding": f[5], "embedded": f[1] not in ("n/a", "")})
        imgs = []
        for info in page.get_image_info(xrefs=True):
            bw = (info["bbox"][2] - info["bbox"][0]) / 72.0
            bh = (info["bbox"][3] - info["bbox"][1]) / 72.0
            w, h = info["width"], info["height"]
            ppi_x = w / bw if bw > 0 else None
            ppi_y = h / bh if bh > 0 else None
            imgs.append({
                "xref": info.get("xref"), "px": [w, h], "bbox_in": [round(bw, 2), round(bh, 2)],
                "ppi": [round(ppi_x, 1) if ppi_x else None, round(ppi_y, 1) if ppi_y else None],
            })
        pages_report.append({
            "page": i + 1,
            "size_mm": [round(rect.width / 72 * 25.4, 1), round(rect.height / 72 * 25.4, 1)],
            "text_chars": len(text.strip()),
            "fonts": fonts,
            "images": imgs,
        })
        if not args.no_previews:
            pix = page.get_pixmap(dpi=args.dpi, alpha=False)
            pix.save(os.path.join(PREVIEW, f"page-{i+1:02d}.png"))

    full_text = "\n".join(all_chars)
    must = ["天工", "造物图志", "以代码为刻刀，以光为颜料", "机器不创造想象", "悬星台", "晶生", "浑天", "云田",
            "这里没有真实的泥土", "工坊", "Seven nested rings", "制作档案", "诚实的数字", "色板"]
    canaries = {m: (m in full_text) for m in must}

    # fonts catalog
    font_set = {}
    for p in pages_report:
        for f in p["fonts"]:
            font_set[f["name"]] = f["type"]

    if not args.no_bookmarks:
        try:
            doc.set_metadata(META)
            toc = [row for row in TOC if row[2] <= n]
            doc.set_toc(toc)
            tmp = PDF + ".tmp"
            doc.save(tmp, garbage=3, deflate=True)
            doc.close()
            os.replace(tmp, PDF)
            doc = fitz.open(PDF)
        except Exception as e:  # pragma: no cover
            print("[qa] bookmark/metadata step failed:", e)

    size = os.path.getsize(PDF)
    report = {
        "file": os.path.relpath(PDF, ROOT),
        "bytes": size,
        "mb": round(size / 1048576, 2),
        "page_count": n,
        "pages": pages_report,
        "canaries": canaries,
        "fonts": font_set,
        "text_preview": full_text[:400],
    }
    with open(REPORT, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)

    print(f"[qa] {os.path.relpath(PDF, ROOT)}  {n} pages  {size/1048576:.2f} MB")
    for p in pages_report:
        lo = min([min(x["ppi"]) for x in p["images"] if x["ppi"][0]] or [0])
        hi = max([max(x["ppi"]) for x in p["images"] if x["ppi"][0]] or [0])
        print(f"  page {p['page']:02d}  {p['size_mm'][0]}×{p['size_mm'][1]} mm  chars={p['text_chars']:4d}  imgs={len(p['images'])}  ppi={lo:.0f}–{hi:.0f}  fonts={len(p['fonts'])}")
    print("[qa] fonts:", ", ".join(sorted(font_set)))
    bad = [k for k, v in canaries.items() if not v]
    print("[qa] canaries missing:", bad or "none")
    return 0


if __name__ == "__main__":
    sys.exit(main())
