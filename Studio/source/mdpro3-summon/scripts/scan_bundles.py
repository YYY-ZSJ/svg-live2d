"""读取本机 Unity 资源的容器路径、CAB 引用和召唤 Timeline 音效触发点。"""

from collections import defaultdict
from pathlib import Path

import UnityPy

INSTALL_ROOT = Path("MDPro3_Data/StandaloneWindows64")
COMMON_DIRS = ("Timeline/Summon", "Effects/Summon", "Effects/Sacrifice")
ATTRIBUTES = {
    "earth": ("地", 1, "eah"),
    "water": ("水", 2, "wtr"),
    "fire": ("炎", 4, "fie"),
    "wind": ("风", 8, "wid"),
    "light": ("光", 16, "lit"),
    "dark": ("暗", 32, "dak"),
    "divine": ("神", 64, "dve"),
}
FAMILIES = {
    "fusion": "融合",
    "synchro": "同调",
    "xyz": "超量",
    "link": "连接",
    "ritual": "仪式",
    "pendulum": "灵摆",
    "token": "衍生物",
    "advance": "上级",
    "special": "特殊召唤",
    "hand": "普通召唤",
    "sacrifice": "解放与素材",
    "cardcheat": "特殊显现",
    "cutin": "怪兽登场",
    "field": "场地卡登场",
    "shared": "共享依赖",
}


def family(key):
    k = key.lower()
    if "summonmonster" in k:
        return "cutin"
    for name in (
        "fusion",
        "synchro",
        "xyz",
        "link",
        "ritual",
        "pendulum",
        "token",
        "advance",
        "special",
        "cardcheat",
        "hand",
    ):
        if name in k:
            return name
    if "sacrifice" in k:
        for tag, name in [
            ("fsn", "fusion"),
            ("syr", "synchro"),
            ("lnk", "link"),
            ("rtl", "ritual"),
            ("rls", "advance"),
        ]:
            if "_" + tag + "_" in k:
                return name
        return "sacrifice"
    if "mgctrpfld" in k:
        return "field"
    return "shared"


def sound_cues(reader):
    data = reader.read_typetree()
    objects = reader.assets_file.objects
    seen = set()

    def local(ptr):
        return objects.get(ptr.get("m_PathID")) if not ptr.get("m_FileID") else None

    def tracks(pointers):
        for ptr in pointers:
            obj = local(ptr)
            if obj is None or obj.path_id in seen:
                continue
            seen.add(obj.path_id)
            tr = obj.read_typetree()
            for clip in tr.get("m_Clips", []):
                asset = local(clip.get("m_Asset", {}))
                if asset is None or asset.type.name != "MonoBehaviour":
                    continue
                val = asset.read_typetree()
                if val.get("startLabel"):
                    yield {
                        "label": val["startLabel"],
                        "time_s": round(clip.get("m_Start", 0), 5),
                        "clip_s": round(clip.get("m_Duration", 0), 5),
                        "muted": bool(val.get("mute") or tr.get("m_Muted")),
                    }
            yield from tracks(tr.get("m_Children", []))

    return list(tracks(data.get("m_Tracks", [])))


def common_index(game):
    base = game / INSTALL_ROOT / "MasterDuel"
    files = sorted(p for folder in COMMON_DIRS for p in (base / folder).rglob("*") if p.is_file())
    files += sorted(p for p in (base / "Built-in").iterdir() if p.is_file())
    bundles = []
    assets = defaultdict(set)
    cues = []
    for p in files:
        env = UnityPy.load(str(p))
        relative = p.relative_to(game).as_posix()
        builtin = p.parent.name == "Built-in"
        deps = {x.name for af in env.assets for x in af.externals if x.name.startswith("CAB-")}
        bundle = {
            "path": relative,
            "bytes": p.stat().st_size,
            "cab": sorted(a.name for a in env.assets),
            "depends": sorted(deps),
        }
        bundles.append(bundle)
        seen = set()
        for key, ptr in env.container.items():
            if builtin and not any(x in key for x in ("/summon", "/sacrifice")):
                continue
            assets[key].add(relative)
            if not key.endswith(".playable") or ptr.type.name != "MonoBehaviour":
                continue
            if (key, ptr.path_id) in seen:
                continue
            seen.add((key, ptr.path_id))
            # 同一容器键也能指向子轨道；只读取时间线资源本身。
            if "m_Tracks" not in ptr.read_typetree():
                continue
            for cue in sound_cues(ptr.deref()):
                cues.append({"timeline": key, "bundle": relative, **cue})
    result = [
        {"key": k, "type": Path(k).suffix.lstrip(".") or "asset", "family": family(k), "bundles": sorted(v)}
        for k, v in sorted(assets.items())
    ]
    return bundles, result, cues


def card_models(game):
    models = defaultdict(dict)
    for kind, dirname in [("native", "MonsterCutin"), ("diy", "MonsterCutin2")]:
        root = game / INSTALL_ROOT / dirname
        if not root.is_dir():
            continue
        for p in sorted(root.iterdir()):
            correct_type = p.is_dir() if kind == "native" else p.is_file()
            if not p.name.isdecimal() or not correct_type:
                continue
            files = sorted(x.name for x in p.iterdir() if x.is_file()) if p.is_dir() else [p.name]
            models[int(p.name)][kind] = {"path": p.relative_to(game).as_posix(), "files": files}
    return models
