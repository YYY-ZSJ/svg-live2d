"""通过 Studio CLI 独立输出旧片、修订整片和六段切片，并验证局部替换。"""
import argparse
import json
from pathlib import Path
import subprocess
import sys

from check import CUTS, check

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from verify_cli_cost import Calls, compact


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--tokens', action='store_true', help='另用 tiktoken 实测 o200k_base')
    args = parser.parse_args()
    encoder = None
    if args.tokens:
        import tiktoken
        encoder = tiktoken.get_encoding('o200k_base')
    args.out.mkdir(parents=True)
    subprocess.run(['node', HERE / 'fixture.mjs', 'first.scene.json'], cwd=args.out, check=True)
    calls = Calls(args.out, encoder)
    plan = calls.call('scene-plan', '-', 'revised.scene.json', '--patch', 'first.scene.json',
                      stdin=(HERE / 'revise.json').read_bytes())
    segment, = plan['patch']['ranges']
    assert [segment['start'], segment['end']] == [11, 19]

    def render(name, revised, *flags):
        film = 'revised.scene.json' if revised else 'first.scene.json'
        calls.call('scene-render', film, name + '.zip', '--keep-background', '--supersample', 2, *flags)

    render('old', False)
    render('full', True)
    for name, first, end in CUTS:
        render(name, segment['start'] <= first < segment['end'], '--start', first, '--end', end)
    report = check(args.out)
    report['patch'] = plan['patch']
    report['cli'] = calls.result()
    if encoder:
        report['tokenizer'] = encoder.name
    (args.out / 'evidence.json').write_text(compact(report) + '\n', encoding='utf8', newline='\n')
    print(json.dumps({k: v for k, v in report['cli'].items() if k != 'steps'}))


if __name__ == '__main__':
    main()
