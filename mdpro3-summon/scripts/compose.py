"""把透明角色、属性底效、名条和声音合成为独立 MP4。"""

import argparse
import json
import re
import shutil
import subprocess
from math import isfinite
from pathlib import Path
from tempfile import TemporaryDirectory

from lookup import ALIASES, ROOT, add_library, index, rows

try:
    from title import FPS, draw_title
except ModuleNotFoundError as exc:
    if exc.name != "PIL":
        raise
    raise SystemExit("缺少 Pillow，请在技能目录运行 python -m pip install -r requirements.txt。")


ASSETS = ROOT / "assets"
WIDTH, HEIGHT = 1600, 900
STILLS = {".png", ".webp", ".tiff", ".tif"}
SEQUENCE = re.compile(r"%0?\d*d")
# 原创底片以蓝色为基准，各属性复用同一段运动与光照。
PALETTES = {
    "earth": "h=174",
    "water": "h=-22",
    "fire": "h=155:s=1.2",
    "wind": "h=-79",
    "light": "h=-170:s=0.42:b=0.9",
    "dark": "h=49",
    "divine": "h=179+20*sin(2*PI*t*0.6):s=1.15:b=0.4",
}


def video_input(path, rate=FPS):
    if SEQUENCE.search(path.name):
        return ["-framerate", str(rate), "-i", str(path)]
    suffix = path.suffix.lower()
    if suffix in STILLS:
        return ["-loop", "1", "-framerate", str(FPS), "-i", str(path)]
    if suffix == ".svg":
        raise ValueError("请先把动画 SVG 渲染成透明帧，再传入 f_%04d.png。")
    if suffix == ".webm":
        info = subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=codec_name:stream_tags=alpha_mode",
                "-of",
                "json",
                str(path),
            ]
        )
        streams = json.loads(info).get("streams", [])
        if not streams:
            raise ValueError(f"没有视频流 {path}")
        stream = streams[0]
        if stream.get("tags", {}).get("alpha_mode") == "1" and stream["codec_name"] in ("vp8", "vp9"):
            decoder = "libvpx-vp9" if stream["codec_name"] == "vp9" else "libvpx"
            return ["-c:v", decoder, "-i", str(path)]
    return ["-i", str(path)]


def select_media(args, spec):
    library = args.library
    value = spec["attribute"]
    key = ALIASES.get(value, value)
    attributes = index(library)["attributes"]
    for code, attr in attributes.items():
        if key in (code, attr["name"], attr["bit"], str(attr["bit"])):
            break
    else:
        raise ValueError("attribute 请填写七种属性名、英文代码或对应的整数位值。")
    stage = args.background or library / attr["background"]
    sound = args.sound
    if not sound:
        local = next(
            (library / s["path"] for s in rows("sounds", library) if s["label"].upper() == attr["sound"]), None
        )
        sound = local if local and local.is_file() else ASSETS / "arrival.wav"
    hue = None
    if not args.background and not stage.is_file():
        stage, hue = ASSETS / "stage.mp4", PALETTES[code]
    print(f"属性 {code}  底片 {stage}  声音 {sound}", flush=True)
    return stage, hue, sound


def video_filters(args, frames, hue):
    clock = f"fps={FPS},settb=1/{FPS},setpts=N"
    pad = f"tpad=stop_mode=clone:stop={frames}"
    color = f"hue={hue}," if hue is not None else ""
    size = f"{WIDTH}:{HEIGHT}"
    actor = f"[1:v]{clock},format=rgba,scale={size}:force_original_aspect_ratio=decrease,setsar=1,{pad}"
    y = "(H-h)/2"
    if args.actor.suffix.lower() in STILLS and not SEQUENCE.search(args.actor.name):
        ease = "pow(max(0,1-t/0.62),3)"
        actor += f",scale=w='2*round(iw*(1-0.14*{ease})/2)':h=-2:eval=frame"
        y += f"+66*{ease}"
    filters = [
        f"[0:v]{clock},scale={size},setsar=1,{color}{pad}[bg]",
        actor + "[actor]",
        f"[2:v]{clock},{pad}[title]",
        f"[bg][actor]overlay=x=(W-w)/2:y='{y}':shortest=1:format=rgb[body]",
    ]
    body = "body"
    if args.foreground:
        filters += [
            f"[4:v]{clock},format=rgba,scale={size},{pad}[fx]",
            "[body][fx]overlay=shortest=1:format=rgb[lit]",
        ]
        body = "lit"
    finish = f"trim=end_frame={args.hold_frame + 1},{pad}," if args.hold_frame is not None else ""
    filters.append(
        f"[{body}][title]overlay=x=(W-w)/2:y=H-h:shortest=1:format=rgb,{finish}"
        f"trim=end_frame={frames},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]"
    )
    return filters


