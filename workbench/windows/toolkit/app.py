"""Windows 便携工具集的命令行入口。"""
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "Studio/source"
SKILL = SOURCE / "svg-live2d"
TEMPLATE = SKILL / "template"
RUNTIME = ROOT / "runtime"
NODE = RUNTIME / "node/node.exe"
BROWSER = RUNTIME / "chromium/chrome.exe"
FFMPEG = RUNTIME / "ffmpeg/ffmpeg.exe"
PY_TOOLS = {
    "masks": "region_masks.py", "occlusion": "occlusion_maps.py",
    "strands": "hair_strand_map.py", "outlines": "strand_outlines.py",
    "match": "find_frame.py", "paint": "fit_surface.py",
}
HELP = """SVG Live2D Studio · 画稿与动画命令

  doctor                                      检查运行库并启动内置浏览器
  init 工程目录                                创建可直接播放的示例工程
  split 原图.png 部件.json 发缕.json 输出目录    生成六张拆分审核图
  review 分层.svg 原图.png --out 审核目录       生成 SVG 审核包
  still 工程目录 秒数 [秒数...] --out 目录      渲染指定时刻的 PNG
  video 工程目录 --out 动画.mp4                 渲染 MP4，可加 --fps 30 --workers 2
  gif 动画.mp4 动画.gif                        导出无限循环 GIF

  masks / occlusion / strands / outlines / match  直接调用对应 Python 工具
  paint  按可见面拟合部件的矢量渐变与明暗细节
  surface sample|compare ...                   采样可见区域或生成材质对照

路径可以使用中文，有空格的路径请加双引号。拆分 JSON 写法见 Studio/source/svg-live2d/references/01_拆分与参考图.md。"""


def environment():
    env = os.environ.copy()
    for key in ("PYTHONHOME", "PYTHONPATH", "NODE_PATH", "NODE_OPTIONS",
                "PLAYWRIGHT_BROWSERS_PATH", "PLAYWRIGHT_NODEJS_PATH"):
        env.pop(key, None)
    windows = Path(os.environ["SystemRoot"])
    env.update(PYTHON=str(RUNTIME / "python/python.exe"), PYTHONUTF8="1",
               PYTHONDONTWRITEBYTECODE="1", SVG_STUDIO_PSD_ASSETS=str(RUNTIME / "psd"),
               SVG_LIVE2D_PHASER=str(ROOT / "Show/game/phaser.min.js"), CHROME=str(BROWSER), PLAYWRIGHT=str(ROOT / "node_modules/playwright-core/index.mjs"),
               SVG_LIVE2D_FONT=str(RUNTIME / "fonts/NotoSansCJKsc-Regular.otf"),
               SVG_LIVE2D_NODE=str(NODE), SVG_LIVE2D_FFMPEG=str(FFMPEG),
               PATH=os.pathsep.join(map(str, [NODE.parent, RUNTIME / "python", FFMPEG.parent, windows / "System32", windows])))
    return env


def run(*args, cwd=None):
    subprocess.run(args, cwd=cwd, env=environment(), check=True)


def script(name, *args):
    run(sys.executable, "-X", "utf8", "-B", SKILL / "scripts" / PY_TOOLS[name], *args)


def doctor():
    import contourpy
    import cv2
    import numpy
    from PIL import __version__ as pillow

    print(f"工具集目录 {ROOT}")
    print(f"Python {sys.version.split()[0]} · NumPy {numpy.__version__} · OpenCV {cv2.__version__}"
          f" · Pillow {pillow} · contourpy {contourpy.__version__}", flush=True)
    run(NODE, "-e", """
      const {chromium} = require('playwright-core');
      (async () => {
        const browser = await chromium.launch({executablePath: process.env.CHROME});
        try {
          const page = await browser.newPage({viewport:{width:32,height:32}});
          await page.setContent('<svg><circle r="8"/></svg>');
          await page.screenshot();
          console.log('Node', process.version, '· Playwright', require('playwright-core/package.json').version,
                      '· Chromium', browser.version());
        } finally { await browser.close(); }
      })().catch(e => { console.error(e); process.exitCode=1; });
    """, cwd=ROOT)
    info = subprocess.check_output([FFMPEG, "-version"], env=environment(), encoding="utf-8")
    print(info.splitlines()[0])


