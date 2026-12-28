"""对发行样例逐项导出并调用官方 Spine Core 读取器，保留原始测量值。"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

from export_media import export

HERE = Path(__file__).resolve().parent
EXAMPLES = HERE / 'examples'


def verify(folder, assets):
    folder.mkdir(parents=True, exist_ok=False)
    projects = json.loads((EXAMPLES / 'creator-release.json').read_text(encoding='utf8'))['projects']
    report = []
    for item in projects:
        source = EXAMPLES / item['project']
        width, height = json.loads(source.read_text(encoding='utf8'))['view'][2:]
        package = folder / (item['id'] + '.zip')
        settings = {'format': 'spine-rig', 'fps': 12, 'rasterizer': 'canvas',
                    'width' if width >= height else 'height': 640}
        export(source, package, settings)
        flags = ['--assets', str(assets)] if assets else ['--online']
        cmd = [sys.executable, str(HERE / 'test_spine_package_official.py'), *flags,
               '--project', str(source), str(package)]
        result = json.loads(subprocess.check_output(cmd, text=True))
        motion = result['maxAttachmentMotion']
        dynamic = item['id'] != 'tux'
        result['passedMotionCheck'] = (motion > .001) == dynamic
        report.append(result)
        (folder / 'results.json').write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding='utf8')
        print(item['id'], motion, flush=True)
    if not all(i['passedMotionCheck'] for i in report):
        raise RuntimeError('骨架运动与动静对照不符，见 results.json')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--assets', type=Path, help='包含固定版本 spine-core.tgz 的目录，省略时在线校验')
    args = parser.parse_args()
    verify(args.folder, args.assets)
