"""重放《月下会合》的单次暖光。只调用公开 CLI，输出到新目录。"""
import argparse
from hashlib import sha256
from pathlib import Path
import shutil
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from verify_cli_cost import Calls, compact, read


FPS = 24
FIRST, PEAK, LAST = 109, 121, 132
EAR = [414, 417]  # 三个关键时刻都在同一绘片内部


def plan(calls, source, *outputs, **options):
    data = compact(dict(source=source, **options)).encode()
    return calls.call('scene-plan', '-', *outputs, stdin=data)


def sample(calls, source, frame, sheet):
    pick = dict(frame=frame, pixels=[1280, 720], points=[EAR], hit=True, impact=True)
    result = plan(calls, source, '--sheet', sheet, focus=dict(pick=pick))
    point, = result['focus']['samples']
    actor, = point['candidates']
    return actor, point['rgba']


def fork(calls, actor):
    # 该幕从片段起点以原速播放，其他入点、变速或循环要重查片段时间。
    assert actor['clip'] == 'listen' and actor['time'] == actor['local'] / FPS
    start = PEAK - actor['local']
    keys = [dict(at=(FIRST - start) / FPS, curve='smooth'),
            dict(at=actor['time'], add=[.1, .5, .108], curve='smooth'),
            dict(at=(LAST - start) / FPS)]
    track = dict(id='ember', owner='clip', clip=actor['clip'])
    light = dict(op='material-set', **track, value=dict(target='insideEars', keys=keys))
    name = dict(**actor['hit']['unnamed'], id='insideEars')
    action = dict(revision=actor['revision'], identify=[name], ops=[light])
    role = dict(shot=actor['shot'], actor=actor['actor'])
    edit = dict(**role, model=actor['model'], fork='reply', do=action)
    focus = dict(**role, frame=actor['local'])
    trial = plan(calls, 'film.scene.json', '--sheet', 'trial.png', edits=[edit], focus=focus)
    draft = plan(calls, 'film.scene.json', 'draft.scene.json', '--model', 'draft.json',
                 edits=[edit], focus=focus)
    assert draft['focus'] == trial['focus']
    return draft['focus'], track


def revise(calls, draft, track):
    value = dict(add=[.102, .407, .058], curve='smooth')
    op = dict(op='material-key', **track, at=draft['time'], value=value)
    focus = {key: draft[key] for key in ('shot', 'actor', 'frame')}
    edit = dict(shot=draft['shot'], actor=draft['actor'], model=draft['model'],
                resume='draft.json', do=dict(revision=draft['revision'], ops=[op]))
    saved = plan(calls, 'draft.scene.json', 'warm.scene.json', '--model', 'warm.json',
                 '--html', 'index.html', '--sheet', 'peak.png', edits=[edit], focus=focus)
    assert saved['revisions'][0]['commands'] == 1 and saved['models'] == 3


def check_only_peak(folder):
    draft = read(folder / 'draft.scene.json')
    result = read(folder / 'warm.scene.json')
    colors = []
    for film in (draft, result):
        model = next(m['model'] for m in film['models'] if m['id'] == 'reply')
        model.pop('revision')
        clip = next(c for c in model['animation']['clips'] if c['id'] == 'listen')
        light, = clip['materials']
        _, peak, _ = light['keys']
        colors.append(peak.pop('add'))
    assert colors[0] != colors[1] and draft == result
    # 去掉独用模型及其引用，整片应与原工程完全相同。
    original = read(folder / 'film.scene.json')
    extra = result['models'].pop()
    actor = result['shots'][1]['actors'][0]
    assert extra['id'] == actor['model'] == 'reply'
    actor['model'] = original['shots'][1]['actors'][0]['model']
    assert result == original


def verify(calls, original):
    folder = calls.folder
    check_only_peak(folder)
    colors = {}
    for frame in (PEAK, FIRST, LAST):
        actor, color = sample(calls, 'warm.scene.json', frame, f'{frame}.png')
        assert actor['hit']['target'] == 'insideEars'
        colors[frame] = color
    assert colors[FIRST] == colors[LAST] == original
    assert colors[PEAK][1] > original[1]
    assert (folder / 'peak.png').read_bytes() == (folder / f'{PEAK}.png').read_bytes()
    assert (folder / 'trial.png').read_bytes() != (folder / 'peak.png').read_bytes()
    history = folder / 'check.json'
    shutil.copyfile(folder / 'warm.json', history)
    for command, expected in [('undo', 'draft.json'), ('redo', 'warm.json')]:
        calls.call(command, history.name)
        state, target = read(history), read(folder / expected)
        assert all(state[key] == target[key] for key in target if key not in ('history', 'revision'))
    return colors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=Path('Studio/scene/film.scene.json'))
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--tokens', action='store_true', help='另用 tiktoken 实测 o200k_base')
    args = parser.parse_args()
    encoder = None
    if args.tokens:
        import tiktoken
        encoder = tiktoken.get_encoding('o200k_base')
    source = args.source.resolve(strict=True)
    args.out.mkdir(parents=True)
    shutil.copyfile(source, args.out / 'film.scene.json')
    calls = Calls(args.out, encoder)
    actor, original = sample(calls, 'film.scene.json', PEAK, 'before.png')
    draft, track = fork(calls, actor)
    revise(calls, draft, track)
    colors = verify(calls, original)
    report = dict(source=sha256(source.read_bytes()).hexdigest(),
                  result=sha256((args.out / 'warm.scene.json').read_bytes()).hexdigest(),
                  point=EAR, rgba=colors, cli=calls.result())
    if encoder:
        report['tokenizer'] = encoder.name
    (args.out / 'evidence.json').write_text(compact(report) + '\n', encoding='utf-8')
    print(compact({k: v for k, v in report['cli'].items() if k != 'steps'}))


if __name__ == '__main__':
    main()
