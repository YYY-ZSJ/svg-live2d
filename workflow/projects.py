"""项目定位、初建与保留旧版的派生。"""
from pathlib import Path
import shutil

from .cache import read_json, save_json

DEFAULT = Path('作品')
OUTPUT = '03_动画/预览'


def locate(folder):
    parent = Path(folder).resolve() if folder else DEFAULT.resolve()
    path = parent if parent.is_file() else parent / "project.json"
    if not path.is_file():
        raise ValueError("未找到 project.json，可用 create --project 目录 --source 文件 建立项目")
    data = read_json(path)
    version = path.parent / f"V{int(data['version'])}"
    if version.is_symlink() or not version.is_dir():
        raise ValueError(f"找不到 {version}")
    return path, data, version


def local(root, relative):
    path = (root / relative).resolve()
    if not path.is_relative_to(root.resolve()):
        raise ValueError("仅限当前工程内的文件")
    return path


def create(folder, source):
    if not folder or not source or not source.is_file():
        raise ValueError("新建需给出 --project 目录 及 --source 文件")
    folder = folder.resolve()
    if (folder / 'project.json').exists() or (folder / 'V1').exists():
        raise ValueError("已有工程，未覆盖")
    kind = source.name.lower()
    if kind.endswith(".svgrig.json"):
        key, sub = "rig", "03_动画/工程"
    elif kind.endswith(".svg"):
        key, sub = "svg", "02_分层SVG"
    elif source.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp"):
        key, sub = "reference", "00_原图"
    else:
        raise ValueError("支持原画、纯 SVG 或 .svgrig.json")
    version = folder / "V1"
    for name in ("00_原图", "01_拆分参考", "02_分层SVG", "03_动画/工程"):
        (version / name).mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, version / sub / source.name)
    save_json(folder / 'project.json', dict(name=folder.name, profile='studio', version=1,
              published=0, paths={key: f"{sub}/{source.name}"}))


def studio_source(version, data):
    for key, pattern in (("rig", "03_动画/工程/*.svgrig.json"), ("svg", "02_分层SVG/*.svg")):
        if key in data["paths"]:
            file = local(version, data["paths"][key])
            if not file.is_file():
                raise ValueError(f"索引中的文件缺失 {file.name}")
            return file
        found = list(version.glob(pattern))
        if len(found) > 1:
            raise ValueError(f"请在 project.json 的 paths.{key} 指定主文件")
        if found:
            return found[0]


def fork(path, data, src):
    if data['version'] != data['published']:
        raise ValueError('已有可编辑草稿，直接在当前版工作')
    number = data['version'] + 1
    while (path.parent / f'V{number}').exists():
        number += 1
    dst = path.parent / f'V{number}'
    shutil.copytree(src, dst, ignore=shutil.ignore_patterns('__pycache__'))
    previous = path.parent/'记录'/(src.name+'.json')
    if previous.is_file():
        save_json(path.parent/'.build'/dst.name/'state.json', read_json(previous))
    save_json(path, dict(data, previous=data['version'], version=number))
    return dst
