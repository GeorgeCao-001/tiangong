#!/usr/bin/env python3
"""TIANGONG · 天工 — QA static integrity checks.

Verifies deliverable files on disk: renders, web copies, metas, GLB/STL, videos,
PDF, fonts coverage, internal links, placeholder/copy scan. No browser needed.

Usage:
  .venv/bin/python tools/qa/qa_assets.py [--out docs/qa/final]

Writes <out>/assets-report.json (+ <out>/pdf/page-*.png, <out>/copy-extract.txt).
Missing files are reported as FAIL (final run) so the report doubles as a
delivery checklist.
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import re
import shutil
import struct
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FFPROBE = str(ROOT / ".tools/ffmpeg-full/ffprobe")
FFMPEG = str(ROOT / ".tools/ffmpeg-full/ffmpeg")
PUBLIC = ROOT / "web/public/assets"
WEB = ROOT / "web"

CHECKS = []
INFO = {}


def check(area, name, ok, detail="", severity="major"):
    status = "pass" if ok else ("warn" if severity == "minor" else "fail")
    CHECKS.append({"area": area, "name": name, "status": status, "detail": str(detail)[:600], "severity": severity})
    if not ok:
        print(f"  [{status.upper()}] {area} :: {name} — {str(detail)[:220]}")
    return ok


def set_info(key, value):
    INFO[key] = value


def sha(path, n=None):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            b = f.read(1 << 20)
            if not b:
                break
            h.update(b)
    return h.hexdigest()


def fmt_bytes(n):
    if n >= 1 << 20:
        return f"{n / (1 << 20):.2f} MB"
    if n >= 1024:
        return f"{n / 1024:.0f} KB"
    return f"{n} B"


# ── images ───────────────────────────────────────────────────────────────────
def img_info(path):
    from PIL import Image
    with Image.open(path) as im:
        return {"w": im.width, "h": im.height, "format": im.format, "mode": im.mode, "bytes": path.stat().st_size}


def check_image(area, path, expect_size=None, formats=("JPEG", "PNG"), max_bytes=None, severity="major"):
    rel = str(path.relative_to(ROOT))
    if not path.exists() or path.stat().st_size == 0:
        return check(area, f"{rel} 存在", False, "missing", severity)
    try:
        inf = img_info(path)
    except Exception as e:  # noqa: BLE001
        return check(area, f"{rel} 可解码", False, str(e), severity)
    ok_fmt = inf["format"] in formats
    ok_size = True if not expect_size else (inf["w"], inf["h"]) == tuple(expect_size)
    ok_bytes = True if not max_bytes else inf["bytes"] <= max_bytes
    detail = f"{inf['format']} {inf['w']}×{inf['h']} {fmt_bytes(inf['bytes'])}"
    check(area, f"{rel} 格式 {('/'.join(formats))}", ok_fmt, detail, severity)
    if expect_size:
        check(area, f"{rel} 尺寸 {expect_size[0]}×{expect_size[1]}", ok_size, detail, severity)
    if max_bytes:
        check(area, f"{rel} 体积 ≤ {fmt_bytes(max_bytes)}", ok_bytes, detail, "minor")
    return inf


def images_section(out):
    area = "renders/web jpg"
    chapters = ["obs", "crystal", "armillary", "terraces"]
    passes = ["hero", "clay", "wire", "normal"]
    set_info("images", {})
    for chap in chapters:
        for p in passes:
            master = ROOT / "renders" / f"{chap}-{p}.png"
            web = PUBLIC / "renders" / f"{chap}-{p}.jpg"
            exp_master = (2400, 1600) if p == "hero" else (1440, 960)
            mi = check_image(area, master, expect_size=exp_master, formats=("PNG",), severity="major")
            wi = check_image(area, web, expect_size=(1920, 1280) if p == "hero" else None, formats=("JPEG",), max_bytes=1600 * 1024)
            if mi:
                INFO["images"][f"renders/{chap}-{p}.png"] = mi
            if wi:
                INFO["images"][f"web/public/assets/renders/{chap}-{p}.jpg"] = wi
        for p in ["detail"]:
            master = ROOT / "renders" / f"{chap}-{p}.png"
            web = PUBLIC / "renders" / f"{chap}-{p}.jpg"
            if master.exists() or web.exists():
                check_image(area, master, formats=("PNG",), severity="minor")
                check_image(area, web, formats=("JPEG",), max_bytes=1600 * 1024, severity="minor")
            else:
                check(area, f"{chap}-detail 可选细节图", False, "not produced (optional per brief)", "minor")
    # details referenced by the site (data-if-present)
    for chap in chapters:
        web = PUBLIC / "renders" / f"{chap}-detail.jpg"
        INFO["images"][f"detail-present-{chap}"] = web.exists()
    # extra armillary mech detail if produced
    for extra in ["armillary-mech-detail"]:
        for base in [ROOT / "renders" / f"{extra}.png", PUBLIC / "renders" / f"{extra}.jpg"]:
            if base.exists():
                check_image(area, base, formats=("PNG", "JPEG"), severity="minor")


# ── metas ────────────────────────────────────────────────────────────────────
META_FIELDS = ["title", "renderer", "samples", "resolution", "render_seconds", "object_count", "triangles", "materials", "description_cn", "description_en"]


def metas_section():
    area = "meta json"
    metas = {}
    for chap in ["obs", "crystal", "armillary", "terraces"]:
        src = ROOT / "renders" / f"{chap}-meta.json"
        pub = PUBLIC / "data" / f"{chap}-meta.json"
        if not check(area, f"renders/{chap}-meta.json 存在", src.exists(), "missing"):
            continue
        try:
            raw = json.loads(src.read_text())
        except Exception as e:  # noqa: BLE001
            check(area, f"renders/{chap}-meta.json 解析", False, str(e))
            continue
        metas[chap] = raw
        flat = json.dumps(raw, ensure_ascii=False).lower()
        missing = [f for f in META_FIELDS if not re.search(rf'"{re.escape(f.lower())}"\s*:\s*(?!null|""|\[\]|\{{\}})', flat)]
        # nested/aliased keys: check the important numbers rather than exact key names
        nums = {}
        for k, v in raw.items():
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                nums[k] = v
        for sub in ("stats", "render", "mesh", "procedural", "scene", "counts"):
            if isinstance(raw.get(sub), dict):
                for k, v in raw[sub].items():
                    if isinstance(v, (int, float)) and not isinstance(v, bool):
                        nums[f"{sub}.{k}"] = v
        INFO.setdefault("metas", {})[chap] = {"keys": list(raw.keys()), "flat_numbers": nums}
        check(area, f"renders/{chap}-meta.json 关键字段", not missing, f"missing: {missing}" if missing else "ok", "minor")
        # resolve numbers for cross-check later
        def find(*names):
            for n in names:
                if isinstance(raw.get(n), (int, float)):
                    return raw[n]
            for sub in raw.values():
                if isinstance(sub, dict):
                    for n in names:
                        if isinstance(sub.get(n), (int, float)):
                            return sub[n]
            return None
        INFO.setdefault("meta_numbers", {})[chap] = {
            "triangles": find("triangles", "triangle_count", "tris", "polycount"),
            "samples": find("samples", "spp"),
            "render_seconds": find("render_seconds", "render_time_seconds", "render_seconds_total", "render_time"),
            "objects": find("object_count", "objects", "objects_total"),
            "resolution": raw.get("resolution") or raw.get("render_resolution"),
            "renderer": raw.get("renderer"),
        }
        if pub.exists():
            try:
                pj = json.loads(pub.read_text())
            except Exception as e:  # noqa: BLE001
                check(area, f"data/{chap}-meta.json 解析", False, str(e))
                pj = None
            if pj is not None:
                def deep_find(obj, names):
                    names = {n.lower().replace("_", "").replace("-", "") for n in names}
                    stack = [obj]
                    while stack:
                        cur = stack.pop(0)
                        if isinstance(cur, dict):
                            for k, v in cur.items():
                                kc = k.lower().replace("_", "").replace("-", "")
                                if kc in names and not isinstance(v, (dict, list)) and v not in (None, ""):
                                    return v
                                if isinstance(v, dict):
                                    stack.append(v)
                    return None
                key_sets = {
                    "triangles": ["triangles", "triangle_count", "tris"],
                    "samples": ["samples", "spp"],
                    "render_seconds": ["render_seconds", "render_time_seconds", "render_time", "seconds"],
                    "objects": ["objects", "object_count"],
                    "resolution": ["resolution"],
                    "folds": ["folds", "petal_layers"],
                    "petals": ["petals", "petal_blades"],
                }
                mism = []
                for label, names in key_sets.items():
                    a = deep_find(raw, names)
                    b = deep_find(pj, names)
                    if a is not None and b is not None and str(a).replace(" ", "") != str(b).replace(" ", ""):
                        mism.append(f"{label}: renders={a} data={b}")
                check(area, f"data/{chap}-meta.json 数值与 renders/{chap}-meta.json 一致", not mism, f"mismatch={mism}" if mism else "numbers match")
        else:
            check(area, f"web/public/assets/data/{chap}-meta.json 存在", False, "missing (site cannot fill [data-meta])")
    # crystal mesh meta (supporting evidence for SDF→mesh numbers)
    cm = ROOT / "renders" / "crystal-mesh-meta.json"
    if cm.exists():
        INFO["crystal_mesh_meta"] = json.loads(cm.read_text())


# ── models ───────────────────────────────────────────────────────────────────
def model_stats_glb(path):
    import trimesh
    scene = trimesh.load(str(path), force="scene")
    geoms = list(scene.geometry.values())
    tris = 0
    verts = 0
    mats = set()
    for g in geoms:
        try:
            tris += int(len(g.faces))
            verts += int(len(g.vertices))
        except Exception:  # noqa: BLE001
            pass
        m = getattr(g.visual, "material", None)
        if m is not None:
            nm = getattr(m, "name", None)
            if nm:
                mats.add(str(nm))
    bounds = None
    try:
        b = scene.bounds
        if b is not None:
            bounds = [round(float(x), 3) for x in list(b[0]) + list(b[1])]
    except Exception:  # noqa: BLE001
        pass
    return {"geometries": len(geoms), "triangles": tris, "vertices": verts, "materials": sorted(mats), "bounds": bounds}


def model_stats_stl(path):
    import trimesh
    obj = trimesh.load(str(path), force="mesh")
    if isinstance(obj, trimesh.Scene):
        obj = obj.dump(concatenate=True)
    return {"triangles": int(len(obj.faces)), "vertices": int(len(obj.vertices)), "watertight": bool(obj.is_watertight), "volume": round(float(abs(obj.volume)), 4) if obj.is_watertight else None, "bounds": [round(float(x), 3) for x in list(obj.bounds[0]) + list(obj.bounds[1])]}


def models_section():
    area = "models"
    INFO["models"] = {}
    for name, kind in [("armillary", "glb"), ("chrysalis", "glb"), ("armillary", "stl"), ("chrysalis", "stl")]:
        src = ROOT / "models" / f"{name}.{kind}"
        pub = PUBLIC / "models" / f"{name}.{kind}"
        rel = f"models/{name}.{kind}"
        if not check(area, f"{rel} 存在", src.exists(), "missing"):
            continue
        try:
            st = model_stats_glb(src) if kind == "glb" else model_stats_stl(src)
        except Exception as e:  # noqa: BLE001
            check(area, f"{rel} 解析 (trimesh)", False, str(e)[:300])
            continue
        INFO["models"][rel] = st
        size = src.stat().st_size
        if kind == "glb":
            check(area, f"{rel} 三角面数合理", st["triangles"] > 1000, f"{st['triangles']:,} tris / {st['geometries']} meshes / {len(st['materials'])} materials", "minor")
            check(area, f"{rel} 材质命名", len(st["materials"]) > 0, f"{len(st['materials'])} materials: {st['materials'][:6]}", "minor")
            check(area, f"{rel} 尺寸合理", size > 100_000, f"{fmt_bytes(size)}", "minor")
            check(area, f"{rel} 场景非空（包围盒）", bool(st["bounds"]) and max(st["bounds"][3:]) - min(st["bounds"][:3]) > 0.01, f"bounds={st['bounds']}", "minor")
            INFO.setdefault("glb", {})[rel] = st
        else:
            check(area, f"{rel} 三角面数", st["triangles"] > 1000, f"{st['triangles']:,} tris", "minor")
            check(area, f"{rel} 水密性（信息）", True, f"watertight={st['watertight']} volume={st['volume']}", "minor")
            INFO.setdefault("stl", {})[rel] = st
        if pub.exists():
            same = sha(src) == sha(pub)
            check(area, f"web/public/assets/{rel} 与 models 副本一致", same, f"{fmt_bytes(size)} vs {fmt_bytes(pub.stat().st_size)}")
        else:
            # armillary.stl is referenced by the site's footer downloads
            severity = "major" if f"{name}.{kind}" in ("armillary.glb", "armillary.stl", "chrysalis.glb") else "minor"
            check(area, f"web/public/assets/{rel} 存在", False, "missing", severity)
    for extra in ["chrysalis.obj", "material.mtl"]:
        p = ROOT / "models" / extra
        INFO.setdefault("model_extras", {})[extra] = p.exists()


# ── video ────────────────────────────────────────────────────────────────────
def run(cmd):
    p = subprocess.run(cmd, capture_output=True, text=True)
    return p.stdout, p.stderr, p.returncode


def ffprobe_json(path):
    out, err, rc = run([FFPROBE, "-v", "error", "-show_format", "-show_streams", "-of", "json", str(path)])
    if rc != 0:
        raise RuntimeError(err.strip()[:300] or f"ffprobe rc={rc}")
    return json.loads(out)


def mp4_top_boxes(path):
    boxes = []
    with open(path, "rb") as f:
        size = os.path.getsize(path)
        pos = 0
        while pos + 8 <= size and len(boxes) < 12:
            f.seek(pos)
            hdr = f.read(16)
            if len(hdr) < 8:
                break
            bsz, typ = struct.unpack(">I4s", hdr[:8])
            if bsz == 1 and len(hdr) >= 16:
                bsz = struct.unpack(">Q", hdr[8:16])[0]
            elif bsz == 0:
                bsz = size - pos
            if bsz < 8:
                break
            boxes.append(typ.decode("latin1"))
            pos += bsz
    return boxes


def volumedetect(path):
    out, err, rc = run([FFMPEG, "-hide_banner", "-nostats", "-i", str(path), "-map", "0:a:0", "-af", "volumedetect", "-f", "null", "-"])
    text = err
    mean = re.search(r"mean_volume:\s*([-\d.]+) dB", text)
    maxv = re.search(r"max_volume:\s*([-\d.]+) dB", text)
    hist = re.search(r"histogram_0db:\s*(\d+)", text)
    return {"mean_db": float(mean.group(1)) if mean else None, "max_db": float(maxv.group(1)) if maxv else None, "hist_0db": int(hist.group(1)) if hist else None}


def video_entry(label, path, expect_w, expect_h, min_dur, max_dur, audio=True, fps_range=None, max_bytes=None):
    area = "video"
    rel = str(path.relative_to(ROOT)) if path.is_relative_to(ROOT) else str(path)
    if not path.exists() or path.stat().st_size == 0:
        return check(area, f"{rel} 存在", False, "missing")
    try:
        pr = ffprobe_json(path)
    except Exception as e:  # noqa: BLE001
        return check(area, f"{rel} ffprobe", False, str(e))
    v = next((s for s in pr["streams"] if s["codec_type"] == "video"), None)
    a = next((s for s in pr["streams"] if s["codec_type"] == "audio"), None)
    dur = float(pr["format"].get("duration", 0))
    size = path.stat().st_size
    boxes = mp4_top_boxes(path)
    faststart = ("moov" in boxes and "mdat" in boxes and boxes.index("moov") < boxes.index("mdat"))
    entry = {
        "file": rel, "bytes": size, "duration": round(dur, 3), "bitrate": int(pr["format"].get("bit_rate", 0)),
        "video": {k: v.get(k) for k in ("codec_name", "profile", "width", "height", "pix_fmt", "avg_frame_rate", "r_frame_rate", "bit_rate", "nb_frames")} if v else None,
        "audio": {k: a.get(k) for k in ("codec_name", "profile", "sample_rate", "channels", "bit_rate")} if a else None,
        "faststart": faststart, "top_boxes": boxes,
    }
    if a:
        entry["volume"] = volumedetect(path)
    INFO.setdefault("videos", {})[label] = entry
    if v:
        check(area, f"{rel} 视频编码 H.264", v.get("codec_name") == "h264", f"{v.get('codec_name')} {v.get('profile')}")
        check(area, f"{rel} 像素格式 yuv420p", v.get("pix_fmt") == "yuv420p", f"{v.get('pix_fmt')}")
        if expect_w is None:
            check(area, f"{rel} 分辨率（方形 ≥ 720）", v.get("width") == v.get("height") and (v.get("width") or 0) >= 720, f"{v.get('width')}×{v.get('height')}", "minor")
        else:
            check(area, f"{rel} 分辨率 {expect_w}×{expect_h}", (v.get("width"), v.get("height")) == (expect_w, expect_h), f"{v.get('width')}×{v.get('height')}")
        if fps_range:
            try:
                num, den = v["avg_frame_rate"].split("/")
                fps = float(num) / float(den)
                check(area, f"{rel} 帧率 {fps_range[0]}–{fps_range[1]}", fps_range[0] <= fps <= fps_range[1], f"{fps:.2f} fps")
            except Exception:  # noqa: BLE001
                pass
    else:
        check(area, f"{rel} 含视频流", False, "no video stream")
    if audio:
        check(area, f"{rel} 含音频流", bool(a), f"{a.get('codec_name') if a else 'none'}")
        if a:
            check(area, f"{rel} 音频 AAC", a.get("codec_name") == "aac", f"{a.get('codec_name')} {a.get('profile')} {a.get('sample_rate')}Hz {a.get('channels')}ch")
            vol = entry.get("volume", {})
            mean = vol.get("mean_db")
            mx = vol.get("max_db")
            check(area, f"{rel} 音频非静音", mean is not None and mean > -45, f"mean={mean} dB max={mx} dB")
            check(area, f"{rel} 音频无削波 (max≤-0.1dB 且 0dB 采样少)", mx is not None and mx <= -0.1 and (vol.get("hist_0db") or 0) < 10, f"max={mx} dB hist0={vol.get('hist_0db')}", "minor")
    check(area, f"{rel} 时长 {min_dur}–{max_dur}s", min_dur <= dur <= max_dur, f"{dur:.2f}s")
    check(area, f"{rel} faststart (moov 在 mdat 前)", faststart, f"boxes={boxes}")
    if max_bytes:
        check(area, f"{rel} 体积 ≤ {fmt_bytes(max_bytes)}", size <= max_bytes, fmt_bytes(size), "minor")
    return entry


def videos_section():
    area = "video"
    pairs = [
        ("trailer-master", ROOT / "video/tiangong-trailer.mp4", 1920, 1080, 40, 60, (23, 31), 40 * 1024 * 1024),
        ("trailer-web", PUBLIC / "video/tiangong-trailer.mp4", 1920, 1080, 40, 60, (23, 31), 40 * 1024 * 1024),
        ("turntable-master", ROOT / "video/armillary-turntable.mp4", None, None, 1, 20, (20, 60), 20 * 1024 * 1024),
        ("turntable-web", PUBLIC / "video/armillary-turntable.mp4", None, None, 1, 20, (20, 60), 20 * 1024 * 1024),
    ]
    for label, path, w, h, mn, mx, fps, mb in pairs:
        video_entry(label, path, w, h, mn, mx, audio=(label.startswith("trailer")), fps_range=fps, max_bytes=mb)
    # trailer must have audio; turntable is silent
    for label, path in [("trailer-master", ROOT / "video/tiangong-trailer.mp4"), ("trailer-web", PUBLIC / "video/tiangong-trailer.mp4")]:
        if path.exists():
            pr = ffprobe_json(path)
            has_a = any(s["codec_type"] == "audio" for s in pr["streams"])
            check(area, f"{path.relative_to(ROOT)} 含音轨", has_a, "audio stream present" if has_a else "no audio stream")
    # numeric claims in PIPELINE/README vs actual (turntable 72 frames / 960 or 720)
    if (ROOT / "video/tiangong-trailer.mp4").exists():
        pr = ffprobe_json(ROOT / "video/tiangong-trailer.mp4")
        v = next((x for x in pr["streams"] if x["codec_type"] == "video"), None)
        if v:
            INFO["trailer_actual"] = {"width": v.get("width"), "height": v.get("height"), "fps": v.get("avg_frame_rate"), "pix_fmt": v.get("pix_fmt"), "duration": float(pr["format"].get("duration", 0)), "frames": v.get("nb_frames")}
    # copies identical
    for name in ["tiangong-trailer.mp4", "armillary-turntable.mp4"]:
        a, b = ROOT / "video" / name, PUBLIC / "video" / name
        if a.exists() and b.exists():
            check(area, f"video/{name} 与 web 副本一致", sha(a) == sha(b), f"{fmt_bytes(a.stat().st_size)} vs {fmt_bytes(b.stat().st_size)}")
        elif a.exists() and not b.exists():
            check(area, f"web/public/assets/video/{name} 存在", False, "missing")
    # posters
    poster_candidates = [
        ROOT / "video/trailer-poster.jpg", PUBLIC / "video/trailer-poster.jpg",
        ROOT / "video/turntable-poster.jpg", PUBLIC / "video/turntable-poster.jpg",
    ]
    for p in poster_candidates:
        if p.exists():
            check_image(area, p, formats=("JPEG",), max_bytes=900 * 1024, severity="minor")
            if p.name == "trailer-poster.jpg":
                inf = img_info(p)
                check(area, f"{p.relative_to(ROOT)} 尺寸 1920×1080", (inf["w"], inf["h"]) == (1920, 1080), f"{inf['w']}×{inf['h']}", "minor")
        else:
            sev = "major" if p.name == "trailer-poster.jpg" and p.parent == PUBLIC / "video" else "minor"
            check(area, f"{p.relative_to(ROOT)} 存在", False, "missing", sev)
    # social assets
    social = []
    for d in [ROOT / "docs/social", ROOT / "video", PUBLIC / "ui", PUBLIC / "video"]:
        if d.exists():
            for f in sorted(d.iterdir()):
                if f.suffix.lower() in (".jpg", ".png", ".webp"):
                    social.append(str(f.relative_to(ROOT)))
    INFO["image_files_social"] = social


# ── PDF ──────────────────────────────────────────────────────────────────────
def pdf_section(out):
    area = "pdf"
    pdf = ROOT / "docs/TIANGONG-Atlas.pdf"
    if not check(area, "docs/TIANGONG-Atlas.pdf 存在", pdf.exists() and pdf.stat().st_size > 0, "missing"):
        return
    import fitz  # PyMuPDF
    doc = fitz.open(str(pdf))
    INFO["pdf"] = {"bytes": pdf.stat().st_size, "pages": doc.page_count, "meta": {k: v for k, v in (doc.metadata or {}).items() if v}}
    check(area, "PDF 页数合理 (6–40)", 6 <= doc.page_count <= 40, f"{doc.page_count} pages")
    sizes = []
    fonts = {}
    texts = []
    render_dir = out / "pdf"
    render_dir.mkdir(parents=True, exist_ok=True)
    for i, page in enumerate(doc):
        r = page.rect
        sizes.append((round(r.width), round(r.height)))
        for f in page.get_fonts(full=True):
            xref, ext, ftype, basefont, name, enc = f[:6]
            fonts.setdefault(basefont, {"ext": ext, "type": ftype, "pages": []})["pages"].append(i + 1)
            if ext and ext != "n/a" and not str(basefont).startswith("T"):
                pass
        texts.append(page.get_text())
        if i < 40:
            pix = page.get_pixmap(dpi=96)
            pix.save(str(render_dir / f"page-{i + 1:02d}.png"))
    INFO["pdf"]["page_sizes"] = sorted(set(sizes))
    INFO["pdf"]["fonts"] = fonts
    check(area, "PDF 页面尺寸 A4（或统一）", len(set(sizes)) == 1, f"sizes={sorted(set(sizes))}", "minor")
    unembedded = [n for n, f in fonts.items() if not f["ext"] or f["ext"] == "n/a"]
    # Type3 fonts are embedded glyph procedures (Chromium emits them for subset variable fonts);
    # base-14 (Helvetica...) show ext n/a but need no embedding.
    real_unembedded = [n for n, f in fonts.items() if (not f["ext"] or f["ext"] == "n/a") and f["type"] != "Type3" and not re.match(r"Helvetica|Times|Courier|Symbol|ZapfDingbats", n or "", re.I)]
    types = {}
    for n, f in fonts.items():
        types[f["type"]] = types.get(f["type"], 0) + 1
    INFO["pdf"]["font_types"] = types
    INFO["pdf"]["embedded_fonts"] = [n for n in fonts if n not in unembedded]
    INFO["pdf"]["unembedded_fonts"] = unembedded
    check(area, "PDF 字体嵌入（无未嵌入非基础字体）", not real_unembedded, f"unembedded={unembedded[:8]}" + (f" real={real_unembedded[:8]}" if real_unembedded else ""), "minor")
    full = "\n".join(texts)
    (out / "pdf-text.txt").write_text(full, encoding="utf-8")
    INFO["pdf"]["chars"] = len(full)
    INFO["pdf"]["replacement_chars"] = full.count("\ufffd") + full.count("□")
    check(area, "PDF 文本提取无缺字替换符", INFO["pdf"]["replacement_chars"] == 0, f"replacement/box chars={INFO['pdf']['replacement_chars']}")
    check(area, "PDF 文本可提取（非纯图片）", len(full.strip()) > 400, f"{len(full.strip())} chars")
    # placeholder / typo scan
    bad = []
    for pat in ["PLATE IN PREPARATION", "Lorem", "lorem", "TODO", "TBD", "coming soon", "Coming Soon", "准备中", "即将公布"]:
        if pat in full:
            bad.append(pat)
    check(area, "PDF 无占位文案", not bad, f"found={bad}")
    # links inside PDF
    links = []
    for page in doc:
        for l in page.get_links():
            if l.get("uri"):
                links.append(l["uri"])
    INFO["pdf"]["links"] = links[:30]
    INFO["pdf"]["page_sizes_detail"] = sizes


# ── fonts coverage ───────────────────────────────────────────────────────────
def fonts_section(out):
    area = "fonts"
    from fontTools.ttLib import TTFont
    font_dir = WEB / "public/fonts"
    families = {
        "Tiangong Serif": font_dir / "tiangong-serif.woff2",
        "Cormorant": font_dir / "cormorant.woff2",
        "Cormorant Italic": font_dir / "cormorant-italic.woff2",
        "Plex Mono": font_dir / "plex-mono-400.woff2",
    }
    cmaps = {}
    for fam, p in families.items():
        if not check(area, f"字体 {p.name} 存在", p.exists(), "missing"):
            continue
        f = TTFont(str(p))
        cmap = set()
        for t in f["cmap"].tables:
            cmap |= set(t.cmap.keys())
        cmaps[fam] = cmap
        INFO.setdefault("fonts", {})[p.name] = {"glyphs": len(cmap), "bytes": p.stat().st_size}
    # text source: index.html visible-ish text + attributes
    raw_html = (WEB / "index.html").read_text(encoding="utf-8")
    body = re.sub(r"<script[\s\S]*?</script>", " ", raw_html)
    body = re.sub(r"<style[\s\S]*?</style>", " ", body)
    body = re.sub(r"<noscript[\s\S]*?</noscript>", " ", body)
    body = re.sub(r"<!--[\s\S]*?-->", " ", body)
    attrs = re.findall(r'(?:alt|aria-label|title|content|data-title|data-desc|data-zoom-caption|data-copy)="([^"]*)"', body)
    text_body = html.unescape(re.sub(r"<[^>]+>", " ", body))
    text = html.unescape(" ".join(attrs) + " " + text_body)
    chars = sorted({c for c in text if ord(c) > 0x2E7F or c in "—…·“”‘’《》〈〉、。，；：！？（）【】「」『』"})
    union = set().union(*cmaps.values()) if cmaps else set()
    tiangong = cmaps.get("Tiangong Serif", set())
    missing_union = [c for c in chars if ord(c) not in union]
    missing_tiangong_cjk = [c for c in chars if ("\u4e00" <= c <= "\u9fff" or "\u3400" <= c <= "\u4dbf" or c in "，。、；：？！“”‘’（）《》【】「」『』〈〉…—·") and ord(c) not in tiangong]
    INFO["font_coverage"] = {"checked_chars": len(chars), "missing_in_union": missing_union, "missing_cjk_in_tiangong": missing_tiangong_cjk}
    check(area, "站内非 ASCII 字符均有字体覆盖（三字体并集）", not missing_union, f"missing={''.join(missing_union)[:80]} ({len(missing_union)})")
    check(area, "所有中文/全角标点被 Tiangong Serif 覆盖", not missing_tiangong_cjk, f"missing={''.join(missing_tiangong_cjk)[:80]} ({len(missing_tiangong_cjk)})")
    # other text sources: catalogue HTML + social html
    for extra, path, fams in [
        ("catalogue", ROOT / "docs/catalogue/index.html", None),
        ("social", ROOT / "docs/social/social.html", None),
    ]:
        if not path.exists():
            continue
        h = path.read_text(encoding="utf-8", errors="ignore")
        h = re.sub(r"<script[\s\S]*?</script>|<style[\s\S]*?</style>", " ", h)
        t = html.unescape(re.sub(r"<[^>]+>", " ", h))
        cs = sorted({c for c in t if "\u4e00" <= c <= "\u9fff"})
        mu = [c for c in cs if ord(c) not in union]
        INFO.setdefault("font_coverage_extra", {})[extra] = {"cjk_chars": len(cs), "missing_in_union": "".join(mu)}
        check(area, f"{extra} 中文均有字体覆盖", not mu, f"missing={''.join(mu)[:80]} ({len(mu)})", "minor")


# ── links / copy ─────────────────────────────────────────────────────────────
PLACEHOLDERS = [
    "PLATE IN PREPARATION", "图版制作中", "PREMIERE SOON", "即将放映", "即将公布", "TBA",
    "EXPORT IN PREPARATION", "网格导出准备中", "模型导出准备中", "PREMIERE", "BEING PREPARED",
    "整理中", "准备中", "PLACEHOLDER", "Lorem", "lorem ipsum", "TODO", "TBD", "coming soon", "Coming soon",
]


def html_text_lines(raw):
    body = re.sub(r"<script[\s\S]*?</script>|<style[\s\S]*?</style>|<noscript[\s\S]*?</noscript>|<!--[\s\S]*?-->", " ", raw)
    # keep block boundaries
    body = re.sub(r"</(p|div|li|dt|dd|h[1-6]|section|figcaption|span|em|strong|button|a|td|th)>", "\n", body, flags=re.I)
    lines = []
    for chunk in body.split("\n"):
        t = html.unescape(re.sub(r"<[^>]+>", " ", chunk))
        t = re.sub(r"\s+", " ", t).strip()
        if t:
            lines.append(t)
    return lines


def links_section(out):
    area = "links"
    raw = (WEB / "index.html").read_text(encoding="utf-8")
    ids = set(re.findall(r'\bid="([^"]+)"', raw))
    # anchors
    anchors = sorted(set(re.findall(r'href="#([^"]+)"', raw)))
    bad_anchors = [a for a in anchors if a not in ids]
    check(area, "站内锚点均有对应 id", not bad_anchors, f"missing={bad_anchors}")
    INFO["anchors"] = anchors
    # asset references
    asset_refs = set()
    for attr in ("data-asset", "data-asset-href", "data-if-present", "data-if-absent", "data-poster-asset", "data-file-size", "data-zoom-group"):
        for v in re.findall(rf'{attr}="([^"]+)"', raw):
            if attr == "data-zoom-group":
                continue
            asset_refs.add(v)
    missing_assets = []
    for key in sorted(asset_refs):
        if not (PUBLIC / key).exists():
            missing_assets.append(key)
    check(area, "HTML 引用的资产文件均存在", not missing_assets, f"missing={missing_assets}")
    INFO["referenced_assets"] = sorted(asset_refs)
    # direct src/href asset paths (e.g. og:image, favicon, fonts)
    direct = set(re.findall(r'(?:href|src|content)="(/[^"#]+)"', raw))
    direct = {d for d in direct if not d.startswith("//")}
    missing_direct = []
    for d in sorted(direct):
        if d.startswith("/src/"):
            continue
        p = WEB / "public" / d.lstrip("/")
        if not p.exists():
            missing_direct.append(d)
    check(area, "HTML 直接引用的本地文件均存在", not missing_direct, f"missing={missing_direct}")
    INFO["direct_refs"] = sorted(direct)
    # external URLs
    ext = sorted(set(re.findall(r'https?://[^\s"\'<>]+', raw)))
    ext = [e for e in ext if not e.startswith("http://www.w3.org") and not e.startswith("http://127.0.0.1")]
    INFO["external_urls_in_html"] = ext
    check(area, "HTML 无外部运行时资源链接", not ext, f"external={ext}", "minor")
    # OG / twitter / canonical
    for prop in ["og:title", "og:description", "og:image", "og:type"]:
        found = re.search(rf'<meta property="{prop}" content="([^"]*)"', raw)
        check(area, f'<meta property="{prop}"> 存在且非空', bool(found and found.group(1).strip()), found.group(1) if found else "missing", "minor")
    check(area, '<meta name="twitter:card">', bool(re.search(r'<meta name="twitter:card"', raw)), "", "minor")
    og = re.search(r'og:image" content="([^"]+)"', raw)
    if og and og.group(1).startswith("/"):
        p = WEB / "public" / og.group(1).lstrip("/")
        check(area, f"og:image 文件存在 ({og.group(1)})", p.exists(), "missing", "minor")
        if p.exists():
            inf = img_info(p)
            INFO["og_image"] = inf
            check(area, "og:image 尺寸 1200×630 或 1920×1080", (inf["w"], inf["h"]) in [(1200, 630), (1920, 1080)], f"{inf['w']}×{inf['h']}", "minor")
    check(area, 'html lang="zh-CN"', bool(re.search(r'<html[^>]+lang="zh-CN"', raw)), "", "minor")
    check(area, "favicon 存在", (WEB / "public/assets/ui/favicon.svg").exists(), "", "minor")
    # internal download links vs manifest
    manifest_p = PUBLIC / "manifest.json"
    if manifest_p.exists():
        man = json.loads(manifest_p.read_text())["files"]
        actual = {}
        for p in PUBLIC.rglob("*"):
            if p.is_file() and p.name not in ("manifest.json",):
                actual[str(p.relative_to(PUBLIC)).replace(os.sep, "/")] = p.stat().st_size
        missing_in_manifest = sorted(set(actual) - set(man))
        extra_manifest = sorted(set(man) - set(actual))
        mismatch_size = [k for k in set(man) & set(actual) if man[k] != actual[k]]
        check(area, "manifest.json 覆盖全部 assets 文件", not missing_in_manifest, f"not in manifest={missing_in_manifest[:8]}", "major")
        check(area, "manifest.json 无过期条目", not extra_manifest, f"stale={extra_manifest[:8]}")
        check(area, "manifest.json 文件大小与磁盘一致", not mismatch_size, f"mismatch={mismatch_size[:8]}")
        INFO["manifest_files"] = len(man)
        INFO["public_assets_bytes"] = sum(actual.values())
        INFO["public_assets_count"] = len(actual)
    else:
        check(area, "web/public/assets/manifest.json 存在", False, "missing")
    # expected delivered assets (the checklist)
    expected = []
    for c in ["obs", "crystal", "armillary", "terraces"]:
        expected += [f"renders/{c}-hero.jpg", f"renders/{c}-clay.jpg", f"renders/{c}-wire.jpg", f"renders/{c}-normal.jpg"]
    expected += ["models/armillary.glb", "models/chrysalis.glb", "models/armillary.stl",
                 "video/tiangong-trailer.mp4", "video/armillary-turntable.mp4", "video/trailer-poster.jpg"]
    expected += [f"data/{c}-meta.json" for c in ["obs", "crystal", "armillary", "terraces"]]
    missing_expected = [e for e in expected if not (PUBLIC / e).exists()]
    check(area, "最终资产清单全部就位（web/public/assets）", not missing_expected, f"missing={missing_expected}")
    INFO["expected_missing"] = missing_expected
    # catalogue PDF served from web/public/assets (the site injects PDF links from the manifest)
    pdfs = sorted(PUBLIC.rglob("*.pdf"))
    INFO["public_pdfs"] = [str(p.relative_to(PUBLIC)) for p in pdfs]
    atlas = ROOT / "docs/TIANGONG-Atlas.pdf"
    check(area, "图录 PDF 已发布到 web/public/assets（页面可下载）", len(pdfs) > 0, f"none (expected a copy of docs/TIANGONG-Atlas.pdf); docs pdf exists={atlas.exists()}")
    for p in pdfs:
        if atlas.exists():
            check(area, f"web/public/assets/{p.relative_to(PUBLIC)} 与 docs/TIANGONG-Atlas.pdf 一致", p.stat().st_size == atlas.stat().st_size and sha(p) == sha(atlas), f"{fmt_bytes(p.stat().st_size)} vs {fmt_bytes(atlas.stat().st_size)}")
    # placeholder scan (HTML source; browser run confirms visibility)
    hits = []
    for line in html_text_lines(raw):
        for pat in PLACEHOLDERS:
            if pat in line:
                hits.append({"pattern": pat, "line": line[:160]})
    INFO["placeholder_hits_static"] = hits
    check(area, "HTML 源码不含未清理的占位提示（静态）", not [h for h in hits if h["pattern"] in ("PLACEHOLDER", "Lorem", "lorem ipsum", "TODO", "TBD")], f"hits={len(hits)} (fallback-only strings may be hidden at runtime; browser run checks visibility)")
    # copy excerpt for manual proofreading
    (out / "copy-extract.txt").write_text("\n".join(html_text_lines(raw)), encoding="utf-8")
    INFO["copy_lines"] = len(html_text_lines(raw))
    # docs provided?
    for f in ["README.md", "web/README.md", "docs/AUDIO.md", "docs/QA.md", "docs/PIPELINE.md"]:
        exists = (ROOT / f).exists()
        INFO.setdefault("docs_present", {})[f] = exists
    # hard-coded facts for cross-check
    facts = {}
    for pat, label in [
        (r"(\d[\d,]*)\s*(?:spp|SAMPLES|采样)", "samples"),
        (r"(\d[\d,]*)\s*(?:三角面|个三角|triangles|TRIS)", "triangles"),
        (r"(\d+)\s*×\s*(\d+)", "resolution"),
        (r"(\d+(?:\.\d+)?)\s*(?:分钟|min\b|分\b)", "minutes"),
        (r"(\d+)\s*(?:FPS|fps)", "fps"),
    ]:
        found = re.findall(pat, "\n".join(html_text_lines(raw)))
        if found:
            facts[label] = found[:40]
    INFO["hardcoded_facts"] = facts


def inventory_section(out):
    area = "inventory"
    def du(path):
        total = 0
        count = 0
        if not path.exists():
            return 0, 0
        for p in path.rglob("*"):
            if p.is_file():
                total += p.stat().st_size
                count += 1
        return total, count
    inv = {}
    for label, rel in [
        ("web/dist-qa", "web/dist-qa"), ("web/dist", "web/dist"), ("web/public", "web/public"),
        ("renders", "renders"), ("models", "models"), ("video", "video"), ("docs", "docs"),
        ("tools", "tools"), ("scenes", "scenes"), ("web/src", "web/src"),
    ]:
        p = ROOT / rel
        b, c = du(p)
        inv[label] = {"bytes": b, "mb": round(b / 1048576, 2), "files": c}
    INFO["inventory"] = inv
    dq = ROOT / "web/dist-qa"
    if dq.exists():
        files = sorted([(p.stat().st_size, str(p.relative_to(dq))) for p in dq.rglob("*") if p.is_file()], reverse=True)
        INFO["dist_qa_top"] = [{"path": p, "bytes": s, "human": fmt_bytes(s)} for s, p in files[:15]]
        total = sum(s for s, _ in files)
        check(area, "web/dist-qa 体积 25–40MB 指引内（20–45MB 可接受）", 20 * 1048576 <= total <= 45 * 1048576, f"{total / 1048576:.2f} MB / {len(files)} files", "minor")
        INFO["dist_qa_bytes"] = total
    else:
        check(area, "web/dist-qa 已构建", False, "missing")
    # largest files overall in assets
    big = []
    for d in [PUBLIC, ROOT / "renders", ROOT / "video", ROOT / "models"]:
        if d.exists():
            for p in d.rglob("*"):
                if p.is_file() and p.stat().st_size > 500_000:
                    big.append((p.stat().st_size, str(p.relative_to(ROOT))))
    big.sort(reverse=True)
    INFO["largest_files"] = [{"path": p, "bytes": s, "human": fmt_bytes(s)} for s, p in big[:20]]
    # README / docs facts
    for f in ["README.md", "web/README.md"]:
        p = ROOT / f
        if p.exists():
            t = p.read_text(encoding="utf-8", errors="ignore")
            INFO.setdefault("readme", {})[f] = {"bytes": len(t), "lines": t.count("\n") + 1}
            bad = [pat for pat in ("Lorem", "TODO", "TBD", "coming soon", "PLATE IN PREPARATION", "准备中") if pat in t]
            check(area, f"{f} 无占位文案", not bad, f"found={bad}", "minor")
    # placeholder fallback presence in built HTML
    built = ROOT / "web/dist-qa/index.html"
    if built.exists():
        b = built.read_text(encoding="utf-8", errors="ignore")
        INFO["built_html_bytes"] = len(b)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.environ.get("QA_OUT", str(ROOT / "docs/qa/final")))
    args = ap.parse_args()
    out = Path(args.out)
    if not out.is_absolute():
        out = ROOT / out
    out.mkdir(parents=True, exist_ok=True)

    print("== TIANGONG QA · assets ==")
    inventory_section(out)
    images_section(out)
    metas_section()
    models_section()
    videos_section()
    pdf_section(out)
    fonts_section(out)
    links_section(out)

    counts = {"pass": 0, "warn": 0, "fail": 0}
    for c in CHECKS:
        counts[c["status"]] += 1
    report = {"generatedAt": __import__("datetime").datetime.now().isoformat(timespec="seconds"), "out": str(out.relative_to(ROOT)) if out.is_relative_to(ROOT) else str(out), "counts": counts, "checks": CHECKS, "info": INFO}
    (out / "assets-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n== {counts} → {out / 'assets-report.json'}")
    missing = [c for c in CHECKS if c["status"] == "fail"]
    if missing:
        print("FAILURES:")
        for c in missing:
            print(f"  - [{c['area']}] {c['name']}: {c['detail'][:200]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
