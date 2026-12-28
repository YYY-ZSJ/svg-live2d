"""Bind complete SVG surfaces to a bounded horizontal displacement field; keep authored geometry intact."""
import argparse
import base64
import hashlib
import io
import json
import math
from pathlib import Path
from xml.dom import Node, minidom

import numpy as np
from PIL import Image

from fragment_order import compile_orders

NS = "http://www.w3.org/2000/svg"
SAMPLES_PER_CYCLE = 96


def element(doc, tag, **attributes):
    node = doc.createElementNS(NS, tag)
    for name, value in attributes.items():
        node.setAttribute(name.replace("_", "-"), str(value))
    return node


def animate(doc, node, attribute, values, seconds, **options):
    node.appendChild(element(doc, "animate", attributeName=attribute, values=";".join(values),
                             dur=f"{seconds}s", repeatCount="indefinite", **options))


def field_image(height, y0, profile):
    root, tip = profile["root_y"], profile["tip_y"]
    if root == tip:
        raise ValueError("非线性表面的根、梢坐标必须不同")
    t = np.clip((y0 + np.arange(height) + .5 - root) / (tip - root), 0, 1)
    gain = profile["root_gain"] + (profile["tip_gain"] - profile["root_gain"]) * t*t*(3-2*t)
    if np.abs(gain).max() > 1 or not np.isfinite(gain).all():
        raise ValueError("位移增益应在 [-1,1] 内")
    pixels = np.full((height, 1, 3), 128, np.uint8)
    pixels[:, 0, 0] = np.rint(127.5*(1-gain)).astype(np.uint8)
    data = io.BytesIO()
    Image.fromarray(pixels).save(data, format="PNG")
    return "data:image/png;base64," + base64.b64encode(data.getvalue()).decode("ascii")


def make_filter(doc, key, profile, motion, view, seconds):
    x, y, w, h = view
    height = math.ceil(h)
    if h != height:
        raise ValueError("此像素采样后端要求 viewBox 高度为整数")
    amplitude = motion["amplitude_px"]
    if not math.isfinite(amplitude) or amplitude < 0 or motion["wave"] not in ("sin", "-sin", "out"):
        raise ValueError("动作范围或波形无效")
    f = element(doc, "filter", id=key, filterUnits="userSpaceOnUse", primitiveUnits="userSpaceOnUse",
                x=x, y=y, width=w, height=h, color_interpolation_filters="sRGB")
    strip = element(doc, "feImage", x=x, y=y, width=w, height=h, preserveAspectRatio="none",
                    href=field_image(height, y, profile), result="gain")
    f.appendChild(strip)
    warp = element(doc, "feDisplacementMap", in2="gain", xChannelSelector="R", yChannelSelector="G", scale=0)
    warp.setAttribute("in", "SourceGraphic")
    f.appendChild(warp)
    offset = element(doc, "feOffset", dy=0)
    f.appendChild(offset)
    scales = []
    for i in range(SAMPLES_PER_CYCLE + 1):
        a = math.tau*i/SAMPLES_PER_CYCLE
        wave = (1-math.cos(a))/2 if motion["wave"] == "out" else math.sin(a)
        scales.append(2 * amplitude * (-wave if motion["wave"] == "-sin" else wave))
    animate(doc, warp, "scale", [f"{s:.8g}" for s in scales], seconds)
    # feDisplacementMap samples the input backwards. Cancel the half-byte green bias.
    animate(doc, offset, "dy", [f"{s/510:.8g}" for s in scales], seconds)
    return f


def validate_targets(root, ids, targets):
    selected = set(targets)
    if len(targets) != len(selected):
        raise ValueError("同一 SVG 对象重复绑定")
    for key in selected:
        if key not in ids:
            raise ValueError(f"缺少 SVG 对象 {key}")
        node = ids[key].parentNode
        while node is not root:
            if node is None or node.nodeType != Node.ELEMENT_NODE or node.localName != "g":
                raise ValueError(f"{key} 必须位于 SVG 的可绘制根坐标系")
            if node.getAttribute("id") in selected:
                raise ValueError(f"{key} 与其父级同时绑定，会重复施加位移")
            if node.hasAttribute("transform") or "transform" in node.getAttribute("style"):
                raise ValueError(f"{key} 的外层有坐标变换。将整个变换组作为绑定对象")
            node = node.parentNode