def compose(args, spec, frames, work):
    stage, hue, sound = select_media(args, spec)
    if args.out.resolve() in (stage.resolve(), sound.resolve()):
        raise ValueError("输出不能覆盖底片或声音。")
    title = args.nameplate
    if not title:
        title = work / "title.mkv"
        draw_title(spec, title, frames, args.library / "assets/title")
    inputs = ["-stream_loop", "-1"] if hue is not None else []
    inputs += [
        *video_input(stage),
        *video_input(args.actor, args.actor_fps),
        *video_input(title),
        "-i",
        str(sound),
    ]
    if args.foreground:
        inputs += video_input(args.foreground)
    duration = frames / FPS
    filters = video_filters(args, frames, hue)
    filters.append(
        f"[3:a]volume={args.gain},adelay={args.delay_ms}:all=1,apad,atrim=duration={duration:.6f},"
        f"afade=t=out:st={max(0, duration - 0.08):.6f}:d=0.08[a]"
    )
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-xerror",
        "-nostdin",
        "-y",
        *inputs,
        "-filter_complex",
        ";".join(filters),
        "-map",
        "[v]",
        "-map",
        "[a]",
        "-t",
        str(duration),
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-ar",
        "48000",
        "-movflags",
        "+faststart",
    ]
    if args.hold_frame is None:
        cmd += ["-crf", "15"]
    else:
        cmd += ["-qp", "15", "-forced-idr", "1", "-force_key_frames", f"expr:gte(n,{args.hold_frame})"]
    output = work / "render.mp4"
    subprocess.run([*cmd, str(output)], check=True)
    output.replace(args.out)
    print(f"{args.out}  {WIDTH}×{HEIGHT}  {FPS} fps  {frames} 帧")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--demo", action="store_true", help="使用原创星枭示例，允许单独替换卡片或角色")
    p.add_argument("--card", type=Path)
    p.add_argument("--actor", type=Path)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--nameplate", type=Path)
    p.add_argument("--background", type=Path)
    p.add_argument("--foreground", type=Path, help="带透明通道的前景视频")
    p.add_argument("--sound", type=Path, help="自定义声音或按时间线混好的 WAV")
    p.add_argument("--seconds", type=float, default=1.66)
    p.add_argument("--actor-fps", type=float, default=FPS)
    p.add_argument("--hold-frame", type=int)
    p.add_argument("--delay-ms", type=int, default=0)
    p.add_argument("--gain", type=float, default=0.7)
    add_library(p)
    args = p.parse_args()
    if args.demo:
        args.card = args.card or ASSETS / "examples/astral-owl.json"
        args.actor = args.actor or ASSETS / "examples/astral-owl.webm"
    if not args.actor or not args.card:
        p.error("请指定 --actor 和 --card，或用 --demo 试跑。")
    if not all(map(isfinite, (args.seconds, args.actor_fps, args.gain))):
        p.error("请使用有限的数值。")
    frames = round(args.seconds * FPS)
    if frames < 1 or args.actor_fps <= 0 or args.gain < 0 or args.delay_ms < 0:
        p.error("至少输出一帧，帧率须为正，音量和延迟须大于或等于零。")
    if args.hold_frame is not None and not 0 <= args.hold_frame < frames:
        p.error("定格帧超出范围，帧号从 0 开始。")
    if args.out.suffix.lower() != ".mp4":
        p.error("输出请使用 .mp4 扩展名。")
    for path in (args.actor, args.card, args.nameplate, args.background, args.foreground, args.sound):
        if path and path.resolve() == args.out.resolve():
            p.error("输出文件与输入重名。")
        if path and not path.is_file() and not SEQUENCE.search(path.name):
            p.error(f"找不到输入文件 {path}")
    for command in ("ffmpeg", "ffprobe"):
        if not shutil.which(command):
            p.error(f"找不到 {command}，请安装 FFmpeg 并加入 PATH。")
    try:
        spec = json.loads(args.card.read_text(encoding="utf-8-sig"))
        if not isinstance(spec, dict):
            p.error("卡片 JSON 须为对象。")
        if spec.get("font"):
            spec["font"] = str((args.card.parent / spec["font"]).resolve())
        args.out.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=args.out.parent, prefix="summon-") as work:
            compose(args, spec, frames, Path(work))
    except (OSError, ValueError, RuntimeError, KeyError, TypeError) as exc:
        p.error(f"请检查卡片字段、索引和输入文件。{exc}")
    except subprocess.CalledProcessError as exc:
        p.error(f"{exc.cmd[0]} 执行失败，请查看上方音视频错误。")


if __name__ == "__main__":
    main()
