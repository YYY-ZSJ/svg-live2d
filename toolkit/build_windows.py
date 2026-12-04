"""Build the offline Windows x64 ZIP with Python 3.13+ on a Windows x64 host."""
import argparse
import os
from pathlib import Path
import shutil
import struct
import subprocess
import tarfile
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

from downloads import downloads


HERE = Path(__file__).resolve().parent
REPO = HERE.parent
WHEELS = ("numpy", "opencv-python-headless", "pillow", "contourpy")


def unpack_python(runtime, packages):
    dest = runtime / "python"
    with ZipFile(packages["python"]) as archive:
        archive.extractall(dest)
    sites = dest / "Lib/site-packages"
    for name in WHEELS:
        with ZipFile(packages[name]) as wheel:
            wheel.extractall(sites)
    settings, = dest.glob("python*._pth")
    standard_library, = dest.glob("python3*.zip")
    settings.write_text(f"{standard_library.name}\n.\nLib/site-packages\n"
                        "../../svg-live2d/scripts\nimport site\n", encoding="ascii")


def unpack_browser(runtime, archive_path):
    dest = runtime / "chromium"
    with ZipFile(archive_path) as archive:
        executable, = [n for n in archive.namelist() if n.endswith("/chrome.exe")]
        archive.extractall(runtime)
    (runtime / Path(executable).parent).rename(dest)


def assemble(root, packages):
    runtime = root / "runtime"
    runtime.mkdir(parents=True)
    unpack_python(runtime, packages)
    unpack_browser(runtime, packages["chromium"])
    node = runtime / "node"
    node.mkdir()
    with ZipFile(packages["node"]) as archive:
        prefix, = [n.rsplit("/", 1)[0] for n in archive.namelist() if n.endswith("/node.exe")]
        for name in ("node.exe", "LICENSE"):
            with archive.open(prefix + "/" + name) as src, (node / name).open("wb") as dst:
                shutil.copyfileobj(src, dst)
    modules = root / "node_modules"
    modules.mkdir()
    with tarfile.open(packages["playwright-core"], "r:gz") as archive:
        archive.extractall(modules, filter="data")
    (modules / "package").rename(modules / "playwright-core")
    for folder, name, key in (("ffmpeg", "ffmpeg.exe", "ffmpeg"), ("fonts", "NotoSansCJKsc-Regular.otf", "noto")):
        (runtime / folder).mkdir()
        shutil.copyfile(packages[key], runtime / folder / name)
    shutil.copytree(REPO / "svg-live2d", root / "svg-live2d",
                    ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "node_modules"))
    tools = root / "toolkit"
    tools.mkdir()
    for name in ("app.py", "windows-x64.json"):
        shutil.copy2(HERE / name, tools / name)
    shutil.copytree(HERE / "example", tools / "example")
    shutil.copytree(HERE / "notices", root / "licenses")
    shutil.copy2(HERE / "THIRD_PARTY.md", root / "licenses")
    shutil.copy2(REPO / "工具集使用说明.md", root / "使用说明.md")
    shutil.copy2(REPO / "svg-live2d.cmd", root)
    subprocess.run([node / "node.exe", HERE / "chromium-notices.cjs"], cwd=root, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--cache", type=Path, default=Path.home() / ".cache/svg-live2d/windows-x64")
    args = parser.parse_args()
    if os.name != "nt" or struct.calcsize("P") != 8:
        parser.error("请在 Windows x64 构建机上运行，以便核实随包浏览器的署名信息")
    packages = downloads(args.cache.resolve())
    out = args.output.resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=out.parent, prefix=".svg-live2d-build-") as tmp:
        root = Path(tmp) / "svg-live2d-toolkit"
        assemble(root, packages)
        archive = Path(tmp) / "toolkit.zip"
        with ZipFile(archive, "w", ZIP_DEFLATED, compresslevel=5) as bundle:
            for item in sorted(root.rglob("*")):
                if item.is_file():
                    bundle.write(item, item.relative_to(root.parent))
        archive.replace(out)
    print(out, flush=True)


if __name__ == "__main__":
    main()
