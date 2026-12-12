"""Check pre-animation pose sweeps, then replay the same saved contact in the offline editor."""
import argparse
import json
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

from observe import HERE, browser_for, open_page, pack
from test_exposure import CURVED, RULE, fixture
from test_cloth_transmission import scene


def editor(browser, work, project):
    html = work / 'editor.html'
    pack(project, html, 'editor')
    page = open_page(browser, html, (1180, 830), False)
    page.locator('details').filter(has=page.locator('[data-e="analyze"]')).locator('summary').click()
    return page


def control(page, name):
    return page.locator(f'[data-e="{name}"]')


def inspect(page, output, name, action='analyze'):
    control(page, action).click(timeout=120000)
    page.locator('[data-e="report"]:enabled').wait_for(timeout=120000)
    with page.expect_download() as dl:
        control(page, 'report').click()
    target = output / (name + '.json')
    dl.value.save_as(target)
    return json.loads(target.read_bytes())


def set_range(page, rule, axes):
    for key in ['id', 'front', 'back', 'material', 'evidence', 'resolution']:
        control(page, key).fill(str(rule[key]))
    control(page, 'roi').fill(json.dumps(rule['roi']))
    control(page, 'times').fill(','.join(map(str, rule['times'])))
    for name, axis in zip(['axis-a', 'axis-b'], axes):
        control(page, name).select_option(axis)
    control(page, 'limits').click()


def no_timeline(browser, work, output):
    project = fixture(work, True, CURVED)
    source = json.loads(project.read_bytes())
    source['animation']['tracks'] = {}
    project.write_text(json.dumps(source), encoding='utf8')
    page = editor(browser, work, project)
    timed = page.evaluate('r=>studio.exposure(r)', RULE)
    assert timed['missingUnion'] == 0 and not timed['proposal']
    set_range(page, dict(RULE, times=[]), ['sweep', 'shift'])
    control(page, 'pose-name').fill('原位')
    control(page, 'capture-pose').click()
    before = inspect(page, output, 'before')
    assert len(before['samples']) == 6 and before['proposal'] and before['missingUnion'] > 1000
    assert control(page, 'region').locator('path').get_attribute('d') == before['missingRegion']
    assert all('time' not in s for s in before['samples'])
    peak = max(before['samples'], key=lambda s: s['missing'])
    assert before['missingUnion'] >= peak['missing'] > 0
    control(page, 'sample').select_option(str(before['samples'].index(peak)))
    control(page, 'view-pose').click()
    assert page.evaluate('studio.observe().pose') == peak['pose']
    assert page.evaluate('studio.snapshot().pose') == source['pose']
    control(page, 'cancel').click()
    control(page, 'note').fill('核对完整后片的渐变后试补，按无轨道姿态复查')
    control(page, 'apply').click()
    assert page.evaluate('studio.snapshot().exposures[0].rule.poses') == before['rule']['poses']
    page.locator('#undo').click()
    assert not page.evaluate('studio.snapshot().exposures?.length')
    page.locator('#redo').click()
    with page.expect_download() as dl:
        page.locator('#save').click()
    saved = output / 'repaired.svgrig.json'
    dl.value.save_as(saved)
    page.close()
    page = editor(browser, work, saved)
    after = inspect(page, output, 'after', 'recheck')
    assert before['rule'] == after['rule'] and not after['missingUnion'] and not after['proposal']
    assert page.evaluate('studio.snapshot().animation') == source['animation']
    page.close()
    return [timed['missingUnion'], before['missingUnion'], after['missingUnion']]


def full_character(browser, work, output):
    rule = json.loads((HERE / 'exposure-pink.json').read_bytes())
    page = editor(browser, work, HERE / 'examples/pink-costume.svgrig.json')
    set_range(page, rule, ['hem','thigh'])
    control(page, 'frames').click()
    control(page, 'save-study').click()
    control(page, 'poses').fill('')
    control(page, 'load-study').click()
    report = inspect(page, output, 'pink')
    named = [s for s in report['samples'] if 'pose' in s]
    assert len(named) == 8 and report['rule']['times'] == [i/24 for i in range(97)]
    assert len(report['samples']) == len(report['rule']['times']) + len(named)
    assert not report['proposal'] and not report['missingUnion'] and control(page, 'apply').is_disabled()
    peak = max(s['complete'] for s in named)
    assert peak == max(s['complete'] for s in report['samples'] if s.get('time') in rule['times']) > 0
    with page.expect_download() as dl:
        page.locator('#save').click()
    saved = output / 'pink.svgrig.json'
    dl.value.save_as(saved)
    page.close()
    pack(saved, output / 'pink.html', 'editor')
    return [len(report['samples']),peak]


def transparency(browser, work):
    model, rule, _ = scene(work, 'one-veil', True)
    project = work / 'veil.json'
    project.write_text(json.dumps(model), encoding='utf8')
    page = editor(browser, work, project)
    report = page.evaluate('r=>studio.exposure(r)', dict(rule, times=[0], poses={'移开':{'slide':1}}))
    assert report['transmission']['poses'][-1]['name'] == '移开'
    assert report['missingUnion'] == report['transmission']['additionalCells'] > 0
    assert report['missingRegion'] and report['proposal']
    page.close()
    return report['missingUnion']


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    out = parser.parse_args().output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as chrome:
        work = Path(tmp)
        print('timeline only / trial / recheck', no_timeline(chrome, work, out), flush=True)
        print('pink samples / full coverage peak', full_character(chrome, work, out), flush=True)
        print('veil through pose only', transparency(chrome, work))
