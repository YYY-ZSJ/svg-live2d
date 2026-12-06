"""Compare registered contacts of patterned costumes against each complete author's SVG."""
import argparse
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

from cloth_reference import EVIDENCE
from observe import browser_for
from test_cloth_transfer import read, study


ROOT = EVIDENCE / 'patterned-kimono'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--source', choices=('patterned-kimono','sobek-flower'), default='patterned-kimono')
    parser.add_argument('--current', action='store_true')
    args = parser.parse_args()
    output = args.output.resolve()
    root = EVIDENCE/args.source
    if args.current and output == (root/'first-run').resolve():
        parser.error('请为后续改动选择独立输出目录')
    results = {}
    with tempfile.TemporaryDirectory() as directory, sync_playwright() as api, browser_for(api) as browser:
        for name in read(root/'freeze.json')['cases']:
            target = output/name
            target.mkdir(exist_ok=True, parents=True)
            results[name] = study(browser, Path(directory), target, args.current, root=root, name=name, confirm_ui=True)
    print(results)
    if not all(results.values()):
        raise SystemExit('部分登记位置超过成品门槛，所有位置的实测均已保留。')
