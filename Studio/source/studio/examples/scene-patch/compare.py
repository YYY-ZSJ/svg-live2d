"""按 scene-plan 建议重出小样区间，用旧包和补片独立重建修订整片。"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import shutil
import sys

from check import read_package, sample
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from verify_cli_cost import Calls


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('before', type=Path)
    parser.add_argument('after', type=Path)
    parser.add_argument('out', type=Path)
    parser.add_argument('--tokens', action='store_true')
    args = parser.parse_args()
    encoder = None
    if args.tokens:
        import tiktoken
        encoder = tiktoken.get_encoding('o200k_base')
    dst = args.out
    dst.mkdir(parents=True)
    shutil.copyfile(args.before, dst/'before.json')
    shutil.copyfile(args.after, dst/'after.json')
    cli = Calls(dst, encoder)
    result = cli.call('scene-plan', 'after.json', '--patch', 'before.json')
    patch, count, fps = result['patch'], result['frames'], result['fps']
    if patch.get('replace'):
        raise ValueError('切点或交付尺寸有变化，请按建议替换整片')

    def render(name, source, start, end):
        cli.call('scene-render', source+'.json', name+'.zip', '--keep-background', '--supersample', 2,
                 '--start', start, '--end', end)
        return read_package(dst/(name+'.zip'), start, end, fps, (result['width'], result['height']))

    before = render('original', 'before', 0, count)
    after = render('reference', 'after', 0, count)
    assembled = before.copy()
    parts = []
    for index, span in enumerate(patch['ranges']):
        a, b = span['start'], span['end']
        assert span['samples'] == [sample(frame, fps) for frame in (a, b)]
        name = 'patch-'+str(index)
        assembled[a:b] = render(name, 'after', a, b)
        parts.append(name+'.zip')
    assert assembled == after
    if not parts:
        raise ValueError('本对照需有局部返修的两版小样')
    joined = cli.call('scene-render', 'after.json', 'joined.zip', '--splice', 'before.json', 'original.zip', *parts)
    assert read_package(dst/'joined.zip', 0, count, fps, (result['width'], result['height'])) == after
    assert (dst/'joined.zip').read_bytes() == (dst/'reference.zip').read_bytes()
    assert joined['sha256'] == sha256((dst/'reference.zip').read_bytes()).hexdigest()
    changes = {}
    for channel, name in enumerate(['png', 'pcm', 'subtitle']):
        changed = [i for i in range(count) if before[i][channel] != after[i][channel]]
        spans = patch['audio' if name=='pcm' else 'video']
        assert all(any(a <= i < b for a, b in spans) for i in changed)
        changes[name] = changed
    report = {'frames': count, 'stereoSamples': sum(len(r[1])//4 for r in after),
              'patch': patch, 'changed': changes, 'joinedSHA256': joined['sha256'], 'cli': cli.result()}
    if encoder:
        report['tokenizer'] = encoder.name
    (dst/'proof.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', encoding='utf8')
    print(json.dumps({k: v for k, v in report.items() if k!='cli'}))


if __name__ == '__main__':
    main()
