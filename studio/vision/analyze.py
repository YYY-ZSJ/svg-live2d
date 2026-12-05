"""Analyze one flattened illustration without using project polygons or artist prompts."""
import argparse
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps

from hair_links import PAIRING_MODES, match_candidates, pairing_range, track_ids
from hair_traces import extract
from image_junctions import rgb_orders
from materials import PALETTE, group_probabilities, owners
from models import JOINTS, MATERIALS, PARTS, SCORE_FLOOR, UNKNOWN_PART, Models, foreground_box
from occlusion import local_orders
from portrait import head_box
from depth_cues import hints

BONES = ((5, 6), (5, 7), (7, 9), (6, 8), (8, 10), (5, 11), (6, 12),
         (11, 12), (11, 13), (13, 15), (12, 14), (14, 16))


def load_rgb(path):
    with Image.open(path) as im:
        rgba = ImageOps.exif_transpose(im).convert("RGBA")
        matte = Image.new("RGBA", rgba.size, "white")
        matte.alpha_composite(rgba)
        return np.asarray(matte.convert("RGB"))


def infer_materials(rgb, models, raw, turns):
    h,w = rgb.shape[:2]
    whole = models.portrait.portrait_view(rgb) if models.portrait else None
    portrait_frame = whole is not None or head_box(rgb, raw) == (0, 0, w, h)
    semantic_turns = 0 if portrait_frame else turns
    probabilities = raw if semantic_turns == 0 else np.rot90(
        models.probabilities(np.rot90(rgb, semantic_turns)), -semantic_turns)
    return owners(rgb, probabilities, models.portrait, semantic_turns, whole)


def analyze(rgb, models, hair_mode="sampled-fraction"):
    h, w = rgb.shape[:2]
    raw = models.probabilities(rgb)
    ph, pw = raw.shape[:2]
    box = foreground_box(1 - raw[:, :, 0]) * np.array([(w-1)/max(pw-1,1), (h-1)/max(ph-1,1)] * 2)
    pose_set, qualities, turns = models.orientations(rgb, box)
    material, parts, uncertain, roi = infer_materials(rgb, models, raw, turns)
    baseline = cv2.resize(group_probabilities(raw), (w, h)).argmax(axis=2).astype(np.uint8)
    junctions = local_orders(parts)
    for item in junctions:
        item["source"] = "semantic_regions"
    junctions.extend(rgb_orders(rgb, parts))
    fragments = extract(rgb, material)
    gap, single = pairing_range(material == 3, hair_mode)
    bridges, alternatives, ends, candidates = match_candidates(
        fragments, (material == 1) | (material == 2), gap, single_interval=single)
    tracks = track_ids(len(fragments), bridges)
    traces = []
    for i, fragment in enumerate(fragments):
        xy = cv2.approxPolyDP(fragment.points.astype(np.float32), .45, False).reshape(-1, 2)
        traces.append({"id": i, "track": tracks[i], "status": "visible_contour", "points": xy.astype(int).tolist()})
    points, scores, statuses = models.refine_arms(rgb, box, turns, pose_set[turns])
    joints = [{"name": name, "xy": p.round(2).tolist() if s >= SCORE_FLOOR else None,
               "response": round(float(s), 4), "support": support}
              for name, p, s, support in zip(JOINTS, points, scores, statuses)]
    scene = {"schema": 1, "size": [w, h], "source_rgb_sha256": hashlib.sha256(rgb.tobytes()).hexdigest(),
             "coordinates": "source pixels, x right, y down",
             "portrait_expert": models.portrait is not None, "expert_box": roi,
             "part_labels": list(PARTS), "unknown_part": UNKNOWN_PART, "material_labels": list(MATERIALS),
             "pose": {"input_box": box.round(2).tolist(), "ccw_degrees": 90*turns,
                      "orientation_responses": qualities.round(4).tolist(), "joints": joints},
             "uncertain_fraction": round(float(uncertain.mean()), 5), "junctions": junctions,
             "hair": {"mode": hair_mode, "max_gap_px": gap, "endpoints": ends, "endpoints_with_candidates": candidates,
                      "fragments": traces, "bridges": bridges, "alternatives": alternatives}}
    views = models.depth.views(rgb) if models.depth else ()
    scene["depth_hints"] = hints(rgb, parts, views, junctions) if views else []
    return scene, (baseline, material, parts, uncertain, *views)


def overlay(rgb, scene, material):
    out = cv2.addWeighted(rgb, .68, PALETTE[material], .32, 0)
    width = max(1, round(max(material.shape) / 650))
    joints = scene["pose"]["joints"]
    for a, b in BONES:
        pts = [joints[i]["xy"] for i in (a, b)]
        if all(p is not None for p in pts):
            xy = np.rint(pts).astype(int)
            cv2.line(out, xy[0], xy[1], (239, 225, 134), width, cv2.LINE_AA)
    for v in scene["junctions"]:
        if v["status"] == "supported":
            cv2.circle(out, tuple(np.rint(v["at"]).astype(int)), width+2, (12, 60, 100), 1, cv2.LINE_AA)
    return out


def hair_svg(scene):
    w, h = scene["size"]
    lines = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" fill="none" stroke-linecap="round">',
             '<g id="visible" stroke="#6751af" stroke-width="1.2">']
    for item in scene["hair"]["fragments"]:
        points = " ".join(f"{x},{y}" for x, y in item["points"])
        lines.append(f'<polyline id="f{item["id"]}" data-track="{item["track"]}" points="{points}"/>')
    lines.append('</g><g id="inferred" stroke="#dd641f" stroke-width="1.6" stroke-dasharray="3 2">')
    for item in scene["hair"]["bridges"]:
        a, b, c, d = [f"{x},{y}" for x, y in item["cubic"]]
        f = item["ends"][0][0]
        lines.append(f'<path data-track="{scene["hair"]["fragments"][f]["track"]}" d="M{a} C{b} {c} {d}"/>')
    return "\n".join(lines + ["</g></svg>"])


def save_result(path, rgb, scene, arrays):
    path.mkdir(parents=True, exist_ok=True)
    baseline, material, parts, uncertain, *views = arrays
    for name, pixels in (("原始基线.png", baseline), ("可见材质.png", material),
                         ("部位归属.png", parts), ("待核对.png", np.uint8(uncertain)*255)):
        Image.fromarray(pixels).save(path / name)
    for name, view in zip(("相对深度.png","镜像校验深度.png"), views):
        Image.fromarray(np.rint(view*65535).astype(np.uint16)).save(path/name)
    Image.fromarray(overlay(rgb, scene, material)).save(path / "识别叠图.jpg", quality=92)
    (path / "发丝路径.svg").write_text(hair_svg(scene), encoding="utf-8")
    (path / "scene.json").write_text(json.dumps(scene, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="从单张原画推断可见材质、骨架、局部遮挡与发丝连续关系")
    parser.add_argument("image", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--general", action="store_true", help="关闭动漫头像模型")
    parser.add_argument("--hair-mode", choices=PAIRING_MODES, default=PAIRING_MODES[0])
    args = parser.parse_args()
    original = load_rgb(args.image)
    analysis, arrays = analyze(original, Models(portrait=not args.general,depth=True),args.hair_mode)
    save_result(args.output, original, analysis, arrays)
    print(args.output.resolve())

