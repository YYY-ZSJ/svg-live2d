"""复用本地 Studio 导入、打包和导出单个作品。"""
import json
import math
import sys
import subprocess
from pathlib import Path
from runpy import run_path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

STUDIO = Path(__file__).resolve().parents[1] / "studio"
PAGES = {"Studio.html": "editor", "播放.html": "player"}
FPS = 60  # 工作区的成片交付帧率


def _project(source: Path):
    if source.suffix.lower() == ".svg":
        return run_path(str(STUDIO / "import_svg.py"))["import_project"](source)
    if source.name.lower().endswith(".svgrig.json"):
        return json.loads(source.read_text(encoding="utf-8-sig"))
    raise ValueError("需要 .svgrig.json 或纯矢量 .svg")


def _images(node):
    if isinstance(node,list) and len(node)>=2:
        if node[0].split(":")[-1]=="image":
            yield node[1]
        for child in node[2:]:
            yield from _images(child)


def _check_images(model, result):
    """只接收已由 collect 核对摘要且能完整解码的嵌入图层。其他诊断继续阻止交付。"""
    import re
    from base64 import b64decode
    from io import BytesIO
    from PIL import Image

    issues = json.loads(result.stdout).get("issues", [])
    images = list(_images(model["source"]["svg"]))
    reason = "画稿中含有图片元素，请用可编辑形状重绘此部件"
    if not issues or len(issues)!=len(images) or any(e.get("reason")!=reason for e in issues):
        other=next((issue for issue in issues if issue.get("reason")!=reason),{})
        detail=other.get("reason","请检查层数及图像引用。")
        raise ValueError("含图交付只允许已核对的图片图层。"+str(detail)[:160])
    for attrs in images:
        key = attrs.get("href") or attrs.get("xlink:href")
        resource = model.get("resources",{}).get(key,{})
        if isinstance(key,str) and key.startswith('data:'):
            header,_,data = key.partition(',')
            parsed = re.fullmatch(r'data:(image/(?:png|jpeg|webp));base64',header,re.I)
            key = attrs.get('id','未命名图层')
            if parsed:
                resource = {'mime':parsed[1].lower(),'data':data}
        if resource.get("mime") not in {"image/png","image/jpeg","image/webp"}:
            raise ValueError(f"图片需内嵌为 PNG、JPEG 或 WebP，未识别图层 {attrs.get('id')}")
        try:
            with Image.open(BytesIO(b64decode(resource["data"],validate=True))) as image:
                if Image.MIME.get(image.format)!=resource["mime"] or getattr(image,"n_frames",1)!=1:
                    raise ValueError(f"图片需为格式匹配的单帧图像 {key}")
                image.load()
        except (OSError,ValueError) as exc:
            raise ValueError(f"无法解码图片 {key}") from exc


def _pack(source: Path, stage: Path, art):
    if art not in ("vector","embedded-images"):
        raise ValueError("未知的画稿要求")
    model = _project(source)
    project = stage / "input.json"
    project.write_text(json.dumps(model, ensure_ascii=False), encoding="utf-8")
    cli = ["node", STUDIO / "cli.mjs"]
    result = subprocess.run([*cli, "diagnostics", project, "--pure-vector"],
                            encoding="utf-8", capture_output=True)
    resources = run_path(str(STUDIO / "release_assets.py"))["collect"](model, source, [])
    if result.returncode:
        if art=="embedded-images" and result.stdout.strip().startswith("{"):
            _check_images(model,result)
        else:
            if result.stderr or not result.stdout.strip().startswith("{"):
                raise ValueError("画稿诊断失败 " + (result.stderr or result.stdout)[:185])
            issues = json.loads(result.stdout).get("issues") or [{}]
            first = issues[0]
            message = f"纯矢量诊断失败，共 {len(issues)} 项。{first.get('at','')} {first.get('reason','')}"
            if any("图片元素" in item.get("reason","") for item in issues):
                message += "。含已嵌入位图的工程可用 make --with-images"
            raise ValueError(message)
    for name, mode in PAGES.items():
        # 编辑器保留停帧、选择和历史，播放器从时间轴起点播放。
        data = model if mode == "editor" else {k: v for k, v in model.items() if k != "workspace"}
        if resources or mode == "player":
            project.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        subprocess.run([*cli, "pack", project, stage / name, mode],
                       check=True, stdout=subprocess.DEVNULL)
    return PAGES


