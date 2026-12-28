"""从分层画稿重建《纸蝶》。保留首稿失败、修订与完整校样，影片另行导出。"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from verify_cli_cost import Calls

TAIL = {'from': 400/60, 'to': 8.8, 'fps': 60, 'tolerance': .12,
        'contacts': [{'id': 'tail', 'a': {'target': 'stud', 'point': [355, 65]},
                      'b': {'bone': 'paper', 'point': [0, 0]}}]}
FINAL = 'paper.svgrig.json'


def read(file):
    return json.loads(file.read_bytes())


def build(folder, cli):
    source = folder/'dusk.svg'
    source.write_bytes((HERE/'dusk.svg').read_bytes().replace(b'\r\n', b'\n'))
    if sha256(source.read_bytes()).hexdigest() != '83014eb38187a629afbe7c7309948b88664bdb4809088bc7428c0823448ea150':
        raise ValueError('原稿与本例不符。新的描边和落点需重新校准。')
    for name in ('first.json', 'fix.json'):
        shutil.copyfile(HERE/name, folder/name)
    subprocess.run(['node', HERE/'bind.mjs'], cwd=folder, check=True)
    previous = source.name
    for recipe, output in [('actor', 'actor'), ('first', 'first'), ('fix', 'second'),
                           ('wind', 'air'), ('pulse', 'performance'), ('lashes', 'paper')]:
        script = {'wind': 'breeze.py', 'lashes': 'lashes.py'}.get(recipe)
        if script:
            subprocess.run([sys.executable, '-B', '-X', 'utf8', HERE/script], cwd=folder, check=True)
        target = output+'.svgrig.json'
        result = cli.call('ai', previous, 'do', recipe+'.json', '--out', target, '--brief')
        print(recipe, result['commands'], '条编辑')
        previous = target
    cli.call('pack', FINAL, 'studio.html', 'editor')
    cli.call('pack', FINAL, 'player.html', 'release')


def history(folder, cli):
    copy = 'history.svgrig.json'
    shutil.copyfile(folder/FINAL, folder/copy)
    for command, target in [('undo', 'performance.svgrig.json'), ('redo', FINAL)]:
        cli.call(command, copy)
        actual, expected = read(folder/copy), read(folder/target)
        for model in (actual, expected):
            model.pop('history')
            model.pop('revision')
        assert actual == expected, command


def review(folder, cli):
    story = {'times': [0, .84, 1.75, 3, 4.15, 4.84, 6.82, 7.78]}
    full = cli.call('ai', FINAL, 'see', story, '--audit', {'fps': 60}, '--report', 'full.json',
                    '--sheet', 'storyboard.png', '--brief')['audit']
    assert full['passed'] and full['frames'] >= 529
    detail = {'times': [6.766667, 7.8, 8.45], 'region': [300, 22, 99, 91]}
    samples = {}
    for name, project in [('before', 'first.svgrig.json'), ('landing', FINAL)]:
        report = name+'.json'
        cli.call('ai', project, 'see', detail, '--audit', TAIL, '--report', report, '--sheet', name+'.png', '--brief')
        result = read(folder/report)['details']
        frames = result['frames']
        assert result['passed'] == (name == 'landing') and len(frames) >= 129
        peak = max(row['contacts'][0]['error'] for row in frames)
        samples[name] = {'samples': len(frames), 'maxError': peak}
    assert samples['before']['maxError'] > 11 and samples['landing']['maxError'] <= TAIL['tolerance']
    cli.call('ai', FINAL, 'see', {'times': [4.5, 4.8, 4.9, 5.035], 'region': [194, 210, 272, 137]},
             '--sheet', 'breath.png', '--brief')
    eyes = {'times': [round(f/60, 6) for f in range(400, 408)], 'region': [188, 208, 143, 62]}
    for sheet, project in [('eyes-before.png', 'performance.svgrig.json'), ('eyes.png', FINAL)]:
        cli.call('ai', project, 'see', eyes, '--sheet', sheet, '--brief')
    return {'full': full, **samples}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--tokens', action='store_true', help='用本机 tiktoken 统计命令和回执')
    parser.add_argument('--build-only', action='store_true', help='只构建、重开和撤销重做，省略浏览器校样')
    args = parser.parse_args()
    encoder = None
    if args.tokens:
        import tiktoken
        encoder = tiktoken.get_encoding('o200k_base')
    folder = args.out.resolve()
    folder.mkdir(parents=True)
    cli = Calls(folder, encoder)
    build(folder, cli)
    history(folder, cli)
    evidence = {} if args.build_only else review(folder, cli)
    evidence.update(sha256=sha256((folder/FINAL).read_bytes()).hexdigest(), history=True, cli=cli.result())
    if encoder:
        evidence['tokenizer'] = encoder.name
    (folder/'proof.json').write_text(json.dumps(evidence, ensure_ascii=False, indent=2)+'\n', encoding='utf8')
    print(json.dumps({k: v for k, v in evidence.items() if k != 'cli'}))


if __name__ == '__main__':
    main()
