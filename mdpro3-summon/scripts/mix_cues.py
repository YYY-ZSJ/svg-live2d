"""按原版 Timeline 的触发时间，把音效合成一条 48 kHz 立体声 WAV。"""

import argparse
import subprocess
from collections import defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory

from lookup import add_library, rows

RATE = 48000


def select_track(query, library):
    tracks = defaultdict(lambda: defaultdict(list))
    for cue in rows("cues", library):
        if query.casefold() in cue["timeline"].casefold():
            tracks[cue["timeline"]][cue["bundle"]].append(cue)
    if len(tracks) != 1:
        choices = "\n".join(sorted(tracks)[:12])
        raise ValueError(f"找到 {len(tracks)} 条时间线，请指定唯一的容器路径。\n{choices}")
    timeline, copies = next(iter(tracks.items()))
    # 共享包可能重复持有同一资源。选择一个副本，保留该副本内的全部原始触发。
    cues = next(iter(copies.values()))
    return timeline, [c for c in cues if not c["muted"]]


def mix(query, duration, out, library):
    timeline, cues = select_track(query, library)
    sounds = {s["label"].upper(): library / s["path"] for s in rows("sounds", library)}
    inputs = []
    filters = []
    for cue in cues:
        if cue["time_s"] >= duration:
            continue
        i = len(filters)
        label = cue["label"].upper()
        clip = sounds.get(label)
        if not clip or not clip.is_file():
            raise ValueError(f"缺少 {label} 的声音文件，请用 --library 指定含音频的本地库。")
        if out.resolve() == clip.resolve():
            raise ValueError("输出与声音源文件重名。")
        inputs.extend(["-i", str(clip)])
        delay = round(cue["time_s"] * RATE)
        filters.append(f"[{i}:a]aresample={RATE},aformat=channel_layouts=stereo,adelay={delay}S:all=1[a{i}]")
    count = len(filters)
    if not count:
        raise ValueError("给定时长内没有启用的声音触发。")
    signals = "".join(f"[a{i}]" for i in range(count))
    filters.append(
        f"{signals}amix=inputs={count}:normalize=0,alimiter=limit=0.97:level=0:latency=1,"
        f"apad,atrim=duration={duration}[out]"
    )
    out.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=out.parent) as temp:
        target = Path(temp) / "mix.wav"
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-nostdin",
                "-y",
                *inputs,
                "-filter_complex",
                ";".join(filters),
                "-map",
                "[out]",
                "-c:a",
                "pcm_s16le",
                str(target),
            ],
            check=True,
        )
        target.replace(out)
    print(f"{timeline} · {count} 次声音触发 → {out}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--timeline", required=True)
    parser.add_argument("--seconds", type=float, required=True)
    parser.add_argument("--out", type=Path, required=True)
    add_library(parser)
    args = parser.parse_args()
    if args.seconds <= 0 or args.out.suffix.lower() != ".wav":
        parser.error("请填写正数秒长和 .wav 输出路径。")
    try:
        mix(args.timeline, args.seconds, args.out, args.library)
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        parser.error(str(exc))
