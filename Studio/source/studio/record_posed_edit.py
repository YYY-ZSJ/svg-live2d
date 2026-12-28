"""Capture the same posed source endpoint with the old and current offline editors."""
import argparse
import hashlib
import json
import math
import subprocess
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import browser_for, open_page
from test_posed_path_handle import CASES, HERE, INSTALL, PAINTED, marker


BASE = 'effb5ab6cb0cbb5345a9b3befc29fac1f6a8aa4e'


def browser_frame(browser, cli, work, source, target, version):
    html = work/(source.stem+'-'+version+'.html')
    subprocess.run(['node', str(cli), 'pack', str(source), str(html), 'editor'],
                   check=True, stdout=subprocess.DEVNULL)
    page = open_page(browser, html, (1480, 900), False)
    info = page.evaluate(INSTALL, target)
    page.locator('#editMode').click()
    native = page.evaluate(PAINTED, [target, info['p']])
    actual = marker(page)
    return page, {'point': info['index'], 'paintedCssPx': native, 'handleCssPx': actual,
                  'errorCssPx': math.dist(actual, native)}


def record(dest):
    dest.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
        work = Path(tmp)
        archive = work/'old.zip'
        # Package the complete baseline browser/runtime modules, independently of the working tree.
        subprocess.run(['git', 'archive', '-o', str(archive), BASE, '--', ':(glob)studio/**/*.mjs',
                        'studio/shell.html', 'studio/studio.css'], cwd=HERE.parent, check=True)
        with zipfile.ZipFile(archive) as z:
            z.extractall(work)
        report = {'baseline': BASE, 'viewportCssPx': [1480, 900], 'chrome': browser.version, 'time': .375, 'cases': {}}
        for name, target, _ in CASES:
            source = HERE/'examples'/'creation-evidence'/(name+'.svgrig.json')
            old, before = browser_frame(browser, work/'studio'/'cli.mjs', work, source, target, 'before')
            new, after = browser_frame(browser, HERE/'cli.mjs', work, source, target, 'after')
            if math.dist(before['paintedCssPx'], after['paintedCssPx']) > .05:
                raise RuntimeError('Source landmark or camera changed between editors')
            x, y = after['paintedCssPx']
            # Equal crops include the true endpoint and the old, displaced handle.
            clip = {'x': max(0, min(1480-230, round(x)-115)), 'y': max(0, min(900-180, round(y)-90)),
                    'width': 230, 'height': 180}
            for page, version in [(old, 'before'), (new, 'after')]:
                page.screenshot(path=dest/(name+'-'+version+'.png'), clip=clip)
                page.close()
            report['cases'][name] = {'target': target, 'projectSha256': hashlib.sha256(source.read_bytes()).hexdigest(),
                                     'cropCssPx': clip, 'before': before, 'after': after}
        (dest/'peaks.json').write_text(json.dumps(report, indent=2, ensure_ascii=False)+'\n', encoding='utf8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    record(parser.parse_args().directory)
