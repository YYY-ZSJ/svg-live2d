"""用本地 CC0 原稿重放六批操作，并在副本中核验撤销重做。"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
STUDIO = HERE.parents[1]
SOURCE = '92ab3f5facfc673fac710af19fce4613b31606efaca8bc47b8c72077c6bd0d6c'
FINAL = 'star.svgrig.json'
BATCHES = ('night', 'cut', 'mask', 'rig', 'gesture', 'repair')


def call(folder, *args, meter=False):
    command = ['node', STUDIO / 'cli.mjs']
    if meter:
        recipe = ['--recipe'] if args[2:3] == ('do',) else []
        command = [sys.executable, STUDIO / 'verify_cli_cost.py', '--tokens', *recipe, 'meter']
    argv = [json.dumps(a, separators=(',', ':')) if isinstance(a, dict) else str(a) for a in args]
    return json.loads(subprocess.check_output([*command, *argv], cwd=folder))


def make(source, folder, meter):
    for name in BATCHES:
        final = name == 'repair'
        target = FINAL if final else name + '.svgrig.json'
        outputs = ['--html', 'studio.html', '--player', 'player.html', '--sheet', 'repair.png'] if final else []
        call(folder, 'ai', source, 'do', HERE / (name + '.json'), '--out', target,
             '--brief', *outputs, meter=meter)
        source = target


def check_history(folder, meter):
    def model(name):
        data = json.loads((folder / name).read_bytes())
        return {k: v for k, v in data.items() if k not in ('revision', 'history')}

    test = 'history.svgrig.json'
    shutil.copyfile(folder / FINAL, folder / test)
    for op, expected in [('undo', 'gesture.svgrig.json'), ('redo', FINAL)]:
        call(folder, op, test, meter=meter)
        if model(test) != model(expected):
            raise ValueError(f'{op} 后的工程内容与 {expected} 不符')


def review(folder, meter):
    feet = [
        dict(id='perch', a=dict(target='path3117', space='svg'), b=dict(world=True),
             points=[[303, 734], [343, 740], [377, 734]]),
        dict(id='lift', a=dict(target='path3119', space='svg'), b=dict(maxY=675),
             points=[[444.2, 694.36], [465.04, 701.76], [452, 699]])]
    grip = [dict(id='star', a=dict(target='path3085', space='svg'),
                 b=dict(target='meteor', space='svg'), points=[[609, 141], [655, 158]])]
    # 第 141 帧双眼全闭。眼底漏填时，1088 画幅只有 1072 像素产生可见差异，正确稿有 5727。
    closed = dict(ids=['goldMask'], pixels=[1088, 1088], minPixels=3000)
    sheets = [
        ('story', [0, 432], dict(contacts=feet),
         dict(times=[0, .92, 1.8, 2.2, 2.35, 3.8, 5.6, 7.2])),
        ('catch', [132, 324], dict(contacts=grip),
         dict(times=[2.2, 2.4, 3.1, 3.8, 5.1, 5.4], region=[452, -98, 408, 440])),
        ('eyes', [141, 141], dict(watch=closed),
         dict(times=[2.25, 2.35, 2.4, 3.8], region=[219, 140, 267, 211]))]
    for name, frames, checks, request in sheets:
        audit = dict(fps=60, frames=frames, tolerance=.05, **checks)
        reply = call(folder, 'ai', FINAL, 'see', request, '--audit', audit,
                     '--sheet', name + '.png', '--report', name + '.json', '--brief', meter=meter)
        result = reply['audit']
        if not result['passed'] or result['frames'] < frames[1] - frames[0] + 1:
            raise ValueError(f'请检查 {name}.json 和 {name}.png')
        print(name, result['frames'], '个时刻通过')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--out', required=True, type=Path)
    parser.add_argument('--meter', action='store_true', help='可选。另用本机 o200k_base 记录命令和配方')
    args = parser.parse_args()
    if sha256(args.source.read_bytes()).hexdigest() != SOURCE:
        parser.error('需要 README 指定的 Schade 原始 SVG，摘要不符，已停止')
    args.out.mkdir(parents=True)
    make(args.source.resolve(), args.out, args.meter)
    check_history(args.out, args.meter)
    review(args.out, args.meter)
    print(args.out / FINAL)
