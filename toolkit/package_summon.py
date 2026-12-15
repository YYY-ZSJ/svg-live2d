"""从公开文件清单构建独立召唤技能。禁止递归打包本地素材库。"""

import argparse
import hashlib
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / "mdpro3-summon"
FILES = [
    "SKILL.md",
    "README.md",
    "LICENSE",
    "requirements.txt",
    "agents/openai.yaml",
    "references/离线制作.md",
    "references/特效总览.md",
    "assets/examples/astral-owl.json",
    "assets/examples/astral-owl.webm",
    "assets/examples/preview.jpg",
    "assets/arrival.wav",
    "assets/stage.mp4",
    "catalog/index.json",
    "catalog/bundles.jsonl",
    "catalog/cards.jsonl",
    "catalog/cues.jsonl",
    "catalog/effects.jsonl",
    "catalog/model-bundles.jsonl",
    "catalog/sounds.jsonl",
    "scripts/compose.py",
    "scripts/export_sources.py",
    "scripts/index_game.py",
    "scripts/lookup.py",
    "scripts/mix_cues.py",
    "scripts/scan_bundles.py",
    "scripts/title.py",
]


def package(out):
    target = out / "mdpro3-summon.zip"
    out.mkdir(parents=True, exist_ok=True)
    with ZipFile(target, "w") as archive:
        for name in FILES:
            path = SKILL / name
            if not path.resolve().is_relative_to(SKILL.resolve()):
                raise ValueError(f"文件超出技能目录 {name}")
            data = path.read_bytes()
            if path.suffix in {".md", ".py", ".txt", ".json", ".jsonl", ".yaml"} or name == "LICENSE":
                data = data.replace(b"\r\n", b"\n")
            info = ZipInfo(f"{SKILL.name}/{name}")
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    print(f"{hashlib.sha256(target.read_bytes()).hexdigest()}  {target}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / ".out" / "summon")
    package(parser.parse_args().out)
