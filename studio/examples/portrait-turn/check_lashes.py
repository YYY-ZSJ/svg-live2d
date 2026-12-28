"""从《纸蝶》首片发现压扁的睫线，试错后重开短配方生成的工程。"""
import argparse
from copy import deepcopy
import json
from pathlib import Path
import shutil

from replay import Calls, FINAL, history, read


def inspect(cli):
    found = cli.call('ai', 'help', '--find', '闭眼断线+轮廓补间+成组新建')
    plan = found['samples']['audit lid']['example']
    original = 'performance.svgrig.json'
    before = cli.call('ai', original, 'see', '--audit', plan, '--report', 'before.json', '--brief')['audit']
    assert not before['passed']
    issue = cli.call('ai', 'before.json', 'issues', dict(id='upperL', code='lid-thin', at='peak'))
    assert issue['time'] == 406/60
    return original, plan, issue['time']


def check(folder, cli):
    original, plan, instant = inspect(cli)
    base = (folder/original).read_bytes()
    edit = read(folder/'lashes.json')
    # Intentionally omit the replacement. The original must survive even --apply.
    broken = deepcopy(edit)
    broken['forms'][1]['keys'] = [[0, {'opacity': 0}], [1, {'opacity': 0}]]
    fail = cli.call('ai', original, 'do', broken, '--apply', '--audit', plan, '--brief',
                    '--report', 'gap.json', fail=True)
    assert any(item['code'] == 'lid-gap' for item in fail['audit']['first'])
    assert (folder/original).read_bytes() == base and not (folder/(original+'.bak')).exists()
    cli.call('ai', original, 'do', 'lashes.json', '--brief')
    edit.update(times=[round(instant + i/60, 6) for i in range(-2, 2)], region=[188, 208, 143, 62])
    request = json.dumps(edit, separators=(',', ':')).encode()
    reply = cli.call('ai', original, 'do', '-', '--audit', plan, '--sheet', 'handoff.png',
                     '--out', FINAL, '--report', 'after.json', '--brief', stdin=request)
    assert reply['audit']['passed'] and reply['commands'] == 18
    peak = cli.call('ai', 'after.json', 'issues', dict(kind='watch', id='upperL', at='peak'))
    assert peak['items'][0]['lid']['coverage'] >= plan['watch']['lid']['visible']
    assert (folder/original).read_bytes() == base
    history(folder, cli)
    return dict(peakFrame=round(instant*60), samples=reply['audit']['frames'], failedWriteBlocked=True,
                gap=fail['audit']['findings'], after=reply['audit']['findings'], undoRedo=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('replay', type=Path, help='replay.py 已生成的目录')
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--tokens', action='store_true')
    args = parser.parse_args()
    encoder = None
    if args.tokens:
        import tiktoken
        encoder = tiktoken.get_encoding('o200k_base')
    folder = args.out.resolve()
    folder.mkdir(parents=True)
    for name in ('performance.svgrig.json', 'lashes.json'):
        shutil.copyfile(args.replay/name, folder/name)
    cli = Calls(folder, encoder)
    result = check(folder, cli)
    assert read(folder/FINAL) == read(args.replay/FINAL)
    result['cli'] = cli.result()
    if encoder:
        result['tokenizer'] = encoder.name
    (folder/'result.json').write_text(json.dumps(result, indent=2)+'\n', encoding='utf8')
    print(json.dumps({k: v for k, v in result.items() if k != 'cli'}))


if __name__ == '__main__':
    main()
