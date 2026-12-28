"""只改左上眼睑的光向，撤销重开后对照一人、四人和三十人错相的 SVG 与批绘。"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import shutil
import sys

STUDIO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(STUDIO))
from observe import browser_for, sync_playwright
from test_batch_browser import verify
from verify_batch_edges import verify_edges
from verify_cli_cost import Calls, read

SOURCE = 'moon.svgrig.json'
FIRST = 'first.svgrig.json'
FINAL = 'final.svgrig.json'
VIEW = dict(region=[210, 261, 310, 192], times=[1.7, 6.89, 7.07, 7.19])


def edit(folder, cli):
    example = cli.call('ai', 'help', '--find', '渐变')['example']['ops'][0]
    query = dict(ids=['lidHighL', 'lidHighR'], detail=True)
    before = cli.call('ai', SOURCE, 'find', query)
    assert [row['declared']['fill'] for row in before['items']] == ['url(#lid)'] * 2
    cli.call('ai', SOURCE, 'see', VIEW, '--sheet', 'eyes.png', '--brief')
    start = dict(example, transform='rotate(75 .5 .5)')
    draft = dict(revision=before['revision'], ops=[start], **VIEW)
    assert cli.call('ai', SOURCE, 'do', draft, '--brief')['mode'] == 'preview'
    saved = cli.call('ai', SOURCE, 'do', draft, '--out', FIRST, '--sheet', 'first.png', '--brief')
    target = dict(op='gradient.set', id='lidTilt', type='linearGradient')
    # Self-reference must not alter the source, even on an in-place request.
    base = (folder/FIRST).read_bytes()
    broken = dict(revision=saved['revision'], ops=[dict(target, href='#lidTilt')])
    rejected = cli.call('ai', FIRST, 'do', broken, '--apply', '--brief', fail=True)
    assert rejected['at'] == 'ops[0]' and '循环' in rejected['error'] and (folder/FIRST).read_bytes() == base
    adjust = dict(revision=saved['revision'], ops=[dict(target, transform=example['transform'])], **VIEW)
    fixed = cli.call('ai', FIRST, 'do', adjust, '--out', FINAL, '--sheet', 'final.png', '--brief')
    assert fixed['commands'] == 1 and fixed['pixels'][0] == 0 and fixed['pixels'][2] > 0
    after = cli.call('ai', FINAL, 'find', query)
    assert [row['declared']['fill'] for row in after['items']] == ['url(#lidTilt)', 'url(#lid)']
    original, current = read(folder/SOURCE), read(folder/FINAL)
    for key in ['animation', 'rig']:
        assert original[key] == current[key]
    copy = 'history.svgrig.json'
    shutil.copyfile(folder/FINAL, folder/copy)
    for operation, expected in [('undo', FIRST), ('redo', FINAL)]:
        cli.call(operation, copy)
        actual, reference = read(folder/copy), read(folder/expected)
        for item in (actual, reference):
            item.pop('history')
            item.pop('revision')
        assert actual == reference
    return dict(first=saved['pixels'], fixed=fixed['pixels'], rejected=rejected, history=True)


def compare(folder, shots, hardware):
    with sync_playwright() as api, browser_for(api, hardware=hardware) as browser:
        page = browser.new_page(offline=True)
        adapter = page.evaluate("""()=>{
          const gl=document.createElement('canvas').getContext('webgl2');
          const ext=gl.getExtension('WEBGL_debug_renderer_info');
          return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
        }""")
        page.close()
        samples = []
        for count in [1, 4, 30]:
            if count == 30:
                size, steps = [1280, 720], [(dt, '') for dt in (0, .13, .27, .41)]
            else:
                frames = shots['shots'][str(count)]['frames']
                size = shots['size']
                steps = [((f - p) / shots['fps'], '') for p, f in zip([0] + frames, frames)]
            row = verify(browser, folder/'sdk/index.html', 'moon', count, folder, size, steps=steps)
            worst = row['worst']
            assert worst['mae'] < 2 and worst['strong'] < .02 and worst['alphaStrong'] < .01
            samples.append(row)
        edges = verify_edges(browser, folder/'sdk/index.html', shots['size'], 4, 60, 30)
    return dict(adapter=adapter, chrome=browser.version, samples=samples, edges=edges)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project', type=Path, help='replay.py 重放的 moon.svgrig.json')
    parser.add_argument('output', type=Path, help='新的输出目录')
    parser.add_argument('--tokens', action='store_true')
    parser.add_argument('--hardware', action='store_true')
    args = parser.parse_args()
    shots = read(STUDIO/'roadmap-evidence/batch-films.json')['films']['moon']
    if sha256(args.project.read_bytes()).hexdigest() != shots['sha256']:
        raise ValueError('原工程校验值不符，请使用《借一页月光》的重放工程')
    encoder = None
    if args.tokens:
        import tiktoken
        encoder = tiktoken.get_encoding('o200k_base')
    folder = args.output.resolve()
    folder.mkdir(parents=True)
    shutil.copyfile(args.project, folder/SOURCE)
    cli = Calls(folder, encoder)
    result = edit(folder, cli)
    cli.call('sdk', FINAL, 'sdk')
    result.update(cli=cli.result(), tokenizer=encoder.name if encoder else None,
                  sha256=sha256((folder/FINAL).read_bytes()).hexdigest())
    result.update(compare(folder, shots, args.hardware))
    (folder/'result.json').write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n', encoding='utf8')


if __name__ == '__main__':
    main()
