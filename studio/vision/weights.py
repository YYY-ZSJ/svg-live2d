"""Fetch published ONNX checkpoints into a user cache, verifying bytes before use."""
import hashlib
import os
import shutil
import tempfile
import urllib.request
import zipfile
from pathlib import Path

CACHE = Path(os.environ.get("PUPPET_MODEL_DIR") or
             Path(os.environ.get("LOCALAPPDATA", Path.home() / ".cache")) / "PuppetParsing" / "weights")
PARSER = "https://huggingface.co/mattmdjaga/segformer_b2_clothes/resolve/584abc1e1d260e23c0fc627c5217a09b2b461046/onnx/model.onnx"
POSE = ("https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/"
        "rtmpose-m_simcc-body7_pt-body7_420e-256x192-e48f03d0_20230504.zip")
FILES = {
    "parsing.onnx": (PARSER, "a93a8dac171b5c1fcc53632a8bfc180bfd9759ea69a3e207451bb07f76add54f"),
    "pose.onnx": (POSE, "5c0a4bf67953e6d2ac43ce15e77dc9d5d354ae18430a47d2c5963a7bc5683e3c"),
    "depth.onnx": ("https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/"
                   "4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model.onnx",
                   "afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c"),
}


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def checkpoint(name, cache=CACHE, *, offline=False):
    url, expected = FILES[name]
    target = cache / name
    if target.is_file():
        if digest(target) == expected:
            return target
        if offline:
            raise ValueError(f"离线权重 {target} 的 SHA-256 不符，期望 {expected}")
    elif offline:
        raise FileNotFoundError(f"缺少离线权重 {target}，请准备已校验的文件或设置 PUPPET_MODEL_DIR。")
    cache.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=cache) as scratch:
        download = Path(scratch) / "download"
        with urllib.request.urlopen(url, timeout=90) as response, download.open("wb") as out:
            shutil.copyfileobj(response, out)
        if url.endswith(".zip"):
            archive_path = download
            download = Path(scratch) / name
            with zipfile.ZipFile(archive_path) as archive:
                member, = [n for n in archive.namelist() if n.endswith("/end2end.onnx")]
                with archive.open(member) as source, download.open("wb") as out:
                    shutil.copyfileobj(source, out)
        if digest(download) != expected:
            raise ValueError(f"{name} 校验失败，请检查下载来源。")
        os.replace(download, target)
    return target


if __name__ == "__main__":
    for filename in FILES:
        print(checkpoint(filename))

