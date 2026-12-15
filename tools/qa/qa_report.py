#!/usr/bin/env python3
"""TIANGONG · QA — merge all JSON evidence into a review digest (qa-digest.md).

Usage: .venv/bin/python tools/qa/qa_report.py --out docs/qa
Reads: assets-report.json, browser-{desktop,mobile,static,reduced}.json,
       shots-report.json. Writes <out>/qa-digest.md (data for docs/QA.md).
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def load(p):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        return {"_error": str(e)}


def fmt_bytes(n):
    n = float(n or 0)
    if n >= 1 << 20:
        return f"{n / (1 << 20):.2f} MB"
    if n >= 1024:
        return f"{n / 1024:.0f} KB"
    return f"{n:.0f} B"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.environ.get("QA_OUT", str(ROOT / "docs/qa/final")))
    args = ap.parse_args()
    out = Path(args.out)
    if not out.is_absolute():
        out = ROOT / out
    L = []
    P = L.append

    assets = load(out / "assets-report.json")
    suites = {}
    for s in ["desktop", "mobile", "static", "reduced"]:
        if (out / f"browser-{s}.json").exists():
            suites[s] = load(out / f"browser-{s}.json")
    shots = load(out / "shots-report.json")

    P("# QA digest — 自动汇总（供撰写 docs/QA.md）\n")
    P(f"Evidence dir: `{out}`\n")

    # ── counts & failures
    all_checks = []
    if "checks" in assets:
        all_checks += [dict(c, suite="assets") for c in assets["checks"]]
    for s, d in suites.items():
        if "checks" in d:
            all_checks += [dict(c, suite=s) for c in d["checks"]]
    if "checks" in shots:
        all_checks += [dict(c, suite="shots") for c in shots["checks"]]
    P("## 1. 汇总计数\n")
    P("| 来源 | pass | warn | fail | 合计 |")
    P("|---|---|---|---|---|")
    sources = [("assets", assets)] + [(s, d) for s, d in suites.items()] + ([("shots", shots)] if "checks" in shots else [])
    for name, d in sources:
        cs = d.get("checks", [])
        P(f"| {name} | {sum(1 for c in cs if c['status'] == 'pass')} | {sum(1 for c in cs if c['status'] == 'warn')} | {sum(1 for c in cs if c['status'] == 'fail')} | {len(cs)} |")
    P(f"\n**FAIL ({sum(1 for c in all_checks if c['status'] == 'fail')})**\n")
    for c in all_checks:
        if c["status"] == "fail":
            P(f"- [{c['suite']}/{c.get('area', '')}] {c['name']} — {c.get('detail', '')[:300]}")
    P(f"\n**WARN ({sum(1 for c in all_checks if c['status'] == 'warn')})**\n")
    for c in all_checks:
        if c["status"] == "warn":
            P(f"- [{c['suite']}/{c.get('area', '')}] {c['name']} — {c.get('detail', '')[:300]}")

    # ── area tables
    P("\n## 2. 分区检查明细\n")
    areas = {}
    for c in all_checks:
        key = (c["suite"], c.get("area", ""))
        areas.setdefault(key, []).append(c)
    for (suite, area), cs in areas.items():
        fails = sum(1 for c in cs if c["status"] == "fail")
        warns = sum(1 for c in cs if c["status"] == "warn")
        P(f"\n### {suite} / {area} — {len(cs)} 项（pass {len(cs) - fails - warns} / warn {warns} / fail {fails}）\n")
        P("| 检查 | 结果 | 证据/详情 |")
        P("|---|---|---|")
        for c in cs:
            mark = {"pass": "✅", "warn": "⚠️", "fail": "❌"}[c["status"]]
            detail = str(c.get("detail", "")).replace("|", "\\|").replace("\n", " ")[:240]
            P(f"| {c['name'].replace('|', '/')} | {mark} | {detail} |")

    # ── metrics
    P("\n## 3. 关键指标\n")
    if "info" in assets:
        info = assets["info"]
        inv = info.get("inventory", {})
        P("### 体积\n")
        P("| 目录 | 体积 | 文件数 |")
        P("|---|---|---|")
        for k, v in inv.items():
            P(f"| {k} | {v['mb']} MB | {v['files']} |")
        P("\n**dist-qa 最大文件**：")
        for f in info.get("dist_qa_top", [])[:12]:
            P(f"- {f['path']} — {f['human']}")
        P("\n**全局最大文件**：")
        for f in info.get("largest_files", [])[:14]:
            P(f"- {f['path']} — {f['human']}")
        P("\n**assets 清单**：" + json.dumps({"files": info.get("manifest_files"), "bytes": fmt_bytes(info.get("public_assets_bytes", 0)), "count": info.get("public_assets_count")}, ensure_ascii=False))
        if info.get("pdf"):
            P("\n### PDF\n")
            P("```json\n" + json.dumps(info["pdf"], ensure_ascii=False, indent=1)[:2200] + "\n```")
        P("\n### 模型\n")
        P("```json\n" + json.dumps({"glb": info.get("glb"), "stl": info.get("stl")}, ensure_ascii=False, indent=1)[:2600] + "\n```")
        P("\n### 视频\n")
        P("```json\n" + json.dumps(info.get("videos"), ensure_ascii=False, indent=1)[:4200] + "\n```")
        P("\n### 字体覆盖\n")
        P("```json\n" + json.dumps({"coverage": info.get("font_coverage"), "fonts": info.get("fonts"), "extra": info.get("font_coverage_extra")}, ensure_ascii=False, indent=1)[:1200] + "\n```")
        P("\n### meta 数值与硬编码事实\n")
        P("```json\n" + json.dumps(info.get("meta_numbers"), ensure_ascii=False, indent=1)[:1600] + "\n```")
        P("```json\n" + json.dumps(info.get("hardcoded_facts"), ensure_ascii=False, indent=1)[:800] + "\n```")
        P("\n**图片尺寸**：")
        for k, v in (info.get("images") or {}).items():
            if isinstance(v, dict):
                P(f"- {k}: {v.get('w')}×{v.get('h')} {v.get('format')} {fmt_bytes(v.get('bytes', 0))}")
        P("\n**占位文案静态命中**：" + str(len(info.get("placeholder_hits_static", []))) + "（多数为缺资产时的回退文案，运行时是否可见见浏览器检查）")
        for h in info.get("placeholder_hits_static", [])[:8]:
            P(f"- `{h['pattern']}`: {h['line'][:100]}")
        P("\n**docs 存在性**：" + json.dumps(info.get("docs_present"), ensure_ascii=False))

    if "desktop" in suites:
        d = suites["desktop"]
        r = d.get("result", {})
        P("\n### desktop 结果\n")
        P("```json\n" + json.dumps({
            "timing": r.get("timing"), "fpsSoftware": r.get("fpsSoftware"), "hero": r.get("hero"), "heroDraws": r.get("heroDraws"),
            "specimen": r.get("specimen"), "viewer": r.get("viewer"),
            "film": r.get("film"), "lightbox": r.get("lightbox"), "skip": r.get("skip"),
            "trailerRuntime": r.get("trailerRuntime"), "hiddenAssets": r.get("hiddenAssets"), "metaValues": r.get("metaValues"),
        }, ensure_ascii=False, indent=1)[:6500] + "\n```")
        P("\n**对比度抽查**：\n")
        P("| 样本 | 前景/背景 | 字号/字重 | 对比度 | 阈值 |")
        P("|---|---|---|---|---|")
        for s in r.get("contrast", []):
            P(f"| {s['label']} | {s['color']} on {s['bg']} | {s['fontSize']}px/{s['fontWeight']} | {s['ratio']} | {s['threshold']} |")
        P("\n**下载链接**：" + json.dumps([{k: v for k, v in x.items() if k in ('key', 'status', 'bytes', 'sizeLabel', 'ok', 'manifestBytes')} for x in (r.get("downloads") or {}).get("results", [])], ensure_ascii=False)[:1500])
        P("\n**横向溢出**：" + json.dumps([(o.get("y"), o.get("overflow"), len(o.get("offenders", []))) for o in r.get("overflows", [])], ensure_ascii=False))
        off = [x for o in r.get("overflows", []) for x in o.get("offenders", [])]
        if off:
            P("越界元素样本：" + json.dumps(off[:12], ensure_ascii=False)[:1500])
        P("\n**console warnings**：" + json.dumps((r.get("net") or {}).get("warningSamples", [])[:8], ensure_ascii=False)[:1800])
        P("\n**导航落位**：" + json.dumps(r.get("nav"), ensure_ascii=False)[:1500])
        aud = r.get("audit", {})
        P("\n**headings**：" + json.dumps([f"{h['tag']}:{h['text'][:26]}" for h in aud.get("headings", [])][:30], ensure_ascii=False)[:1500])
        P("\n**landmarks**：" + json.dumps(aud.get("landmarks"), ensure_ascii=False))

    if "mobile" in suites:
        r = suites["mobile"].get("result", {})
        P("\n### mobile 结果\n")
        P("```json\n" + json.dumps({"timing": r.get("timing"), "hero": r.get("hero"), "specimen": r.get("specimen"), "viewer": r.get("viewer"), "film": r.get("film"), "overflows": [(o.get("y"), o.get("overflow"), len(o.get("offenders", []))) for o in r.get("overflows", [])]}, ensure_ascii=False, indent=1)[:3500] + "\n```")
        P("\n**console warnings**：" + json.dumps((r.get("net") or {}).get("warningSamples", [])[:6], ensure_ascii=False)[:1200])

    if "static" in suites:
        r = suites["static"].get("result", {})
        init = r.get("initial", {})
        full = r.get("full", {})
        P("\n### static (live=off) 性能\n")
        P("```json\n" + json.dumps({
            "navigation": r.get("navigation"),
            "initialResources": init.get("resourceCount"), "initialTransferMB": round((init.get("totalTransfer") or 0) / 1048576, 2),
            "initialByType": init.get("byType"),
            "fullResources": full.get("resourceCount"), "fullTransferMB": round((full.get("totalTransfer") or 0) / 1048576, 2),
            "fullDecodedMB": round((full.get("totalDecoded") or 0) / 1048576, 2), "fullByType": full.get("byType"),
            "topResources": full.get("top"),
            "images": full.get("images"),
        }, ensure_ascii=False, indent=1)[:7000] + "\n```")
        P("\n**fallback**：" + json.dumps(r.get("fallback"), ensure_ascii=False)[:1200])
        P("\n**lazy**：" + json.dumps({"lazy": sum(1 for x in r.get("lazy", []) if x.get("loading") == "lazy"), "eager": sum(1 for x in r.get("lazy", []) if x.get("eager")), "notLazyHero": [x.get("asset") for x in r.get("lazy", []) if x.get("eager") and not x.get("inFirstScreen")]}, ensure_ascii=False))

    if "reduced" in suites:
        r = suites["reduced"].get("result", {})
        P("\n### reduced 结果\n")
        P("```json\n" + json.dumps({k: r.get(k) for k in ["state", "spec", "heroWall", "drawA", "drawS"]}, ensure_ascii=False, indent=1)[:2400] + "\n```")

    if "screenshots" in shots and "diffs" in shots:
        P("\n### 截图像素分析\n")
        P("**交互差分**：\n")
        P("| 对比 | meanAbsDiff | changedFrac(>8) | p99 |")
        P("|---|---|---|---|")
        for k, v in shots.get("diffs", {}).items():
            P(f"| {k} | {v.get('meanAbsDiff')} | {v.get('changedFrac(>8)')} | {v.get('p99')} |")
        P("\n**关键截图统计**：\n")
        P("| 截图 | 尺寸 | 平均亮度 | 对比(std) | 近黑占比 | 字节 |")
        P("|---|---|---|---|---|---|")
        for k, v in shots.get("screenshots", {}).items():
            if k.split("/")[0] in ("desktop", "mobile") or k.startswith("states/") or k.startswith("video-frames/"):
                if "mean" in v:
                    P(f"| {k} | {v['w']}×{v['h']} | {v['mean']} | {v['std']} | {v['nearBlack']} | {fmt_bytes(v['bytes'])} |")
        P("\n**视频抽帧**：" + json.dumps({k: {kk: vv for kk, vv in v.items() if kk in ('w', 'h', 'mean', 'std')} if isinstance(v, dict) else v for k, v in shots.get("videoFrames", {}).items()}, ensure_ascii=False)[:800])

    (out / "qa-digest.md").write_text("\n".join(L) + "\n", encoding="utf-8")
    print(f"digest → {out / 'qa-digest.md'} ({len(L)} lines; checks={len(all_checks)})")


if __name__ == "__main__":
    main()
