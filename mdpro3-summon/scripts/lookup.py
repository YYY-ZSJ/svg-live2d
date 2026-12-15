"""按属性、卡号、效果、音效或时间线查询。输出 UTF-8 JSON。"""

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ALIASES = {
    "暗属性": "暗",
    "光属性": "光",
    "风属性": "风",
    "地属性": "地",
    "水属性": "水",
    "炎属性": "炎",
    "火属性": "炎",
    "火": "炎",
    "神属性": "神",
    "超量召唤": "超量",
    "同调召唤": "同调",
    "同步": "同调",
    "超额": "超量",
    "链接": "连接",
    "连接召唤": "连接",
    "祭品": "解放与素材",
    "仪式召唤": "仪式",
    "融合召唤": "融合",
    "灵摆召唤": "灵摆",
}


def add_library(parser):
    parser.add_argument("--library", type=Path, default=ROOT, help="包含 catalog/ 或 assets/ 的本地素材库根目录")


def catalog(library):
    if not library.is_dir():
        raise ValueError(f"找不到本地素材库目录 {library}")
    folder = library / "catalog"
    return folder if folder.is_dir() else ROOT / "catalog"


def index(library):
    return json.loads((catalog(library) / "index.json").read_text(encoding="utf8"))


def rows(name, library):
    with (catalog(library) / (name + ".jsonl")).open(encoding="utf8") as f:
        return [json.loads(line) for line in f if line.strip()]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("kind", choices=["attribute", "card", "effect", "sound", "cue"])
    p.add_argument("term", nargs="?", default="")
    p.add_argument("--type", help="效果类型，例如 prefab、playable、mat 或 png")
    p.add_argument("--limit", type=int, default=12)
    add_library(p)
    a = p.parse_args()
    if a.limit < 1:
        p.error("--limit 至少为 1")
    idx = index(a.library)
    term = ALIASES.get(a.term.strip(), a.term.strip()).casefold()
    family = next((k for k, v in idx["families"].items() if term in (k, v)), None)

    def contains(*vals):
        return any(term in str(v).casefold() for v in vals)

    if a.kind == "attribute":
        sounds = {s["label"].upper(): s for s in rows("sounds", a.library)}
        matches = [
            {"attribute": k, **v, "audio": sounds.get(v["sound"], {}).get("path")}
            for k, v in idx["attributes"].items()
            if contains(k, v["name"], v["prefab"]) or term == str(v["bit"])
        ]
        for record in matches:
            record["local_files"] = {
                name: bool(record[name] and (a.library / record[name]).is_file())
                for name in ("background", "audio")
            }
    elif a.kind == "card":
        db = {c["id"]: c for c in rows("cards", a.library)}
        matches = []
        card_id = int(term) if term.isdecimal() else None
        for c in db.values():
            if card_id is not None and c["id"] != card_id:
                continue
            if card_id is None and not contains(c.get("name", "")):
                continue
            model = db.get(c["model_id"], c)
            variants = {
                k: {"path": v["path"], "files": len(v["files"]), "prefabs": v["prefabs"]}
                for k, v in model["variants"].items()
            }
            matches.append({**c, "variants": variants})
    elif a.kind == "effect":
        matches = [
            e
            for e in rows("effects", a.library)
            if (not a.type or e["type"] == a.type)
            and ((family and e["family"] == family) or contains(e["key"], idx["families"].get(e["family"], "")))
        ]
        matches.sort(key=lambda e: (e["type"] not in ("prefab", "playable"), e["key"]))
    elif a.kind == "sound":
        attr = next((k for k, v in idx["attributes"].items() if term in (v["name"], k)), None)
        matches = [
            s
            for s in rows("sounds", a.library)
            if contains(s["label"], s["group"])
            or (family and family in s["label"].lower())
            or (attr and s["label"] == idx["attributes"][attr]["sound"])
        ]
    else:
        matches = [
            c
            for c in rows("cues", a.library)
            if contains(c["timeline"], c["label"]) or (family and family in c["timeline"])
        ]
    print(
        json.dumps(
            {"total": len(matches), "shown": min(len(matches), a.limit), "items": matches[: a.limit]},
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        main()
    except (OSError, ValueError, KeyError) as exc:
        sys.exit(f"查询失败，请检查索引目录和内容。{exc}")
