"""沿用 SVG 定时回读法。隔离本机输入，比较无损像素，视频单独铺白底。"""
import hashlib
import io
import json
import subprocess

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright, Error as BrowserError


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def capture(page, time):
    # 页面脚本已禁用，requestAnimationFrame 不会回调。每次截屏直接提交指定时刻。
    page.evaluate("t => document.documentElement.setCurrentTime(t)", time)
    return Image.open(io.BytesIO(page.screenshot(omit_background=True))).convert("RGBA")


def load_rest(page, path, size):
    page.goto(path.resolve().as_uri())
    page.evaluate("""async ([w,h]) => {
      const svg = document.documentElement;
      if (svg.localName !== 'svg') throw Error('需要独立 SVG');
      svg.style.width = w+'px';
      svg.style.height = h+'px';
      svg.pauseAnimations();
      svg.setCurrentTime(0);
      const links = new Set([...svg.querySelectorAll('image,feImage')].map(e => e.href.baseVal));
      await Promise.all([...links].filter(url => url && !url.startsWith('#')).map(url => {
        if (!url.startsWith('data:')) throw Error('复查请使用内嵌图像');
        const img = new Image();
        img.src = url;
        return img.decode();
      }));
      await document.fonts.ready;
    }""", size)
    previous = capture(page, 0)
    for _ in range(6):
        current = capture(page, 0)
        if np.array_equal(current, previous):
            return current
        previous = current
    raise ValueError(f"{path.name} 的首帧仍在变化，请检查动画时钟。")


def white(image):
    rgb = Image.new("RGB", image.size, "white")
    rgb.paste(image, mask=image.getchannel("A"))
    return rgb


def compare(image, reference):
    delta = np.abs(np.asarray(image, dtype=np.int16) - np.asarray(reference, dtype=np.int16))
    return int(delta.max()), int(np.count_nonzero(delta.any(axis=2)))


def write_movie(page, out, env, initial, seconds, fps):
    w, h = initial.size
    count = round(seconds * fps)
    command = [env["SVG_LIVE2D_FFMPEG"], "-v", "error", "-n", "-f", "rawvideo", "-pix_fmt", "rgb24",
               "-s", f"{w}x{h}", "-r", str(fps), "-i", "pipe:0", "-an", "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2",
               "-c:v", "libx264", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out)]
    peak, rgba_peak = (0, 0), 0
    first_rgb = white(initial)
    with subprocess.Popen(command, stdin=subprocess.PIPE, env=env) as encoder:
        for i in range(count):
            image = capture(page, i / fps) if i else initial
            rgb = white(image)
            rgba_peak = max(rgba_peak, compare(image, initial)[1])
            changed = compare(rgb, first_rgb)[1]
            if changed > peak[0]:
                peak = (changed, i)
            encoder.stdin.write(rgb.tobytes())
        encoder.stdin.close()
        if encoder.wait():
            raise RuntimeError("FFmpeg 编码失败")
    return {"video_sha256": digest(out), "frame_count": count, "fps": fps,
            "video_size": [w + w % 2, h + h % 2], "rgba_peak_changed_pixels": rgba_peak,
            "video_peak_frame": peak[1], "video_peak_changed_pixels": peak[0]}


def write_sheet(samples, out, font_path):
    frame_dir = out / "frames"
    frame_dir.mkdir()
    preview = []
    for name, image in samples:
        image.save(frame_dir/(name + ".png"))
        tile = white(image)
        tile.thumbnail((480, 360), Image.Resampling.LANCZOS)
        preview.append(tile)
    w, h = preview[0].size
    cell = max(164, w) + 16
    sheet = Image.new("RGB", (cell * 3, (h + 48) * 2), "#122332")
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.truetype(font_path, 16)
    labels = ("原画", "首帧", "四分之一周期", "半周期", "四分之三周期", "循环终点")
    for n, (label, tile) in enumerate(zip(labels, preview)):
        x, y = n % 3 * cell, n // 3 * (h + 48)
        draw.text((x + 10, y + 6), label, font=font, fill="#d6f6ee")
        sheet.paste(tile, (x + (cell - w)//2, y + 38))
    sheet.save(out/"compare.png")


def review(source, animation, out, size, seconds, fps, env):
    urls = {p.resolve().as_uri() for p in (source, animation)}
    errors = []
    result = {"source_sha256": digest(source), "svg_sha256": digest(animation), "period_s": seconds,
              "viewport": size, "frame_count": 0, "errors": errors}
    with sync_playwright() as pw:
        try:
            browser = pw.chromium.launch(executable_path=env["CHROME"], env=env, args=[
                "--disable-gpu", "--force-color-profile=srgb", "--disable-lcd-text", "--disable-partial-raster",
                "--disable-background-networking", "--mute-audio"])
            page = browser.new_page(viewport={"width": size[0], "height": size[1]}, device_scale_factor=1,
                                    java_script_enabled=False, offline=True)
            page.route("**/*", lambda r: r.continue_() if r.request.url in urls else r.abort())
            page.on("pageerror", lambda error: errors.append(str(error)[:200]))
            result["chrome"] = browser.version
            reference = load_rest(page, source, size)
            initial = load_rest(page, animation, size)
            samples = [("source", reference), ("start", initial)]
            samples.extend((name, capture(page, n * seconds / 4))
                           for n, name in enumerate(("quarter", "half", "three-quarter", "loop"), 1))
            if fps:
                result.update(write_movie(page, out/"loop.mp4", env, initial, seconds, fps))
            browser.close()
        except BrowserError as exc:
            raise RuntimeError("浏览器读取独立 SVG 失败。"+str(exc)[:280]) from exc
    write_sheet(samples, out, env["SVG_LIVE2D_FONT"])
    checks = {name: compare(frame, initial) for name, frame in samples}
    result["sample_count"] = len(samples)
    result["rest_max_rgba"] = checks["source"][0]
    result["loop_max_rgba"] = checks["loop"][0]
    result["changed_pixels"] = {name: d[1] for name, d in checks.items()}
    changes = [checks[k][1] for k in ("quarter", "half", "three-quarter")]
    result["peak_changed_pixels"] = max(*changes, result.get("rgba_peak_changed_pixels", 0))
    if result["rest_max_rgba"]:
        errors.append("动画零位与原画不一致")
    if result["loop_max_rgba"]:
        errors.append("循环终点与首帧不一致")
    if not result["peak_changed_pixels"]:
        errors.append("取样未见变化，请检查绑定、周期或提高采样帧率")
    elif fps and not result["video_peak_changed_pixels"]:
        errors.append("视频帧均相同，请检查白底显示效果和采样帧率")
    result["ok"] = not errors
    (out/"check.json").write_text(json.dumps(result, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    return result
