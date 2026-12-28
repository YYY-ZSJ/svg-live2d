"""Import passive SVG as an editable XML tree with stable object IDs (stdlib only)."""
import argparse
import hashlib
import json
import math
import re
from pathlib import Path
from xml.dom import Node, minidom

EDITABLE = {"svg", "g", "path", "polygon", "polyline", "rect", "circle", "ellipse",
            "line", "use", "text", "tspan", "image", "clipPath", "mask", "linearGradient",
            "radialGradient", "pattern", "stop"}


def canvas_view(attrs):
    if "viewBox" in attrs:
        view = [float(v) for v in attrs["viewBox"].replace(",", " ").split()]
    else:
        units = {"":1, "px":1, "in":96, "mm":96/25.4, "cm":96/2.54, "pt":96/72, "pc":16}
        view = [0, 0]
        for dimension, fallback in [("width", "300"), ("height", "150")]:
            found = re.fullmatch(r"([\d.]+)(px|in|mm|cm|pt|pc)?", attrs.get(dimension, fallback).strip())
            if not found:
                raise ValueError("百分比或相对画幅需要提供 SVG viewBox")
            view.append(float(found[1])*units[found[2] or ""])
    if len(view)!=4 or not all(map(math.isfinite,view)) or min(view[2:])<=0:
        raise ValueError("SVG 画幅无效")
    return view


def svg_tree(xml, generated_ids=None):
    root = (xml if isinstance(xml, minidom.Document) else minidom.parseString(xml)).documentElement
    if root.localName != "svg":
        raise ValueError("输入根节点必须为 SVG")
    ids = [n.getAttribute("id") for n in [root, *root.getElementsByTagName("*")] if n.getAttribute("id")]
    if len(ids) != len(set(ids)):
        raise ValueError("原 SVG 中存在重复 ID")
    used, counters = set(ids), {}

    def visit(node,path):
        tag = node.localName
        pairs = node.attributes.items()
        # XML parsers expose namespace declarations in different orders. Give new imports the same document identity.
        namespaces = sorted((k for k,v in pairs if k == "xmlns" or k.startswith("xmlns:")), key=lambda k:k.encode("utf-16-be"))
        attrs = {k:node.getAttribute(k) for k in namespaces}
        attrs.update(pairs)
        reason = ""
        if tag.lower() in {"script", "foreignobject", "iframe"}:
            reason = "含主动或嵌入内容 " + tag
        for k,v in attrs.items():
            if k.lower().startswith("on"):
                reason = "含事件属性 " + k
                break
            if k.split(":")[-1] == "href" and v.lstrip().lower().startswith("javascript:"):
                reason = "含主动链接 " + k
                break
        if reason:
            raise ValueError("仅支持静态 SVG 图形与资源："+attrs.get("id",path)+" · "+reason)
        if tag in EDITABLE and tag != "stop" and not attrs.get("id"):
            idx = counters.get(tag, 0) + 1
            while f"native-{tag}-{idx}" in used:
                idx += 1
            attrs["id"] = f"native-{tag}-{idx}"
            used.add(attrs["id"])
            counters[tag] = idx
            if generated_ids is not None:
                generated_ids.append(attrs["id"])
        children,ordinal = [],0
        for child in node.childNodes:
            if child.nodeType == Node.ELEMENT_NODE:
                ordinal += 1
                children.append(visit(child,f"{path}/{child.tagName}[{ordinal}]"))
            elif child.nodeType in (Node.TEXT_NODE, Node.CDATA_SECTION_NODE):
                if child.data.strip() or tag in {"text", "tspan", "style"} or node.getAttribute("xml:space") == "preserve":
                    children.append(child.data)
        return [node.tagName, attrs, *children]
    return visit(root,"/"+root.tagName)


def import_project(source, generated_ids=None):
    raw = source.read_bytes()
    document = minidom.parseString(raw)
    tree = svg_tree(document, generated_ids)
    instructions = [{"target":n.target,"data":n.data} for n in document.childNodes
                    if n.nodeType==Node.PROCESSING_INSTRUCTION_NODE and n.target=="xml-stylesheet"]
    view = canvas_view(tree[1])
    return {"format": "svg-live2d.studio", "version": 1, "title": source.stem,
            "source": {"name": source.name, "sha256": hashlib.sha256(raw).hexdigest(), "svg": tree,
                       **({"processingInstructions":instructions} if instructions else {})},
            "view": view, "rig": {"bone": None, "surfaces": [], "eyes": [], "strands": [], "occlusion": [],
                                  "physics": [], "parameters": {}},
            "animation": {"duration": 4, "tracks": {}}, "pose": {}, "revision": 0,
            "history": {"cursor": 0, "entries": []}, "provenance": {"source": "imported-svg"}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--for-reimport", action="store_true", help="只取来源与需要复核的自动编号")
    args = parser.parse_args()
    generated = [] if args.for_reimport else None
    result = import_project(args.source, generated)
    if args.for_reimport:
        result = {"source": result["source"], "generatedIds": generated}
    args.output.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
