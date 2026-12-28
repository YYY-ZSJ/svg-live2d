"""从改作静稿重放四批制作，重开检查接触、撤销和重做。成片命令另见 README。"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess

HERE = Path(__file__).resolve().parent
CLI = HERE.parents[1] / 'cli.mjs'
FINAL = 'moon.svgrig.json'


def call(folder, *args):
    argv = [str(v) if isinstance(v, (Path, str)) else json.dumps(v, separators=(',', ':')) for v in args]
    result = subprocess.check_output(['node', CLI, *argv], cwd=folder)
    return json.loads(result)


def build(folder, beats):
    shutil.copyfile(HERE / 'night2.svg', folder / 'night2.svg')
    source = 'night2.svg'
    for original, short, target, outputs in [
        ('first', 'beats', 'first.svgrig.json', ['--sheet', 'first.png']),
        ('gaze-shared', 'beats-gaze', 'gaze.svgrig.json', []),
        ('arc', 'beats-arc', 'arc.svgrig.json', ['--sheet', 'flight.png']),
        ('resolve2', 'beats-light', FINAL, ['--html', 'studio.html', '--sheet', 'afterglow.png']),
    ]:
        name = (short if beats else original) + '.json'
        result = call(folder, 'ai', source, 'do', HERE / name, '--out', target, *outputs)
        print(name, result['keys']['count'], '键')
        source = target
    call(folder, 'pack', FINAL, 'player.html', 'release')


def proof(folder, name, frames, audit, **options):
    request = dict(times=[round(f / 30, 6) for f in frames], **options)
    report = name + '.json'
    call(folder, 'ai', FINAL, 'see', request, '--audit', dict(tolerance=.05, **audit),
         '--sheet', name + '.png', '--report', report)
    result = json.loads((folder / report).read_bytes())['details']
    count = sum(len(c['points']) for c in audit['contacts'])
    rows = result['frames']
    assert result['passed'] and all(len(row['contacts']) == count for row in rows)
    error = max(contact['error'] for row in rows for contact in row['contacts'])
    assert error <= result['tolerance']
    return dict(samples=len(rows), contacts=count, maxError=error)


def check_history(folder):
    copy = 'history.svgrig.json'
    shutil.copyfile(folder / FINAL, folder / copy)
    for op, target in [('undo', 'arc.svgrig.json'), ('redo', FINAL)]:
        call(folder, op, copy)
        state = json.loads((folder / copy).read_bytes())
        expected = json.loads((folder / target).read_bytes())
        for data in (state, expected):
            data.pop('revision')
            data.pop('history')
        assert state == expected, op


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--beats', action='store_true', help='以帧号、共享时刻和可编辑曲线重放')
    parser.add_argument('--compare', type=Path, help='与另一版完整重放的输出目录核对首稿与终稿')
    options = parser.parse_args()
    folder = options.out
    folder.mkdir(parents=True)
    build(folder, options.beats)
    if options.compare:
        for name in ('first.svgrig.json', FINAL):
            subprocess.run(['node', HERE / 'compare.mjs', options.compare / name, folder / name], check=True)
    grips = [dict(id='grip' + side, a=dict(target='hold' + side, space='svg'),
                  b=dict(target='bindingArt', space='svg'), points=[point])
             for side, point in [('L', [159, 588]), ('R', [571, 568])]]
    grips.append(dict(id='talon', a=dict(target='branchGrip', space='svg'), b=dict(world=True),
                      points=[[270, 916], [303, 918], [398, 923], [435, 917]]))
    heel = dict(id='heel', a=dict(target='lampArt', space='svg'), b=dict(target='beakArt', space='svg'),
                points=[[358, 522, 362, 484], [372, 522, 376, 484]])
    full = proof(folder, 'storyboard', [8, 38, 57, 83, 112, 157, 184, 232], dict(fps=60, contacts=grips))
    landing = proof(folder, 'landing', [144, 151, 157, 160, 166, 167],
                    {'from': 4.8, 'to': 5.566667, 'fps': 120, 'contacts': [heel]}, region=[279, 365, 180, 189])
    check_history(folder)
    print(json.dumps(dict(sha256=sha256((folder / FINAL).read_bytes()).hexdigest(),
                          full=full, landing=landing, history=True)))


if __name__ == '__main__':
    main()
