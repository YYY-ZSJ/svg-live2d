"""Check visible, covered and detached contours before assigning a common mesh."""
import json
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import browser_for
from reproduce_bound_contour import fixture
from score_hair_continuations import write_json
from test_continuation_play import editor, error_for, exec_cmd, rig
from test_contour_surface import bind

QUERY = dict(contour='shade', surfaceOwner='coat', pixelSize=384)


def measure(page, **overrides):
    query = {**QUERY, **overrides}
    return page.evaluate('q=>studio.sourceStroke(q)', query)


def verify(browser, tmp):
    model = fixture(tmp)
    inside, second = 'M17 17h8v7h-8z', 'M55 24h9v4h-9z'
    outside = 'M39 18h9v9h-9z'
    group = model['source']['svg'][-1]
    group.extend([['path', dict(id='shade', fill='#07346b', d=inside+second)],
                  ['rect', dict(id='screen', x='38', y='17', width='12', height='12', fill='gray')]])
    source = tmp/'input.json'
    write_json(source, model)
    pg = editor(browser, tmp, source, 'guard')
    assert 'command' not in measure(pg)
    bind(pg, 'warp')
    initial = rig(pg)
    report = measure(pg)
    assert len(report['rows']) == 2 and report['total']['visible'] > 0
    assert not report['total']['outside'] and not report['rest']['overTolerance']
    cmd = report['command']
    exec_cmd(pg, cmd)
    assert rig(pg)['meshLinks'][0]['source'] == 'coat-skin'
    assert '已有' in measure(pg)['reason']
    exec_cmd(pg, {'op':'undo'})
    assert rig(pg) == initial and '冲突' in error_for(pg, cmd)

    exec_cmd(pg, {'op':'attr', 'id':'shade', 'name':'d', 'value':inside+outside})
    hidden = measure(pg)
    assert not hidden['rows'][1]['visible'] and hidden['rows'][1]['detached']
    assert not hidden['total']['outside'] and 'command' not in hidden
    exec_cmd(pg, {'op':'delete', 'id':'screen'})
    exposed = measure(pg)
    assert exposed['total']['outside'] > 0 and 'command' not in exposed
    for invalid in [{'surfaceOwner':'shade'}, {'point':[0, 1]}, {'subpath':1}, {'view':[0, 0, 8, 8]}]:
        error = pg.evaluate('async q=>{try{await studio.sourceStroke(q)}catch(e){return e.message}}', {**QUERY, **invalid})
        assert error and '整片随动' in error
    pg.close()
    return dict(visible=report['total'], hiddenConflict=hidden['rows'][1], visibleConflict=exposed['rows'][1])


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as work, sync_playwright() as api, browser_for(api) as driver:
        print(json.dumps(verify(driver, Path(work))))
