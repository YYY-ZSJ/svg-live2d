"""Optional one-time conversion of the published StyleAnime BiSeNet to a CPU ONNX file."""
import hashlib
import os
from pathlib import Path
import shutil
import sys
import tempfile
from urllib.request import urlopen

from weights import CACHE, digest

REV = "d2e684cf1588b46145635e8fe7bcc29544e5537e"
SOURCE = f"https://raw.githubusercontent.com/zllrunning/face-parsing.PyTorch/{REV}/"
SOURCE_HASHES = {"model.py":"92ceb3748df2a82b7211b457dbbbde0875a8afe582ca52115704284f2023d874",
                 "resnet.py":"3c33b212a28cdcff1b3f1ab4aa9f59247bf17e6ba66bdc506056f2bf8930ad95"}
PTH_URL = ("https://drive.usercontent.google.com/download?id=1NhvfYmr9grvHw5lFCfNukurB-Sft-Jvo"
           "&export=download&confirm=t")
PTH_HASH = "faa7648d23693042dcf90ca043a11c58069fcd890b4dd194f15ba7ef0d7bf7cd"


def convert():
    import torch
    cache = CACHE.parent / "research"
    cache.mkdir(parents=True, exist_ok=True)
    CACHE.mkdir(parents=True, exist_ok=True)
    weights = cache / "anime-parser.pth"
    with tempfile.TemporaryDirectory(dir=CACHE) as directory:
        tmp = Path(directory)
        if not weights.is_file() or digest(weights) != PTH_HASH:
            file = tmp / "weights.pth"
            with urlopen(PTH_URL, timeout=90) as r, file.open("wb") as out:
                shutil.copyfileobj(r, out)
            if digest(file) != PTH_HASH:
                raise ValueError("公开权重校验失败")
            os.replace(file, weights)
        for filename, expected in SOURCE_HASHES.items():
            with urlopen(SOURCE+filename, timeout=30) as r:
                data = r.read()
            if hashlib.sha256(data).hexdigest() != expected:
                raise ValueError(filename)
            code = data.decode().replace("import torchvision\n", "")
            # The strict task state below includes the entire backbone.
            code = code.replace("state_dict = modelzoo.load_url(resnet18_url)", "state_dict = {}")
            (tmp/filename).write_text(code, encoding="utf-8")
        sys.path.insert(0, directory)
        try:
            from model import BiSeNet
            net = BiSeNet(19).eval()
            state = torch.load(weights, weights_only=True, map_location="cpu")
            net.load_state_dict(state, strict=True)
        finally:
            sys.path.pop(0)

        class MainOutput(torch.nn.Module):
            def __init__(self, parser):
                super().__init__()
                self.parser = parser

            def forward(self, x):
                return self.parser(x)[0]

        out = tmp / "portrait.onnx"
        torch.set_num_threads(2)
        torch.onnx.export(MainOutput(net).eval(), torch.zeros(1,3,512,512), str(out),
                          opset_version=17, input_names=["rgb"], output_names=["logits"], dynamo=False)
        os.replace(out, CACHE/"portrait.onnx")
    print(CACHE/"portrait.onnx")


if __name__ == "__main__":
    convert()

