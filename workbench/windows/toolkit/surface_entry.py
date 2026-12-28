"""原生 SVG 表面动画入口。编译器由随包 svg-live2d 技能提供。"""
import argparse
import json
import math
from pathlib import Path
import shutil
from xml.etree import ElementTree as ET

import app
from surface_playback import review


def options(args):
    cli = argparse.ArgumentParser(prog="surfaces", description="制作横向表面形变与局部换序，检查原位和循环。")
    sub = cli.add_subparsers(dest="action", required=True)
    for action, note in (("demo", "生成松风铃、校样和 MP4"), ("animate", "绑定表面并生成校样"),
                         ("check", "对照原画和动画 SVG")):
        p = sub.add_parser(action, help=note, description=note)
        if action != "demo":
            p.add_argument("source", type=Path, help="原始 SVG")
            p.add_argument("--video", action="store_true", help="逐帧检查并导出无声 loop.mp4")
        if action == "animate":
            p.add_argument("structure", type=Path, help="含原稿摘要和绑定参数的 JSON")
        if action == "check":
            p.add_argument("animation", type=Path, help="动画 SVG")
            p.add_argument("--seconds", type=float, help="检查的循环时长。缺省读取单一 dur 秒数")
        p.add_argument("--out", required=True, type=Path, help="全新输出目录")
        p.add_argument("--size", type=int, nargs=2, metavar=("W", "H"), help="复查尺寸，缺省按原稿 viewBox")
        p.add_argument("--fps", type=int, default=24, help="视频帧率，默认 24")
    return cli.parse_args(args)


def svg_info(path):
    try:
        root = ET.parse(path).getroot()
    except ET.ParseError as exc:
        raise ValueError(f"{path.name} 不是有效 SVG，{exc}") from exc
    if root.tag != "{http://www.w3.org/2000/svg}svg":
        raise ValueError(f"{path.name} 需要带命名空间的独立 SVG")
    return root


def duration(root):
    values = {n.get("dur") for n in root.iter() if n.get("dur")}
    if len(values) == 1:
        value = values.pop()
        for unit, factor in (("ms", .001), ("s", 1)):
            if value.endswith(unit):
                try:
                    return float(value[:-len(unit)]) * factor
                except ValueError:
                    break
    raise ValueError("无法读取单一动画周期。请用 --seconds 指定要检查的循环秒数。")


def main(args):
    opt = options(args)
    demo = Path(__file__).with_name("surface-demo")
    if opt.action == "demo":
        opt.source, opt.structure, opt.video = demo/"source.svg", demo/"structure.json", True
    source = svg_info(opt.source)
    size = opt.size
    if not size:
        view = [float(n) for n in source.get("viewBox", "").replace(",", " ").split()]
        if len(view) != 4 or not all(map(math.isfinite, view)):
            raise ValueError("缺少有效 viewBox，请用 --size 宽 高指定复查尺寸")
        size = [math.ceil(v) for v in view[2:]]
    if opt.action == "check":
        animation = svg_info(opt.animation)
        seconds = opt.seconds if opt.seconds is not None else duration(animation)
    else:
        config = json.loads(opt.structure.read_text(encoding="utf-8-sig"))
        seconds = config["loop_seconds"]
    if not math.isfinite(seconds) or seconds <= 0 or min(*size, opt.fps) <= 0:
        raise ValueError("宽高、循环秒数和帧率都应为正数")
    if opt.video and round(seconds * opt.fps) < 1:
        raise ValueError("不足一帧，请提高视频帧率")
    out = opt.out.resolve()
    try:
        out.mkdir(parents=True)
    except FileExistsError as exc:
        raise ValueError(f"不会覆盖已有位置，请换一个新目录。{out}") from exc
    if opt.action == "demo":
        opt.source = Path(shutil.copyfile(opt.source, out/"source.svg"))
        opt.structure = Path(shutil.copyfile(opt.structure, out/"structure.json"))
    env = app.environment()
    if opt.action != "check":
        opt.animation = out/"animated.svg"
        compiler = app.SKILL / "scripts/surface_motion.py"
        app.run(env["PYTHON"], "-B", "-X", "utf8", compiler, opt.source, opt.structure, opt.animation)
    report = review(opt.source, opt.animation, out, size, seconds, opt.fps if opt.video else None, env)
    result = {key: report[key] for key in ("ok", "period_s", "sample_count", "frame_count", "rest_max_rgba",
                                            "loop_max_rgba", "peak_changed_pixels")}
    print(json.dumps({**result, "out": str(opt.out)}, ensure_ascii=False))
    if not report["ok"]:
        raise ValueError("。".join(report["errors"]) + "。请看 check.json 和 compare.png。")