def set_draw_order(doc, root, order):
    if order is None:
        return
    passive = {"defs","metadata","title","desc","style","script","animate","set","animateTransform"}
    children = [n for n in root.childNodes if n.nodeType == Node.ELEMENT_NODE and n.localName not in passive]
    keys = [n.getAttribute("id") for n in children]
    if keys == order:
        return
    if not all(keys) or set(keys) != set(order) or len(order) != len(keys):
        raise ValueError("编辑全局基准顺序时需要列出全部根级可绘制对象的唯一 ID")
    anchors = [doc.createComment("drawing slot") for n in children]
    by_key = dict(zip(keys, children))
    for anchor, node in zip(anchors, children):
        root.replaceChild(anchor, node)
    for anchor, key in zip(anchors, order):
        root.replaceChild(by_key[key], anchor)


def compile_surface(source, structure, output):
    source = Path(source)
    if Path(output).resolve() == source.resolve():
        raise ValueError("请给动画 SVG 使用独立输出路径")
    raw = source.read_bytes()
    if hashlib.sha256(raw).hexdigest() != structure["asset_sha256"]:
        raise ValueError("结构与 SVG 版本不匹配")
    doc = minidom.parseString(raw)
    root = doc.documentElement
    view = list(map(float, root.getAttribute("viewBox").replace(",", " ").split()))
    if len(view) != 4 or not all(map(math.isfinite, view)) or min(view[2:]) <= 0:
        raise ValueError("需要有效的 SVG viewBox")
    ids = {}
    for item in doc.getElementsByTagName("*"):
        key = item.getAttribute("id")
        if key in ids:
            raise ValueError(f"重复 SVG ID {key}")
        if key:
            ids[key] = item
    surfaces = structure["surfaces"]
    if any(s.get("motion_parent") is not None for s in surfaces) or any(
            c.get("motion_parent") is not None for c in structure["controls"].values()):
        raise ValueError("横向表面后端仅执行已映射到根坐标的控制，父子链请使用中线绑定后端")
    set_draw_order(doc, root, structure.get("draw_order"))
    targets = [key for surface in surfaces for key in surface["svg_ids"]]
    validate_targets(root, ids, targets)
    seconds = structure["loop_seconds"]
    if not math.isfinite(seconds) or seconds <= 0:
        raise ValueError("周期须为正的有限值")
    defs = element(doc, "defs")
    root.appendChild(defs)
    filters = {}
    slots = {key: ids[key] for key in targets}
    for surface in surfaces:
        control = surface["binding"]
        if control is None:
            continue
        profile = structure["controls"][control]
        motion = structure["parameters"][profile["driver"]]
        if motion["amplitude_px"] == 0:
            continue
        if control not in filters:
            key = f"svg-live2d-field-{len(filters)}"
            while key in ids:
                key += "-x"
            ids[key] = defs
            defs.appendChild(make_filter(doc, key, profile, motion, view, seconds))
            filters[control] = key
        for key in surface["svg_ids"]:
            obj = ids[key]
            g = element(doc, "g", data_surface=surface["id"])
            obj.parentNode.replaceChild(g, obj)
            g.appendChild(obj)
            slots[key] = g
            # At neutral poses use the original SVG paint stack without a filter surface.
            url = f"url(#{filters[control]})"
            if motion["wave"] == "out":
                times, values = "0;.000001;1", ["none", url, "none"]
            else:
                times, values = "0;.000001;.5;.500001;1", ["none", url, "none", url, "none"]
            animate(doc, g, "filter", values, seconds, keyTimes=times, calcMode="discrete")
    occlusion = structure.get("local_occlusion", {})
    if occlusion.get("overrides"):
        raise ValueError("像素区域换序请先拆成可绘制 SVG 片段")
    compile_orders(doc, occlusion.get("fragment_order", []), slots, ids, structure["parameters"], seconds, element, animate)
    Path(output).write_bytes(doc.toxml(encoding="utf-8"))
    return len(filters)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description="按可编辑表面结构绑定原生 SVG 或带纹理 SVG")
    cli.add_argument("source", type=Path)
    cli.add_argument("structure", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    compile_surface(args.source, json.loads(args.structure.read_text(encoding="utf-8-sig")), args.output)
