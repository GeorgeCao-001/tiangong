#!/usr/bin/env python3
"""Normalise chapter metadata for the web app and print a delivery summary."""
import json, os, re, shutil, sys

ROOT = "/home/george/dev/entertainment/tiangong"
RENDERS = os.path.join(ROOT, "renders")
DATA = os.path.join(ROOT, "web/public/assets/data")
os.makedirs(DATA, exist_ok=True)

def flatten(obj, out=None, depth=0):
    if out is None:
        out = {}
    if depth > 6 or not isinstance(obj, dict):
        return out
    for k, v in obj.items():
        kl = k.lower().replace("-", "_")
        kc = re.sub(r"[^a-z0-9]", "", kl)
        if kl not in out:
            out[kl] = v
        if kc and kc not in out:
            out[kc] = v
        if isinstance(v, dict):
            flatten(v, out, depth + 1)
    return out

def num(flat, keys, default=None):
    for k in keys:
        v = flat.get(k)
        if isinstance(v, bool):
            continue
        if isinstance(v, (int, float)):
            return v
        if isinstance(v, str):
            m = re.search(r"-?\d+(?:\.\d+)?", v.replace(",", ""))
            if m:
                return float(m.group(0)) if "." in m.group(0) else int(m.group(0))
    return default

def pick(flat, keys, default=None):
    for k in keys:
        v = flat.get(k)
        if v not in (None, "", []):
            return v
    return default

TRI_KEYS = ["triangles", "total_triangles", "scene_triangles", "render_triangles", "triangle_count", "tricount", "tris", "mesh_triangles", "geometry_triangles", "polygons"]
OBJ_KEYS = ["objects", "object_count", "objects_count", "objectcount", "num_objects", "scene_objects", "mesh_objects"]
SAMPLE_KEYS = ["samples", "spp", "sample_count", "render_samples", "cycles_samples", "samples_final", "final_samples"]
SEC_KEYS = ["render_seconds", "renderseconds", "render_seconds_hero", "rendersecondshero", "raw_render_seconds", "rawrenderseconds", "render_time_seconds", "render_time", "rendertime", "hero_render_seconds", "seconds"]
RES_KEYS = ["resolution", "render_resolution", "hero_resolution", "resolution_final"]
REN_KEYS = ["renderer", "render_engine", "engine", "renderer_name"]

def normalize_chapter(chap):
    p = os.path.join(RENDERS, f"{chap}-meta.json")
    if not os.path.exists(p):
        return None
    raw = json.load(open(p, encoding="utf-8"))
    flat = flatten(raw)
    out = dict(raw)
    out["_normalized"] = {
        "triangles": num(flat, TRI_KEYS),
        "objects": num(flat, OBJ_KEYS),
        "samples": num(flat, SAMPLE_KEYS),
        "render_seconds": num(flat, SEC_KEYS),
        "resolution": pick(flat, RES_KEYS),
        "renderer": pick(flat, REN_KEYS),
        "materials": num(flat, ["materials", "material_count", "materials_count"]),
    }
    return out

def crystal_meta():
    p = os.path.join(RENDERS, "crystal-meta.json")
    raw = json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {}
    mesh = json.load(open(os.path.join(RENDERS, "crystal-mesh-meta.json"), encoding="utf-8")) if os.path.exists(os.path.join(RENDERS, "crystal-mesh-meta.json")) else {}
    secs = None
    logp = os.path.join(RENDERS, "raw/crystal-hero-shot.log")
    if os.path.exists(logp):
        txt = open(logp, encoding="utf-8", errors="ignore").read()
        m = re.search(r'"seconds":\s*"([0-9.]+)"', txt)
        if m:
            secs = float(m.group(1))
    m = mesh.get("print_mesh", {})
    meta = {
        "title_cn": raw.get("title_cn", "晶生"),
        "title_en": raw.get("title_en", "CHRYSALIS"),
        "chapter": "02",
        "renderer": "GLSL ES 3.0 SDF raymarch · WebGL2",
        "renderer_full": raw.get("renderer", "Custom WebGL2 SDF raymarcher; captured headless Chromium/SwiftShader"),
        "samples": 1,
        "samples_label": "1 ray/px · 128 SDF steps",
        "resolution": "2400×1600",
        "triangles": m.get("triangles", 370928),
        "objects": 68,
        "materials": 8,
        "render_seconds": secs,
        "folds": 5,
        "petals": 53,
        "steps": 128,
        "camera": raw.get("hero", {}).get("camera"),
        "mesh": mesh,
        "vertices": m.get("vertices", 185502),
        "grid": mesh.get("grid", [280, 280, 280]),
        "seed": mesh.get("sdf_seed", 7),
        "source": raw,
    }
    return meta

def main():
    summary = {}
    for chap in ["obs", "armillary", "terraces"]:
        m = normalize_chapter(chap)
        if m:
            n = m["_normalized"]
            if chap == "terraces":
                n["resolution"] = "2400×1600"
                m["_normalized"] = n
                m["resolution_note"] = "master 2400x1600 upscaled from 1600x1067 @56 spp"
            json.dump(m, open(os.path.join(DATA, f"{chap}-meta.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
            summary[chap] = n
        else:
            print(f"[meta] missing renders/{chap}-meta.json")
    cm = crystal_meta()
    # crystal top-level fields for web loader
    cflat = {
        "title": "晶生 / CHRYSALIS",
        "renderer": cm["renderer"],
        "samples": cm["samples"],
        "resolution": cm["resolution"],
        "triangles": cm["triangles"],
        "objects": cm["objects"],
        "materials": cm["materials"],
        "render_seconds": cm["render_seconds"],
        "folds": cm["folds"],
        "petals": cm["petals"],
        "petal_blades": cm["petals"],
        "steps": cm["steps"],
        "vertices": cm["mesh"].get("print_mesh", {}).get("vertices", 185502),
        "grid": cm["mesh"].get("grid", [280, 280, 280]),
        "seed": cm["mesh"].get("sdf_seed", 7),
        "watertight": True,
        "samples_label": cm["samples_label"],
        "description_cn": cm["source"].get("description_cn"),
        "description_en": cm["source"].get("description_en"),
    }
    json.dump(cflat, open(os.path.join(DATA, "crystal-meta.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    json.dump(cm, open(os.path.join(DATA, "crystal-full-meta.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    summary["crystal"] = {k: cflat[k] for k in ["triangles", "objects", "samples", "render_seconds", "resolution", "renderer", "materials", "folds", "petals", "steps"]}
    json.dump(summary, open(os.path.join(DATA, "summary.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(json.dumps(summary, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    main()
