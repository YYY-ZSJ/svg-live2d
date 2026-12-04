"""Download and verify the redistributable inputs for the Windows release."""
import base64
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import shutil
from tempfile import NamedTemporaryFile
import time
from urllib.request import Request, urlopen


LOCK = Path(__file__).with_name("windows-x64.json")


def fetch(cache, item):
    name, spec = item
    algorithm, separator, expected = spec["integrity"].partition(":")
    if not separator:
        algorithm, expected = spec["integrity"].split("-", 1)
        expected = base64.b64decode(expected).hex()
    dest = cache / spec["url"].rsplit("/", 1)[1]

    def verified(path):
        with path.open("rb") as stream:
            return hashlib.file_digest(stream, algorithm).hexdigest() == expected

    if dest.is_file() and verified(dest):
        return name, dest
    for attempt in range(3):
        with NamedTemporaryFile(dir=cache, delete=False) as temp:
            part = Path(temp.name)
        try:
            request = Request(spec["url"], headers={"User-Agent": "svg-live2d-toolkit-builder"})
            with urlopen(request, timeout=90) as response, part.open("wb") as stream:
                shutil.copyfileobj(response, stream, 1024 * 1024)
            if not verified(part):
                raise ValueError(f"{name} 的下载校验值与锁文件不一致")
            part.replace(dest)
            print(f"{name} {spec['version']} 已校验", flush=True)
            return name, dest
        except OSError:
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)
        finally:
            part.unlink(missing_ok=True)


def downloads(cache):
    cache.mkdir(parents=True, exist_ok=True)
    specs = json.loads(LOCK.read_text(encoding="utf-8"))
    with ThreadPoolExecutor(max_workers=5) as pool:
        return dict(pool.map(lambda item: fetch(cache, item), specs.items()))
