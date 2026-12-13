"""Exercise a freshly extracted ZIP without access to system developer tools."""
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile


def smoke(kit, temp):
    system = Path(os.environ["SystemRoot"]) / "System32"
    env = dict(os.environ, PATH=str(system), CHROME=str(temp / "missing.exe"),
               PLAYWRIGHT_BROWSERS_PATH=str(temp / "空缓存"), NODE_OPTIONS="--invalid-host-option",
               PYTHONNOUSERSITE="1", PYTHONPATH=str(temp / "空模块"),
               HTTP_PROXY="http://127.0.0.1:9", HTTPS_PROXY="http://127.0.0.1:9",
               NO_PROXY="127.0.0.1,localhost")

    def call(*args):
        print(">", *args, flush=True)
        subprocess.run([system / "cmd.exe", "/d", "/c", "call", kit / "svg-live2d.cmd", *args],
                       cwd=temp, env=env, check=True, timeout=180)

    project = temp / "水晶 工程"
    original, svg = project / "原图.png", project / "character.svg"
    frames, maps, review = temp / "静帧", temp / "六图", temp / "审核"
    video, gif = temp / "成片.mp4", temp / "循环.gif"
    color = temp / "校色"
    call("doctor")
    call("init", project)
    call("split", original, project / "parts.json", project / "strands.json", maps)
    call("review", svg, original, "--out", review)
    call("surface", "sample", svg, "body", "--out", color)
    painted = color / "校色稿.svg"
    call("paint", original, color / "body_整形.png", "--visible", color / "body_可见.png",
         "--id", "body", "--into", svg, "--step", "2", "--bleed", "0", "--out", painted)
    call("surface", "compare", painted, "body", "--reference", original, "--out", color)
    call("review", painted, original, "--out", color / "复核", "--detail", "92,46,40,48")
    call("outlines", svg, temp / "描边.svg")
    call("still", project, "0", "0.5", "--out", frames)
    call("video", project, "--fps", "12", "--workers", "2", "--out", video)
    call("gif", video, gif)
    call("match", frames / "t_0.png", video, "--fps", "12")
    assert len(list(maps.glob("*.png"))) == 6
    assert len(list(review.glob("*.png"))) == 4 and (review / "结构检查.txt").is_file()
    assert (color / "body_校色对照.png").is_file()
    assert (color / "复核" / "局部1_原图与SVG_4x.png").is_file()
    assert (frames / "t_0.png").read_bytes() != (frames / "t_0.5.png").read_bytes()
    subprocess.run([kit / "runtime/python/python.exe", "-X", "utf8", "-c", """
from PIL import Image
import cv2,sys
cap = cv2.VideoCapture(sys.argv[1])
count = 0
while cap.read()[0]: count += 1
assert count == 36 and cap.get(cv2.CAP_PROP_FPS) == 12
with Image.open(sys.argv[2]) as gif:
    assert gif.n_frames == 36 and gif.info['loop'] == 0
    assert sum(gif.seek(i) or gif.info['duration'] for i in range(gif.n_frames)) == 3000
""", video, gif], cwd=temp, env=env, check=True)


if __name__ == "__main__":
    with TemporaryDirectory(prefix="svg-live2d-qa-") as work:
        temp = Path(work)
        unpack = temp / "离线 工具"
        with ZipFile(sys.argv[1]) as source:
            source.extractall(unpack)
        smoke(unpack / "svg-live2d-toolkit", temp)
    print("离线工具链验收通过。")
