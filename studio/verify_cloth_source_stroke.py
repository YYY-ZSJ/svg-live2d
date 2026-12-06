"""Check source-neutral fidelity, supported and rejected stroke cases on the authored garment."""
import argparse
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

from cloth_reference import fixture, rule, write_report
from observe import browser_for
from test_cloth_exposure import player
from test_cloth_patterned import ROOT
from test_cloth_transfer import read
from test_creation_chain import capture, native_frame, dispatch
from test_export_media import difference


def verify(browser, work):
    case = read(ROOT/'freeze.json')['cases']['button']
    def open_garment(missing):
        model = fixture(work, 'button', missing, case=case, asset_root=ROOT, damaged_paths=ROOT/'damaged-paths.json')
        return player(browser, work, 'damaged' if missing else 'complete', model, 'editor'), model

    intact, model = open_garment(False)
    views = [{'id':'whole', 'view':model['view'], 'width':453, 'height':1218}]
    for name, contact in read(ROOT/'freeze.json')['cases'].items():
        views.append({'id':name, 'view':contact['view'], 'width':contact['pixels'], 'height':contact['pixels']})
    neutral = {}
    for view in views:
        _, current = capture(intact, work/(view['id']+'.zip'), view, [0])
        neutral[view['id']] = difference(native_frame(browser, ROOT/'source.svg', view), current[0])
        assert neutral[view['id']]['max'] == 0, neutral
    intact.close()

    page, _ = open_garment(True)
    query = {**rule('button','material-contour',case), 'times':[0,1,2]}
    guards = {}
    for style, value in [('stroke-dasharray','2 1'), ('vector-effect','non-scaling-stroke')]:
        dispatch(page, {'op':'style','id':case['material'],'name':style,'value':value})
        before = page.evaluate('studio.source()')
        result = page.evaluate('r=>studio.exposure(r)', query)
        assert result['proposal'] is None and '描边' in result['withheld']
        assert before == page.evaluate('studio.source()')
        guards[style] = result['withheld']
        dispatch(page, {'op':'undo'})
    eligible = page.evaluate('r=>studio.exposure(r)', query)
    assert eligible['proposal']['evidence']['changedStrokeCells'] > 0
    page.close()
    return {'neutralSourceVsStudio':neutral, 'unsupported':guards, 'eligibleAfterUndo':eligible['proposal']['evidence']}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as directory, sync_playwright() as api, browser_for(api) as browser:
        data = verify(browser, Path(directory))
    write_report(args.output,data)
    print(data)
