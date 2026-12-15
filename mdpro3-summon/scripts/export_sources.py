"""按系列或卡号导出本地原始资源及其 CAB 依赖，保留安装目录中的相对路径。"""

import argparse
import zipfile
from collections import defaultdict
from pathlib import Path
from tempfile import NamedTemporaryFile

from lookup import add_library, rows


def sources(args):
    shared = rows("bundles", args.library)
    components = rows("model-bundles", args.library) if args.card else []
    files = {}
    providers = defaultdict(list)
    for item in shared + components:
        for name in item.get("paths") or [item["path"]]:
            files[name] = item
            for cab in item["cab"]:
                providers[cab].append(name)
    if args.card:
        cards = {c["id"]: c for c in rows("cards", args.library)}
        card = cards.get(args.card)
        if not card:
            raise ValueError(f"未收录的卡号 {args.card}")
        model = cards[card["model_id"]]
        if not model["variants"]:
            raise ValueError(f"卡号 {args.card} 对应 {model['id']}，此安装未找到其专属登场资源。")
        variant = args.variant or card["source"]
        data = model["variants"].get(variant)
        if not data:
            raise ValueError(f"卡号 {args.card} 没有 {variant} 版本")
        selected = {data["path"] + "/" + n for n in data["files"]} if variant == "native" else {data["path"]}
    elif args.family:
        effects = [e for e in rows("effects", args.library) if e["family"] == args.family]
        if not effects:
            raise ValueError("系列名称请参照 catalog/index.json 的 families")
        selected = {path for e in effects for path in e["bundles"]}
    else:
        selected = {b["path"] for b in shared}
    provided = {cab for name in selected for cab in files[name]["cab"]}
    queue = list(selected)
    while queue:
        name = queue.pop()
        for dep in files[name]["depends"]:
            if dep in provided:
                continue
            options = providers.get(dep)
            if not options:
                raise ValueError(f"{name} 缺少依赖 {dep}")
            chosen = min(options, key=lambda s: (Path(s).parent != Path(name).parent, "/Built-in/" not in s, s))
            selected.add(chosen)
            queue.append(chosen)
            provided.update(files[chosen]["cab"])
    return sorted(selected), files


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--game", type=Path, required=True)
    p.add_argument("--out", type=Path, required=True)
    select = p.add_mutually_exclusive_group(required=True)
    select.add_argument("--card", type=int)
    select.add_argument("--family")
    select.add_argument("--all-common", action="store_true")
    p.add_argument("--variant", choices=["native", "diy"])
    add_library(p)
    a = p.parse_args()
    root = a.game.resolve()
    out = a.out.resolve()
    if out.is_relative_to(root):
        p.error("输出请选择安装目录以外的 ZIP 文件。")
    if out.suffix.lower() != ".zip":
        p.error("输出请使用 .zip 扩展名。")
    if a.variant and not a.card:
        p.error("--variant 需配合 --card 使用。")
    try:
        selected, records = sources(a)
    except (OSError, KeyError, ValueError) as exc:
        p.error(str(exc))
    out.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=out.parent, suffix=".zip", delete=False) as f:
        temp = Path(f.name)
    try:
        with zipfile.ZipFile(temp, "w", zipfile.ZIP_DEFLATED, compresslevel=3) as z:
            for name in selected:
                source = (root / name).resolve()
                if (
                    not source.is_relative_to(root)
                    or not source.is_file()
                    or source.stat().st_size != records[name]["bytes"]
                ):
                    p.error(f"当前安装与收录版本不符，请先刷新索引并用 --library 指定新目录。{name}")
                z.write(source, name)
        temp.replace(out)
    finally:
        temp.unlink(missing_ok=True)
    print(f"{len(selected)} 个资源文件 → {out}")


if __name__ == "__main__":
    main()
