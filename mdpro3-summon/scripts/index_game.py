"""从只读安装目录重建目录与原声。不修改游戏文件或自动生成底片。"""

import argparse
import json
import sqlite3
import subprocess
import wave
from collections import Counter
from hashlib import sha256
from pathlib import Path

try:
    import UnityPy
except ModuleNotFoundError as exc:
    if exc.name != "UnityPy":
        raise
    raise SystemExit("仅重建索引需要 UnityPy，请运行 python -m pip install UnityPy==1.25.4。")
from scan_bundles import ATTRIBUTES, FAMILIES, INSTALL_ROOT, card_models, common_index

ROOT = Path(__file__).resolve().parents[1]


def write_lines(path, rows):
    with path.open("w", encoding="utf8") as out:
        for row in rows:
            print(json.dumps(row, ensure_ascii=False, separators=(",", ":")), file=out)


def cards_database(game):
    result = {}
    for db in (game / "Data/cards.cdb", game / "Data/locales/zh-CN/cards.cdb"):
        if not db.is_file() or not db.stat().st_size:
            continue
        with sqlite3.connect(db.resolve().as_uri() + "?mode=ro&immutable=1", uri=True) as conn:
            tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if not {"datas", "texts"}.issubset(tables):
                continue
            sql = (
                "SELECT d.id,t.name,d.attribute,d.type,d.level,d.atk,d.def FROM datas d JOIN texts t ON t.id=d.id"
            )
            for code, name, attr, ctype, level, attack, defense in conn.execute(sql):
                form = "link" if ctype & 0x4000000 else "rank" if ctype & 0x800000 else "level"
                result[code] = {
                    "name": name,
                    "attribute_bits": attr,
                    "form": form,
                    "value": level & 255,
                    "atk": attack,
                    "def": None if form == "link" else defense,
                }
    return result


def model_index(game, models):
    by_hash = {}
    files_seen = 0
    for variants in models.values():
        for kind, model in variants.items():
            base = game / model["path"]
            paths = [base / x for x in model["files"]] if kind == "native" else [base]
            prefabs = set()
            for path in paths:
                content = path.read_bytes()
                digest = sha256(content).hexdigest()
                relative = path.relative_to(game).as_posix()
                if digest not in by_hash:
                    env = UnityPy.load(content)
                    if not env.assets:
                        raise ValueError(f"无法读取角色资源包 {relative}")
                    by_hash[digest] = {
                        "sha256": digest,
                        "bytes": len(content),
                        "paths": [],
                        "cab": sorted(af.name for af in env.assets),
                        "depends": sorted(
                            {ref.name for af in env.assets for ref in af.externals if ref.name.startswith("CAB-")}
                        ),
                        "prefabs": sorted(
                            {
                                key
                                for asset_file in env.assets
                                for key in asset_file.container
                                if key.endswith(".prefab")
                            }
                        ),
                    }
                item = by_hash[digest]
                item["paths"].append(relative)
                prefabs.update(item["prefabs"])
                files_seen += 1
            model["prefabs"] = sorted(prefabs)
    return list(by_hash.values()), files_seen


def card_rows(game, models, special):
    db = cards_database(game)
    aliases = {child: int(parent) for parent, children in special["SameCutins"].items() for child in children}
    rows = []
    for code in sorted(set(models) | set(aliases) | set(aliases.values())):
        base = aliases.get(code, code)
        variants = models.get(base, {})
        meta = dict(db.get(code, db.get(base, {})))
        if code in special.get("LevelZeroMonsters", []):
            meta["value"] = 0
        if meta.get("attribute_bits") is not None:
            meta["attributes"] = [key for key, (_, bit, _) in ATTRIBUTES.items() if meta["attribute_bits"] & bit]
        rows.append(
            {
                "id": code,
                "model_id": base,
                **meta,
                "source": "native" if "native" in variants else "diy" if "diy" in variants else None,
                "variants": models.get(code, {}),
            }
        )
    return rows


def sound_group(label, traced):
    if label.startswith("SE_MONSTER_CUTIN_"):
        return "属性登场"
    if label.startswith("SE_SMN_"):
        return "召唤时间线"
    if label.startswith("SE_LAND_"):
        return "落场"
    if label.startswith(("SE_SUMMON_", "SE_EFF_SUMMON")):
        return "召唤与素材"
    if label.startswith("SE_EFF_COM_SUMMON_"):
        return "系列演出"
    if label in (
        "SE_CARD_DUALSUMMON",
        "SE_CARD_TOKEN_SUMMON",
        "SE_DUEL_SUMMON_COUNT_05",
        "SE_CARD_XYZ_IN",
        "SE_CARD_XYZ_OUT",
        "SE_CARD_XYZ_BREAK",
        "SE_EFF_FOOT_LANDING",
    ):
        return "相关事件"
    return "时间线直接引用" if label in traced else None


