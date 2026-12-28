"""Replay the complete artwork with its existing fill, one extracted shade, and the whole shade."""
import argparse
import json
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

from observe import browser_for, pack
from paired_paint_playback import comparison_image
from score_hair_continuations import write_json
from test_compound_paint import SOURCE, STUDY, download, render_track
from test_continuation_play import editor, error_for, exec_cmd, rig
from test_export_media import difference, screenshot_surface, truth_page

QUERY = {'contour':'path618', 'surfaceOwner':'path612', 'pixelSize':864}
SPLIT = STUDY/'compound'/'after.svgrig.json'


def edit(browser, work, out):
    pg = editor(browser, work, SOURCE, 'author')
    original, bindings = pg.evaluate('studio.source()'), rig(pg)
    result = pg.evaluate('q=>studio.sourceStroke(q)', QUERY)
    result.pop('overlay')
    cmd = result.pop('command')
    assert len(result['rows']) == 18 and result['rest']['peak'] == 0
    assert result['rows'][12]['visible'] == 39860
    pg.locator('summary').filter(has_text='检查复合路径的填色和孔洞').click()
    field = lambda k: pg.locator(f'[data-contour-{k}]')
    for k, arg in [('id','contour'), ('owner','surfaceOwner'), ('size','pixelSize')]:
        field(k).fill(str(QUERY[arg]))
    field('group').click()
    pg.wait_for_function("!document.querySelector('[data-contour-apply]').disabled")
    assert field('report').locator('option').count() == 18
    field('view').screenshot(path=out/'contribution.png')
    field('preview').click()
    assert '草案预览' in pg.locator('#msg').inner_text()
    assert rig(pg) == bindings
    field('cancel').click()
    assert pg.evaluate('studio.source()') == original
    field('apply').click()
    after = rig(pg)
    assert after['meshLinks'] == bindings['meshLinks']+[cmd['value']]
    assert pg.evaluate('studio.source()') == original
    pg.locator('#undo').click()
    assert rig(pg) == bindings and '冲突' in error_for(pg, cmd)
    pg.locator('#redo').click()
    project = out/'group.svgrig.json'
    download(pg, project)
    field('unlink').click()
    assert rig(pg) == bindings
    pg.locator('#undo').click()
    assert rig(pg) == after
    pg.close()
    reopened = editor(browser, work, project, 'reopened')
    assert rig(reopened) == after and reopened.evaluate('studio.source()') == original
    exec_cmd(reopened, {'op':'style', 'id':QUERY['contour'], 'name':'fill', 'value':'#72394b'})
    amended = work/'color.json'
    download(reopened, amended)
    reopened.close()
    return project, amended, result


def verify(browser, work, out):
    project, amended, report = edit(browser, work, out)
    print('checked editor and reopen', report['total'], flush=True)
    summary = {'query':QUERY, 'surfaceCheck':report, 'editorPreviewUndoRedoUnlink':True,
               'originalSvgUnchanged':True, 'camera':[864,864], 'fps':24, 'degrees':[-14,14]}
    poses = {}
    for key, path, targets in [('original', SOURCE, ['path618']),
                               ('single', SPLIT, ['path618','reviewed-hair-shade']),
                               ('group', project, ['path618'])]:
        poses[key], summary[key] = render_track(browser, work, path, key, targets, inspect_all=True)
        rows = summary[key]['poses']
        print(key, max(row['overTransparent'] for row in rows.values()), rows['12'], rows['36'], flush=True)
    controls = json.loads((STUDY/'compound'/'player-comparison.json').read_bytes())
    for frame, record in controls['current']['poses'].items():
        observed = summary['original']['poses'][frame]
        assert all(observed[k] == v for k, v in record.items())
    summary['neutral'] = difference(poses['original'][0], poses['group'][0])
    comparison_image(poses['original'], poses['group'], out/'poses.png')
    html = work/'amended.html'
    pack(amended, html)
    pg = truth_page(browser, html, (864,864))
    change = {str(i):difference(poses['group'][i], screenshot_surface(pg, i/24)) for i in (0,12,36)}
    pg.close()
    summary['reopenedRecolor'] = change
    write_json(out/'checks.json', summary)
    assert not summary['neutral']['max'] and all(r['over8'] for r in change.values())
    for frame in ('12','36'):
        a,b,c = (summary[k]['poses'][frame] for k in ('original','single','group'))
        assert c['newOutsideFill'] < b['newOutsideFill'] < a['newOutsideFill']
    for frame, row in summary['group']['poses'].items():
        assert row['visibleContribution'] > 0 and row['beyondPixelFringe'] == 0
        assert row['overTransparent'] <= summary['original']['poses'][frame]['overTransparent']
        assert row['overPartial'] + row['overTransparent'] == row['outsideFill']


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    dest = parser.parse_args().output.resolve()
    dest.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as driver:
        verify(driver, Path(tmp), dest)
