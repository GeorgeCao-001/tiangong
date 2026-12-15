#!/usr/bin/env python3
"""TIANGONG · 天工 — pixel analysis of QA screenshots + video frame evidence.

Reads <out>/desktop, <out>/mobile, <out>/states screenshots produced by qa-run.mjs
and writes <out>/shots-report.json:
  * brightness / contrast / near-black ratio per screenshot (catches blank or
    fallback captures)
  * pixel diffs for the interactive comparisons (viewer drag/reset, crystal modes)
  * extracted trailer / turntable frames (evidence that video content renders)
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
FFMPEG = str(ROOT / ".tools/ffmpeg-full/ffmpeg")
FFPROBE = str(ROOT / ".tools/ffmpeg-full/ffprobe")


def stats(path: Path):
    try:
        with Image.open(path) as im:
            rgb = im.convert("RGB")
            w, h = rgb.size
            scale = min(1.0, 480 / max(w, h))
            small = rgb.resize((max(1, int(w * scale)), max(1, int(h * scale))))
            a = np.asarray(small, dtype=np.float32)
        lum = a @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
        return {
            "w": w, "h": h, "bytes": path.stat().st_size,
            "mean": round(float(lum.mean()), 2), "std": round(float(lum.std()), 2),
            "nearBlack": round(float((lum < 4).mean()), 3), "bright": round(float((lum > 220).mean()), 3),
            "colors": int(len(np.unique((a // 8).astype(np.uint8).reshape(-1, 3), axis=0))),
        }
    except Exception as e:  # noqa: BLE001
        return {"error": str(e)}


def diff(a_path: Path, b_path: Path):
    if not a_path.exists() or not b_path.exists():
        return {"error": "missing file"}
    with Image.open(a_path) as a, Image.open(b_path) as b:
        a = a.convert("RGB")
        b = b.convert("RGB")
        if a.size != b.size:
            b = b.resize(a.size)
        w, h = a.size
        scale = min(1.0, 640 / max(w, h))
        if scale < 1.0:
            a = a.resize((int(w * scale), int(h * scale)))
            b = b.resize((int(w * scale), int(h * scale)))
        x = np.asarray(a, dtype=np.float32)
        y = np.asarray(b, dtype=np.float32)
    d = np.abs(x - y)
    return {"meanAbsDiff": round(float(d.mean()), 3), "p99": round(float(np.percentile(d, 99)), 2), "changedFrac(>8)": round(float((d.max(axis=2) > 8).mean()), 3)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.environ.get("QA_OUT", str(ROOT / "docs/qa/final")))
    args = ap.parse_args()
    out = Path(args.out)
    if not out.is_absolute():
        out = ROOT / out
    report = {"screenshots": {}, "diffs": {}, "videoFrames": {}, "checks": []}
    checks = report["checks"]

    def add(name, ok, detail, severity="major"):
        status = "pass" if ok else ("warn" if severity == "minor" else "fail")
        checks.append({"area": "screenshots", "name": name, "status": status, "detail": detail, "severity": severity})
        if not ok:
            print(f"  [{status.upper()}] {name} — {detail}")

    # collect screenshots
    for sub in ["desktop", "mobile", "states"]:
        d = out / sub
        if not d.exists():
            continue
        for p in sorted(d.rglob("*")):
            if p.suffix.lower() in (".png", ".jpg") and p.is_file():
                report["screenshots"][str(p.relative_to(out))] = stats(p)

    def st(rel):
        return report["screenshots"].get(rel)

    # key screenshot content checks
    hero = st("desktop/hero-live.png")
    if hero and "mean" in hero:
        add("desktop/hero-live.png 非空（非黑/非纯色）", hero["mean"] > 6 and hero["std"] > 5, f"mean={hero['mean']} std={hero['std']} nearBlack={hero['nearBlack']}")
    for rel in ["desktop/hero-live.png", "desktop/crystal-mode-glass.png", "desktop/crystal-mode-gold.png", "desktop/crystal-mode-obsidian.png", "desktop/crystal-mode-wire.png",
                "desktop/viewer-modeled.png", "desktop/observatory.png", "desktop/chrysalis.png", "desktop/armillary.png", "desktop/terraces.png",
                "desktop/atelier.png", "desktop/film.png", "desktop/epilogue.png", "desktop/prologue.png", "desktop/footer.png"]:
        s = st(rel)
        if s and "mean" in s:
            add(f"{rel} 非空", s["mean"] > 3 and s["std"] > 3, f"mean={s['mean']} std={s['std']} nearBlack={s['nearBlack']} colors={s['colors']}")
        elif st is not None:
            add(f"{rel} 生成", False, "missing", "minor")
    # mobile key screenshots
    for rel in ["mobile/hero-live.png", "mobile/prologue.png", "mobile/observatory.png", "mobile/chrysalis.png", "mobile/armillary.png", "mobile/terraces.png",
                "mobile/atelier.png", "mobile/film.png", "mobile/epilogue.png", "mobile/menu-open.png", "mobile/lightbox.png"]:
        s = st(rel)
        if s and "mean" in s:
            add(f"{rel} 非空", s["mean"] > 3 and s["std"] > 3, f"mean={s['mean']} std={s['std']} nearBlack={s['nearBlack']} colors={s['colors']}")
        else:
            add(f"{rel} 生成", False, "missing", "minor")

    # diff-based interaction evidence
    pairs = {
        "viewer still (autorotate off, 0.7s apart)": ("states/viewer-modeled.png", "states/viewer-still.png"),
        "viewer drag vs still": ("states/viewer-modeled.png", "states/viewer-dragged.png"),
        "viewer reset vs initial": ("states/viewer-modeled.png", "states/viewer-reset.png"),
        "viewer keyboard vs initial": ("states/viewer-modeled.png", "states/viewer-keyboard.png"),
        "viewer keyboard-Home vs initial": ("states/viewer-modeled.png", "states/viewer-keyboard-reset.png"),
        "crystal glass vs gold": ("states/crystal-frame-glass.png", "states/crystal-frame-gold.png"),
        "crystal glass vs obsidian": ("states/crystal-frame-glass.png", "states/crystal-frame-obsidian.png"),
        "crystal glass vs wire": ("states/crystal-frame-glass.png", "states/crystal-frame-wire.png"),
        "crystal wire vs randomized": ("states/crystal-frame-wire.png", "states/crystal-frame-randomized.png"),
    }
    for label, (a, b) in pairs.items():
        d = diff(out / a, out / b)
        report["diffs"][label] = d
        if "error" in d:
            add(f"像素对比：{label}", False, d["error"], "minor")
            continue
        if "still" in label:
            add(f"像素对比：{label} ≈ 0（静止对照）", d["meanAbsDiff"] < 0.6 and d["changedFrac(>8)"] < 0.01, json.dumps(d))
        elif "reset vs initial" in label or "Home vs initial" in label:
            add(f"像素对比：{label} ≈ 0（复位成功）", d["meanAbsDiff"] < 1.2, json.dumps(d))
        else:
            add(f"像素对比：{label} 明显不同", d["meanAbsDiff"] > 1.0 and d["changedFrac(>8)"] > 0.02, json.dumps(d))

    # video evidence frames
    frames_dir = out / "video-frames"
    frames_dir.mkdir(parents=True, exist_ok=True)
    sources = [
        ("trailer", ROOT / "video/tiangong-trailer.mp4", [0.04, 0.3, 0.55, 0.8]),
        ("turntable", ROOT / "video/armillary-turntable.mp4", [0.02, 0.5]),
    ]
    for label, path, cuts in sources:
        if not path.exists():
            continue
        try:
            out_json = subprocess.run([FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)], capture_output=True, text=True).stdout
            dur = float(json.loads(out_json)["format"]["duration"])
        except Exception:  # noqa: BLE001
            dur = 0
        for i, c in enumerate(cuts):
            target = frames_dir / f"{label}-{i + 1}.jpg"
            subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{dur * c:.2f}", "-i", str(path), "-frames:v", "1", "-q:v", "2", str(target)], capture_output=True)
            if target.exists() and target.stat().st_size > 1000:
                report["videoFrames"][f"{label}-{i + 1}.jpg"] = stats(target)
        report["videoFrames"][f"{label}-duration"] = dur
    add("视频抽帧证据已生成", len([k for k in report["videoFrames"] if k.endswith(".jpg")]) >= 2, f"{len(report['videoFrames'])} entries", "minor")

    # save
    (out / "shots-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    cnt = {"pass": 0, "warn": 0, "fail": 0}
    for c in checks:
        cnt[c["status"]] += 1
    print(f"shots: {cnt} → {out / 'shots-report.json'}")
    for c in checks:
        if c["status"] == "fail":
            print("  FAIL", c["name"], "—", c["detail"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