def sound_index(game, out, cues):
    traced = {c["label"].upper() for c in cues}
    folder = out / "assets/audio"
    folder.mkdir(parents=True, exist_ok=True)
    rows = []
    for p in sorted((game / INSTALL_ROOT / "MDPro3").glob("sound_assets_*.bundle")):
        label = p.stem.removeprefix("sound_assets_").upper()
        group = sound_group(label, traced)
        if not group:
            continue
        env = UnityPy.load(str(p))
        for obj in env.objects:
            if obj.type.name != "AudioClip":
                continue
            clip = obj.read()
            for sample, data in clip.samples.items():
                target = folder / (Path(sample).stem + ".wav")
                if data[:4] == b"RIFF" and data[8:12] == b"WAVE":
                    target.write_bytes(data)
                else:
                    subprocess.run(
                        ["ffmpeg", "-v", "error", "-y", "-i", "pipe:0", "-c:a", "pcm_s16le", str(target)],
                        input=data,
                        check=True,
                    )
                with wave.open(str(target)) as wav:
                    rows.append(
                        {
                            "label": clip.m_Name,
                            "group": group,
                            "seconds": round(wav.getnframes() / wav.getframerate(), 6),
                            "channels": wav.getnchannels(),
                            "sample_rate": wav.getframerate(),
                            "path": target.relative_to(out).as_posix(),
                            "source": p.relative_to(game).as_posix(),
                        }
                    )
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=Path("output/library"))
    a = parser.parse_args()
    game = a.game.resolve()
    out = a.out.resolve()
    if out in (ROOT, ROOT / "catalog", ROOT / "assets"):
        parser.error("请在技能目录以外或 output 下生成索引，以免覆盖随包数据。")
    if (
        not (game / "Data/SpecialCards.json").is_file()
        or not (game / INSTALL_ROOT / "MasterDuel/Built-in").is_dir()
    ):
        parser.error("找不到 Data/SpecialCards.json 或 Windows 资源目录，请指定 MDPro3 安装根目录。")
    if out.is_relative_to(game):
        parser.error("索引输出请选择独立素材目录。")
    cat = out / "catalog"
    cat.mkdir(parents=True, exist_ok=True)
    bundles, effects, cues = common_index(game)
    for file, rows in [("bundles", bundles), ("effects", effects), ("cues", cues)]:
        write_lines(cat / (file + ".jsonl"), rows)
    models = card_models(game)
    model_bundles, file_count = model_index(game, models)
    write_lines(cat / "model-bundles.jsonl", model_bundles)
    special = json.loads((game / "Data/SpecialCards.json").read_text(encoding="utf-8-sig"))
    cards = card_rows(game, models, special)
    sounds = sound_index(game, out, cues)
    write_lines(cat / "cards.jsonl", cards)
    write_lines(cat / "sounds.jsonl", sounds)
    attrs = {
        key: {
            "name": cn,
            "bit": bit,
            "prefab": f"SummonMonster_Bg{short}_S2",
            "timeline": f"SummonMonster_Bg{short}_S2_Timeline",
            "sound": f"SE_MONSTER_CUTIN_{key.upper()}",
            "background": f"assets/backgrounds/{key}.mp4",
        }
        for key, (cn, bit, short) in ATTRIBUTES.items()
    }
    movies = sorted(f.relative_to(game).as_posix() for f in (game / "Video/Art").glob("*.mp4"))
    labels = {s["label"].upper() for s in sounds}
    counts = {
        "common_bundles": len(bundles),
        "common_asset_paths": len(effects),
        "cue_rows": len(cues),
        "audio_clips": len(sounds),
        "native_cards": sum("native" in v for v in models.values()),
        "diy_cards": sum("diy" in v for v in models.values()),
        "dual_source_cards": sum(len(v) == 2 for v in models.values()),
        "direct_card_ids": len(models),
        "aliases": sum(len(v) for v in special["SameCutins"].values()),
        "catalog_card_ids": len(cards),
        "card_ids_with_model": sum(c["source"] is not None for c in cards),
        "mapped_without_installed_model": [c["id"] for c in cards if c["source"] is None],
        "model_files": file_count,
        "unique_model_bundles": len(model_bundles),
        "model_sources_without_prefab": sum(not v["prefabs"] for vs in models.values() for v in vs.values()),
    }
    data = {
        "format_version": 1,
        "platform": "StandaloneWindows64",
        "attributes": attrs,
        "families": FAMILIES,
        "counts": counts,
        "video_art_separate": movies,
        "unresolved_cue_labels": sorted({c["label"] for c in cues if c["label"].upper() not in labels}),
        "effect_type_counts": dict(Counter(e["type"] for e in effects)),
    }
    (cat / "index.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf8")
    print(json.dumps(counts, ensure_ascii=False))


if __name__ == "__main__":
    main()
