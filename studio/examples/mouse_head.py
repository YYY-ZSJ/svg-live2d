"""Build the rig from the existing approved mouse-ear drawing. Coordinates here are authoring data."""
import argparse
import json
import re
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from import_svg import import_project


def nodes(tree):
    yield tree
    for child in tree[2:]:
        if isinstance(child, list):
            yield from nodes(child)


def paths(tree):
    return [n for n in tree[2:] if isinstance(n, list) and n[0] == "path"]


def make(source):
    m = import_project(source)
    if m["source"]["sha256"] != "ac857d39dc68c495ced8f6337c2e41739d7f91397b7e7b6caed23050ed3a47ed":
        raise ValueError("此绑定配置对应鼠耳少女动画工程母版；其他 SVG 请使用通用导入")
    book = {n[1].get("id"): n for n in nodes(m["source"]["svg"])}
    m.update(title="鼠耳少女", view=[34, 45, 712, 640])
    rig = m["rig"]
    rig["parameters"] = {name: {"min": low, "max": high, "unit": unit, "label": label}
                         for name, low, high, unit, label in [
                             ("yaw", -16, 16, "°", "左右转头"), ("pitch", -10, 10, "°", "抬头低头"),
                             ("roll", -5, 5, "°", "头部侧倾"), ("blink", 0, 1, "", "闭眼")]}
    m["pose"] = dict.fromkeys(rig["parameters"], 0)
    groups = ["hair_back", "mouse_ear_l", "mouse_ear_r", "face", "hair_sides", "hair_front", "mouth", "eyes"]
    rig["bone"] = {"id": "head", "parent": None, "pivot": [350, 549], "members": groups, "roll": "roll"}
    rig["projection"] = {"origin": [350, 406], "yaw": "yaw", "pitch": "pitch", "focal": 1120,
                         "space": "svg-rest-user", "positiveZ": "toward-viewer", "positivePitch": "up"}
    # A tangent plane keeps outline, gradient, stroke, uses and original clipping in one mapping.
    surfaces = [("face", "face", [343, 406], 25, [.15, -.03]),
                ("leftEar", "mouse_ear_l", [292, 224], -23, [.27, .05]),
                ("rightEar", "mouse_ear_r", [552, 275], -34, [-.34, -.08]),
                ("rearHair", "hair_back", [365, 302], -15, [.035, 0]),
                ("sideHair", "hair_sides", [391, 337], 25, [.11, -.02]),
                ("fringe", "hair_front", [373, 295], 43, [.13, -.05]),
                ("lips", "mouth", [299, 509], 46, [.25, -.15])]
    for name, target, center, z, slope in surfaces:
        rig["surfaces"].append(dict(id=name, targets=[target], center=center, depth=z, slope=slope))
    nose = [p[1]["id"] for p in paths(book["face"])[8:11]]
    rig["surfaces"].append(dict(id="nose", targets=nose, parent="face", center=[286, 465], depth=68, slope=[.3, -.09]))
    eye_specs = [
        ("eyeL", [267, 419], 34, [.48, -.04], [235, 333, 65, 127],
         [[239,414],[246,413],[250,400],[256,393.5],[261.5,392],[269,395],[276,400],[282,408],[287,417]],
         [[246,413,425.5],[261.5,392,418],[287,417,431]]),
        ("eyeR", [385, 444], 44, [-.38, -.08], [342, 350, 91, 137],
         [[348,425],[355,422.7],[365,419.5],[376,418.1],[386,418.7],[396,421.1],[405,425.8],[413,433],[418,443],[422,451],[427,454.2]],
         [[355,422.7,449.4],[376,418.1,442.8],[422,451,459.5]])]
    rig["drawIslands"] = [{"parent":"eyes","surfaces":["eyeL","eyeR"],
                           "evidence":"两个眼区在本例动作范围内分离，各自按原路径次序整体合成遮挡"}]
    for side, (name, center, z, slope, box, lid, keys) in enumerate(eye_specs):
        def in_eye(node):
            first_x = float(re.search(r"[-+]?(?:\d*\.\d+|\d+)", node[1]["d"])[0])
            return (first_x >= 316) == bool(side)
        members = {kind: [p[1]["id"] for p in paths(book[group]) if in_eye(p)]
                   for kind, group in [("white","eye_whites"), ("iris","irises_pupils"),
                                       ("light","eye_highlights"), ("upper","upper_lashes"),
                                       ("lower","lower_lashes"), ("brow","eyebrows")]}
        rig["surfaces"].append(dict(id=name, targets=sum(members.values(), []), center=center, depth=z, slope=slope))
        rig["eyes"].append(dict(surface=name, parameter="blink", members=members, aperture=members["white"][0],
                                restUpper=lid, closedAnchors=keys))
        rig["occlusion"].append(dict(subject="eyes", regionSurface=name, region=box, foreground="hair_front",
                                     foregroundSurface="fringe", driver="yaw", direction=1 if side==0 else -1,
                                     start=0, full=12, evidence="人工指定远侧眼区，运行时使用原刘海 alpha"))
    for name in ["hair_back", "hair_sides", "hair_front"]:
        for n in nodes(book[name]):
            a = n[1]
            if "data-spine" in a:
                spine = [[float(c) for c in p.split(",")] for p in a["data-spine"].split()]
                rig["strands"].append(dict(target=a["id"], owner=name, root=spine[0], tip=spine[-1],
                                           yawGain=.20 if name=="hair_front" else .34, pitchGain=.07))
    m["animation"] = {"duration": 5, "tracks": {
        "yaw": [[0,0],[1.2,16],[2.45,0],[3.55,-16],[5,0]],
        "pitch": [[0,0],[1.2,10],[2.6,-4],[3.55,-10],[5,0]],
        "roll": [[0,0],[1.2,-2.5],[2.6,1],[3.55,2.8],[5,0]],
        "blink": [[0,0],[.82,0],[1.01,1],[1.09,1],[1.29,0],[3.19,0],[3.40,1],[3.46,1],[3.70,0],[5,0]]}}
    ear = paths(book["mouse_ear_l"])[1][1]["id"]
    m["inspection"] = {"selected": ear, "point": 4, "label": "画面左耳 · 内耳色块",
                       "checks": {"outline":"face", "nose":"nose", "orbit":"eyeL", "hair":"hair_front_B1"}}
    m["provenance"].update(art="原项目既有人工分层矢量母版，输入图形及原始中线保留",
                           specified="作者配置头部归属、局部代理、活动范围、眼睑关键形状及远侧遮挡范围",
                           derived="分配匿名对象 ID，从原眼白采样开口，从原发束中线取附着端和方向，按参数求值",
                           unresolved="单视图深度为创作假设；真实隐藏形状、自动分层、远侧五官重建未经验证")
    return m


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.write_text(json.dumps(make(args.source), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