def init_project(folder):
    dest = Path(folder).resolve()
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and (not dest.is_dir() or any(dest.iterdir())):
        raise ValueError(f"请为示例选一个空目录，已有文件的工程可直接渲染：{dest}")
    with TemporaryDirectory(dir=dest.parent) as temp:
        staging = Path(temp) / "project"
        shutil.copytree(TEMPLATE, staging, ignore=shutil.ignore_patterns("node_modules"))
        shutil.copytree(Path(__file__).with_name("example"), staging, dirs_exist_ok=True)
        if dest.exists():
            dest.rmdir()
        staging.rename(dest)
    print(f"工程已创建：{dest}")


def split(original, parts, hair, destination):
    dest = Path(destination).resolve()
    dest.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=dest) as temp:
        work = Path(temp)
        masks = work / "masks"
        maps = work / "maps"
        script("masks", original, masks, "--polygons", parts)
        script("occlusion", original, maps, masks)
        script("strands", original, masks, hair, maps / "5_发缕分层图.png")
        for picture in maps.glob("*.png"):
            picture.replace(dest / picture.name)
    print(f"六张审核图已保存至 {dest}")


def dispatch(command, args):
    if command in ("--help", "-h", "help"):
        print(HELP)
    elif command == "doctor" and not args:
        doctor()
    elif command == "init" and len(args) == 1:
        init_project(*args)
    elif command == "split" and len(args) == 4:
        split(*args)
    elif command in PY_TOOLS and args:
        script(command, *args)
    elif command in ("review", "surface") and args:
        run(NODE, TEMPLATE / (command + ".mjs"), *args)
    elif command in ("still", "video") and args:
        project = Path(args[0]).resolve()
        if not (project / "rig.config.js").is_file():
            raise ValueError(f"工程缺少 rig.config.js：{project}")
        options = args[1:]
        if command == "still" and (not options or options[0].startswith("--")):
            raise ValueError("still 需要至少一个采样时刻，例如 still 我的工程 0 0.5")
        if "--out" not in options:
            options += ["--out", str(project / ("检查图" if command == "still" else "out/试片.mp4"))]
        run(NODE, TEMPLATE / "render.mjs", command, "--project", project, *options)
    elif command == "gif" and len(args) == 2:
        out = Path(args[1])
        out.parent.mkdir(parents=True, exist_ok=True)
        filters = "fps=12,split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=bayer:bayer_scale=4"
        run(FFMPEG, "-hide_banner", "-loglevel", "error", "-n", "-i", args[0],
            "-filter_complex", filters, "-loop", "0", out)
        print(out.resolve())
    else:
        raise ValueError(HELP)


def execute(command, args):
    try:
        dispatch(command, args)
        return 0
    except (OSError, ImportError, ValueError, subprocess.CalledProcessError) as error:
        print(f"执行失败：{error}", file=sys.stderr)
        return error.returncode if isinstance(error, subprocess.CalledProcessError) else 1


def menu():
    actions = [
        ("检查内置环境", "doctor", []), ("创建示例工程", "init", ["新工程目录"]),
        ("制作六张拆分图", "split", ["原图 PNG", "部件 JSON", "发缕 JSON", "输出目录"]),
        ("审核 SVG", "review", ["分层 SVG", "原图 PNG", "审核目录"]),
        ("渲染 MP4", "video", ["工程目录", "输出 MP4"]),
        ("导出循环 GIF", "gif", ["输入 MP4", "输出 GIF"]), ("命令说明", "help", []),
    ]
    if not sys.stdin.isatty():
        print(HELP)
        return
    while True:
        print("\nSVG Live2D Studio · 画稿与动画命令")
        for i, (label, _, _) in enumerate(actions, 1):
            print(f"  {i}. {label}")
        choice = input("  0. 退出\n请选择 > ").strip()
        if choice == "0":
            return
        if not choice.isdigit() or not 1 <= int(choice) <= len(actions):
            continue
        _, command, prompts = actions[int(choice) - 1]
        values = [input(f"{prompt} > ").strip().strip('"') for prompt in prompts]
        if all(values):
            if command in ("review", "video"):
                values.insert(-1, "--out")
            execute(command, values)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        sys.exit(execute(sys.argv[1], sys.argv[2:]))
    try:
        menu()
    except (KeyboardInterrupt, EOFError):
        pass