def _video(player: Path, stage: Path):
    observe = run_path(str(STUDIO / "observe.py"))
    encoder = run_path(str(STUDIO / "export_movie.py"))
    with observe["sync_playwright"]() as api, observe["browser_for"](api) as browser:
        page = observe["open_page"](browser, player, (600, 600), capture=False)
        loop = page.evaluate("studio.snapshot().animation.loop ?? true")

        def download(target, options):
            url = page.evaluate("async opts => URL.createObjectURL(await studio.exportMedia(opts))", options)
            observe["download_blob_url"](page, target, url)

        encoder["movie"](stage, download, {"fps": FPS}).replace(stage / "作品.mp4")

    _gif(stage, encoder["_encode"], loop)
    return "作品.mp4", "作品.gif"


def _gif(stage, encode, loop):
    """同一份原色序列分两遍喂给调色板和 GIF 编码器，不从有损的 MP4 回抽。"""
    frames = ["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-f", "image2pipe",
              "-framerate", str(FPS), "-c:v", "png", "-i", "pipe:0"]
    palette = stage / "palette.png"
    steps = [
        [*frames, "-vf", "palettegen", "-frames:v", "1", palette],
        [*frames, "-i", palette, "-lavfi", "paletteuse", "-fps_mode", "passthrough",
         "-loop", "0" if loop else "-1", stage / "作品.gif"],
    ]
    with ZipFile(stage / "frames.zip") as archive:
        names = [frame["name"] for frame in json.loads(archive.read("frames.json"))["frames"]]
        for command in steps:
            encode(command, stage, (archive.read(name) for name in names), len(names), lambda *_: None)


def _frames(media: Path):
    cmd = ["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_frames",
           "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", media]
    return int(subprocess.check_output(cmd))


def _verify(source: Path, output: Path, stage: Path):
    model = _project(source)
    duration = model["animation"]["duration"]
    pages = {}
    for name, mode in PAGES.items():
        html = (output / name).read_text(encoding="utf-8")
        data = html.partition('<script type="application/json" id="project">')[2].partition("</script>")[0]
        if not data or f'data-mode="{mode}"' not in html:
            raise ValueError(f"{name} 缺少有效工程")
        pages[mode] = json.loads(data)
    saved = pages["editor"]
    expected_player = {k: v for k, v in saved.items() if k != "workspace"}
    expected_player["history"] = {"cursor": 0, "entries": []}
    if pages["player"] != expected_player:
        raise ValueError("播放器与编辑工程不一致")
    if saved["source"]["svg"] != model["source"]["svg"] or saved["animation"]["duration"] != duration:
        raise ValueError("打包的画稿或时长与输入不一致")
    if saved.get("resources",{}) != model.get("resources",{}):
        raise ValueError("打包后图片资源与源工程不一致")
    raw = duration * FPS
    expected = math.ceil(raw - 8 * math.ulp(1.0) * max(1, raw))  # 对齐 Studio exportSamples
    counts = {name: _frames(output / name) for name in ("作品.mp4", "作品.gif")}
    if expected < 1 or any(count != expected for count in counts.values()):
        raise ValueError(f"时间轴应有 {expected} 帧，实际 {counts}")
    report = {"images": sum(1 for _ in _images(saved["source"]["svg"])),
              "bones": len(saved["rig"].get("bones", [])), "tracks": len(saved["animation"]["tracks"]),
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
            files = _pack(source.resolve(), stage, crop[0] if crop else "vector")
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
    try:
        run(sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3]), *sys.argv[4:])
    except (ValueError, OSError, RuntimeError) as exc:
        sys.exit(str(exc)[:300])
