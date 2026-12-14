"""复用本地 Studio 导入、打包和导出单个作品。"""
import json
import math
import sys
import subprocess
from pathlib import Path
from runpy import run_path
from tempfile import TemporaryDirectory

STUDIO = Path(__file__).resolve().parents[1] / "studio"
PAGES = {"Studio.html": "editor", "播放.html": "player"}
FPS = 60  # 工作区的成片交付帧率


def _project(source: Path):
    if source.suffix.lower() == ".svg":
        return run_path(str(STUDIO / "import_svg.py"))["import_project"](source)
    if source.name.lower().endswith(".svgrig.json"):
        return json.loads(source.read_text(encoding="utf-8-sig"))
    raise ValueError("需要 .svgrig.json 或纯矢量 .svg")


def _pack(source: Path, stage: Path):
    model = _project(source)
    project = stage / "input.json"
    project.write_text(json.dumps(model, ensure_ascii=False), encoding="utf-8")
    cli = ["node", STUDIO / "cli.mjs"]
    result = subprocess.run([*cli, "diagnostics", project, "--pure-vector"],
                            encoding="utf-8", capture_output=True)
    if result.returncode:
        raise ValueError("纯矢量诊断失败 " + (result.stderr or result.stdout)[:600])
    resources = run_path(str(STUDIO / "release_assets.py"))["collect"](model, source, [])
    if resources:
        project.write_text(json.dumps(model, ensure_ascii=False), encoding="utf-8")
    for name, mode in PAGES.items():
        subprocess.run([*cli, "pack", project, stage / name, mode],
                       check=True, stdout=subprocess.DEVNULL)
    return PAGES


def _video(player: Path, stage: Path):
    observe = run_path(str(STUDIO / "observe.py"))
    movie = run_path(str(STUDIO / "export_movie.py"))["movie"]
    with observe["sync_playwright"]() as api, observe["browser_for"](api) as browser:
        page = observe["open_page"](browser, player, (600, 600), capture=False)
        loop = page.evaluate("studio.snapshot().animation.loop ?? true")

        def download(target, options):
            url = page.evaluate("async opts => URL.createObjectURL(await studio.exportMedia(opts))", options)
            observe["download_blob_url"](page, target, url)

        movie(stage, download, {"fps": FPS}).replace(stage / "作品.mp4")

    # 直接复用 Studio 为 MP4 解包的无损帧，分两遍处理以免缓存整段动画。
    frames = ["ffmpeg", "-nostdin", "-v", "error", "-framerate", str(FPS),
              "-i", stage / "frame-%06d.png"]
    palette = stage / "palette.png"
    subprocess.run([*frames, "-vf", "palettegen", "-frames:v", "1", palette], check=True)
    subprocess.run([*frames, "-i", palette, "-lavfi", "paletteuse", "-fps_mode", "passthrough",
                    "-loop", "0" if loop else "-1", stage / "作品.gif"], check=True)
    return "作品.mp4", "作品.gif"


def _frames(media: Path):
    cmd = ["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_frames",
           "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", media]
    return int(subprocess.check_output(cmd))


def _verify(source: Path, output: Path, stage: Path):
    model = _project(source)
    duration = model["animation"]["duration"]
    embedded = None
    for name, mode in PAGES.items():
        html = (output / name).read_text(encoding="utf-8")
        data = html.partition('<script type="application/json" id="project">')[2].partition("</script>")[0]
        if not data or f'data-mode="{mode}"' not in html or embedded and embedded != data:
            raise ValueError(f"{name} 缺少有效工程或两个页面内容不一致")
        embedded = data
    saved = json.loads(embedded)
    if saved["source"]["svg"] != model["source"]["svg"] or saved["animation"]["duration"] != duration:
        raise ValueError("打包的画稿或时长与输入不一致")
    raw = duration * FPS
    expected = math.ceil(raw - 8 * math.ulp(1.0) * max(1, raw))  # 对齐 Studio exportSamples
    counts = {name: _frames(output / name) for name in ("作品.mp4", "作品.gif")}
    if expected < 1 or any(count != expected for count in counts.values()):
        raise ValueError(f"时间轴应有 {expected} 帧，实际 {counts}")
    report = {"bones": len(saved["rig"].get("bones", [])), "tracks": len(saved["animation"]["tracks"]),
              "layers": sum(isinstance(n,list) and n[0]=="g" for n in saved["source"]["svg"][2:]),
              "passed": True, "duration": duration, "fps": FPS, "expected": expected, "frames": counts}
    (stage / "核验.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return ("核验.json",)


def preview(player, stage, crop):
    from io import BytesIO
    from PIL import Image
    observe = run_path(str(STUDIO / "observe.py"))
    with observe["sync_playwright"]() as api, observe["browser_for"](api) as browser:
        page = observe["open_page"](browser, player, (720,720))
        view, duration = page.evaluate("() => {const s=studio.snapshot();return [s.view,s.animation.duration]}")
        width, height = view[2:]
        scale = 960/max(width, height)
        size = (max(1, round(width*scale)), max(1, round(height*scale)))
        page.set_viewport_size(dict(zip(("width","height"),size)))
        x,y,w,h = map(float,crop)
        box = tuple(round(v*dim/100) for v,dim in zip((x,y,x+w,y+h),size*2))
        if box[2]<=box[0] or box[3]<=box[1]:
            raise ValueError("裁剪范围过小")
        sheet = Image.new("RGB", (720, min(720, max(1, round(240*(box[3]-box[1])/(box[2]-box[0]))))))
        for i, fraction in enumerate((0.1, 0.5, 0.9)):
            page.evaluate("t=>studio.seek(t)", duration*fraction)
            with Image.open(BytesIO(observe["screenshot"](page))) as frame:
                tile = frame.crop(box)
                tile.thumbnail((240,sheet.height))
                sheet.paste(tile, (i*240+(240-tile.width)//2, (sheet.height-tile.height)//2))
        sheet.save(stage/'关键帧.png')
    return ('关键帧.png',)


def run(action, source, output, *crop):
    output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output) as tmp:
        stage = Path(tmp)
        if action == "pack":
            files = _pack(source.resolve(), stage)
        elif action == "preview":
            files = preview(Path(crop[0]), stage, crop[1:])
        elif action == "video":
            files = _video(output / "播放.html", stage)
        elif action == "verify":
            files = _verify(source, output, stage)
        else:
            raise ValueError(f"未知 Studio 操作 {action}")
        for name in files:
            (stage / name).replace(output / name)

if __name__ == "__main__":
    run(sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3]), *sys.argv[4:])
