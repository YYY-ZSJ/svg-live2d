"""Observe a fresh build with the same SVG runtime as the editor. Requires Playwright + Chrome."""
import argparse
import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
CHROME_FLAGS = ["--disable-gpu", "--disable-partial-raster", "--force-color-profile=srgb",
                "--disable-lcd-text", "--autoplay-policy=no-user-gesture-required"]
CAPTURE_CSS = """
body.capture .canvas{container-type:normal}
body.capture #board{position:fixed;inset:0;margin:0;width:100vw;height:100vh;z-index:10;box-shadow:none}
body.capture #handles{display:none}"""


def pack(project, html, mode="player", *, stderr=None):
    subprocess.run(["node", str(HERE/"cli.mjs"), "pack", str(project), str(html), mode],
                   check=True, stdout=subprocess.DEVNULL, stderr=stderr)


def browser_for(api, *, hardware=False):
    choice = {"executable_path": os.environ["CHROME"]} if os.getenv("CHROME") else {"channel": "chrome"}
    flags = [flag for flag in CHROME_FLAGS if not hardware or flag != '--disable-gpu']
    return api.chromium.launch(**choice, args=flags)


def open_page(browser, html, size, capture=True, offline=False, query=""):
    page = browser.new_page(viewport={"width": size[0], "height": size[1]}, device_scale_factor=1, offline=offline)
    page.goto(html.resolve().as_uri() + query, wait_until="load")
    page.wait_for_function("!!window.studio")
    page.evaluate("studio.pause()")
    if capture:
        page.add_style_tag(content=CAPTURE_CSS)
        page.evaluate("document.body.classList.add('capture')")
    return page


def screenshot(page, *, transparent=False):
    page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    return page.screenshot(animations="allow",omit_background=transparent)


def download_blob_url(page,stage,url):
    try:
        with page.expect_download(timeout=15000) as pending:
            page.evaluate("u=>{const a=document.createElement('a');a.href=u;a.download='result';a.click();}",url)
        pending.value.save_as(stage)
    finally:
        page.evaluate("u=>URL.revokeObjectURL(u)",url)


def render(page, output, duration, fps):
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "image2pipe", "-framerate", str(fps), "-i", "-",
           "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264", "-crf", "17", "-preset", "fast",
           "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output)]
    frames = round(duration*fps)
    if fps < 1 or frames < 1:
        raise ValueError("帧率和总帧数必须为正")
    root_error = tip_travel = 0
    first = None
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as process:
        try:
            for i in range(frames):
                pose = page.evaluate("t=>studio.seek(t)", i/fps)
                root_error = max(root_error, pose.get("rootError", 0))
                tip_travel = max(tip_travel, pose.get("tipTravel", 0))
                frame = screenshot(page)
                if i == 0:
                    first = frame
                process.stdin.write(frame)
        finally:
            process.stdin.close()
        if process.wait():
            raise RuntimeError("FFmpeg 渲染失败")
    page.evaluate("t=>studio.seek(t)", duration)
    return {"frames": frames, "fps": fps, "duration": frames/fps, "root_error_max": root_error,
            "tip_local_travel_max": tip_travel, "loop_png_identical": first == screenshot(page)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["observe","render"])
    parser.add_argument("project", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--time", type=float, default=0)
    parser.add_argument("--pose", type=json.loads)
    parser.add_argument("--fps", type=int, default=24)
    args = parser.parse_args()
    m = json.loads(args.project.read_text(encoding="utf-8"))
    size = [round(v) for v in m["view"][2:]]
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api:
        html = Path(tmp)/"player.html"
        pack(args.project, html)
        with browser_for(api) as browser:
            page = open_page(browser, html, size)
            if args.mode == "render":
                result = render(page, args.output, m["animation"]["duration"], args.fps)
                result.update(view=m["view"], source=m["source"]["sha256"], revision=m["revision"],
                              project_sha256=hashlib.sha256(args.project.read_bytes()).hexdigest(),
                              player_sha256=hashlib.sha256(html.read_bytes()).hexdigest(),
                              video_sha256=hashlib.sha256(args.output.read_bytes()).hexdigest())
                args.output.with_suffix(".json").write_text(json.dumps(result, indent=2), encoding="utf-8")
            else:
                result = (page.evaluate("p=>studio.preview(p)", args.pose) if args.pose is not None
                          else page.evaluate("t=>studio.seek(t)", args.time))
                args.output.write_bytes(screenshot(page))
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
