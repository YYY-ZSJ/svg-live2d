"""重放原稿选区、第一版拒写、修复和撤销。只用 Studio 公共命令。"""
import argparse
from hashlib import sha256
from pathlib import Path
import shutil
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from verify_cli_cost import Calls, read, compact


def steps(calls):
    return {k: v for k, v in calls.result().items() if k != 'steps'}


def locate(calls, recipe):
    for region, expected in [([584, 395, 9, 5], [20, 21]), ([702, 345, 32, 9], [12, 13])]:
        query = dict(contours='path8518', region=region, nested=True)
        result = calls.call('ai', 'echo.json', 'find', query)
        assert expected in [p[:2] for p in result['pairs']]
    zones = [r['points'] for r in recipe['paint']]
    query = dict(ids=['path8518'], points=dict(regions=sum((p['regions'] for p in zones), [])))
    row, = calls.call('ai', 'echo.json', 'find', query)['items']
    assert not row['overlap']
    assert row['pointCounts'] == sum((p['counts'][0] for p in zones), [])


def replay(calls, plan, source, output):
    return calls.call('ai', source, 'do', plan, '--out', output, '--brief')


def shape(model):
    rig = model['rig'].copy()
    outlines = {}
    for form in rig.pop('outlines', []):
        keys, = form['keys']
        offsets = dict(zip(map(tuple, form['refs']), keys['value']['offsets'], strict=True))
        outlines[form['id']] = form['axes'], form['topology'], keys['at'], offsets
    return model['source'], model['animation'], model['pose'], model['view'], rig, outlines


def verify(calls):
    folder = calls.folder
    trial = read(HERE / 'brows-trial.json')
    error = calls.call('ai', 'echo.json', 'do', trial, '--out', 'blocked.json', '--brief', fail=True)
    assert error['at'] == 'expect[3].contours' and not (folder / 'blocked.json').exists()
    # 显式把失败样本留在单独的试验目录，用于检查首次越界与薄边。
    trial['expect'] = trial['expect'][:3]
    replay(calls, trial, 'echo.json', 'trial.json')
    repair = read(HERE / 'brows-repair.json')
    replay(calls, repair, 'trial.json', 'fixed.json')
    gaps = {}
    for rule in repair['expect'][3:]:
        query = {k: v for k, v in rule.items() if k != 'minGap'}
        before, after = [calls.call('ai', f, 'find', query) for f in ['trial.json', 'fixed.json']]
        assert min(r[1] for r in before['rows']) < rule['minGap']
        assert min(r[1] for r in after['rows']) > rule['minGap']
        gaps[rule['parameter']] = dict(before=before, after=after)
    assert shape(read(folder / 'brows.json')) == shape(read(folder / 'fixed.json'))
    history = folder / 'check.json'
    shutil.copyfile(folder / 'fixed.json', history)
    for action, filename in [('undo', 'trial'), ('undo', 'echo'), ('redo', 'trial'), ('redo', 'fixed')]:
        calls.call(action, history.name)
        assert shape(read(history)) == shape(read(folder / (filename+'.json')))
    return dict(refused=error, clearance=gaps)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('original', type=Path, help='prepare.mjs 生成的 echo.svgrig.json')
    parser.add_argument('destination', type=Path, help='新的试验目录')
    parser.add_argument('--tokens', action='store_true', help='额外使用 tiktoken 计量 o200k_base')
    args = parser.parse_args()
    encoder = None
    if args.tokens:
        import tiktoken
        encoder = tiktoken.get_encoding('o200k_base')
    digest = sha256(args.original.read_bytes()).hexdigest()
    folder = args.destination.resolve()
    folder.mkdir()
    shutil.copyfile(args.original, folder / 'echo.json')
    recipe = read(HERE / 'brows.json')
    lookup, write, audit = [Calls(folder, encoder) for _ in range(3)]
    locate(lookup, recipe)
    result = replay(write, recipe, 'echo.json', 'brows.json')
    assert result['verified'] == 14
    report = dict(sha256=digest, locate=steps(lookup), write=steps(write), **verify(audit), audit=steps(audit))
    assert sha256(args.original.read_bytes()).hexdigest() == digest
    (folder / 'evidence.json').write_text(compact(report)+'\n', encoding='utf8')
    print(compact({k: v for k, v in report.items() if k not in ('clearance', 'refused')}))


if __name__ == '__main__':
    main()