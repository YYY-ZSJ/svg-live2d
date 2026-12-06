"""Inspect frozen garment contacts through the editor and compare markers to native SVG coordinates."""
import argparse
import hashlib
import json
import math
import tempfile
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright

from cloth_reference import EVIDENCE, fixture, rule, write_report
from observe import browser_for
from test_cloth_contour import path_d
from test_cloth_exposure import check_in_panel, player
from test_cloth_transfer import read
from test_creation_chain import capture


def marker_coordinates(page, material, point):
    return page.evaluate("""([material,point])=>{
        const origin=new DOMPoint(),marker=document.querySelector('#handles [data-exposure-point]');
        const measured=origin.matrixTransform(marker.getScreenCTM());
        const source=document.querySelector('#drawing svg').getElementById(material);
        const expected=new DOMPoint(...point).matrixTransform(source.getScreenCTM());
        return {displayed:[measured.x,measured.y],source:[expected.x,expected.y]};
    }""", [material,point])


def inspect(browser,tmp,out,folder,name):
    root=EVIDENCE/folder
    case=read(root/'freeze.json')['cases'][name]
    project=fixture(tmp,name,True,case=case,asset_root=root,damaged_paths=root/'damaged-paths.json')
    prior=root/'confirmed-span'/name
    baseline=read(prior/'first-score.json')
    spec={**rule(name,'material-contour',case),'contourMode':'source-span'}
    page=player(browser,tmp,name,project,'editor')
    page.set_viewport_size({'width':1512,'height':940})
    label=page.locator('[data-e="diagnosis"]')
    original=page.evaluate('studio.source()')
    rev=page.evaluate('studio.snapshot().revision')
    report=page.evaluate('r=>studio.exposure(r)',spec)
    check_in_panel(page,spec)
    with page.expect_download() as download:page.locator('[data-e="report"]').click()
    file=tmp/(name+'-panel.json')
    download.value.save_as(file)
    ui=read(file)
    assert report==ui and baseline['accepted']==bool(report['proposal'])
    assert report['missingUnion']==baseline['missingUnion']
    result={'accepted':baseline['accepted'],'front':spec['front'],'material':spec['material'],
            'missingUnion':report['missingUnion'],'sampledPoses':len(report['samples']),
            'uiEqualsApi':True,'rejectedContours':report.get('rejectedContours',[])}
    if baseline['accepted']:
        restored=report['proposal']['d']
        saved=read(prior/(name+'.svgrig.json'))
        assert restored==path_d(saved['source']['svg'],case['material'])
        assert baseline['candidate']==report['proposal']['evidence'] and label.is_hidden()
        result['restoredPathSha256']=hashlib.sha256(restored.encode()).hexdigest()
    else:
        assert baseline['reason']==report['withheld'] and label.is_visible()
        assert page.locator('[data-e="apply"]').is_disabled()
        view={'id':name,'view':case['view'],'width':case['pixels'],'height':case['pixels']}
        _,initial=capture(page,tmp/'unmarked.zip',view,[0,1])
        sample=report['rejectedContours'][0]['sample']
        result['uiDiagnosis']=label.inner_text()
        result['marker']=[]
        button=label.get_by_role('button')
        for t in (0,1):
            page.evaluate('t=>studio.seek(t)',t)
            assert not page.locator('#handles [data-exposure-point]').count()
            button.click()
            points=marker_coordinates(page,case['material'],sample['material'])
            distance=math.dist(points['displayed'],points['source'])
            assert distance<.25
            result['marker'].append({'time':t,**points,'distanceCssPixels':distance})
        page.screenshot(path=out/'sobek-contact-on-stage.png')
        _,marked=capture(page,tmp/'marked.zip',view,[0,1])
        assert all(np.array_equal(a,b) for a,b in zip(initial,marked))
        result['exportChangedPixels']=[int(np.any(a!=b,axis=2).sum()) for a,b in zip(initial,marked)]
        button.click()
        assert not page.locator('#handles [data-exposure-point]').count()
        button.click()
        page.locator('[data-e="roi"]').fill('[]')
        button.click()
        button.click()
        assert not page.locator('#handles [data-exposure-point]').count()
        assert '接触条件已修改' in page.locator('#msg').inner_text()
    assert page.evaluate('studio.source()')==original and page.evaluate('studio.snapshot().revision')==rev
    result['sourceAndRevisionUnchanged']=True
    state=page.evaluate('studio.snapshot()')
    page.evaluate('m=>studio.load(m)',state)
    assert page.evaluate('studio.source()')==original and label.is_hidden()
    page.close()
    return result


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    out=parser.parse_args().output.resolve();out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as scratch,sync_playwright() as api,browser_for(api) as browser:
        summary={name:inspect(browser,Path(scratch),out,folder,name) for folder,name in
                 [('patterned-kimono','piping'),('sobek-flower','left-sleeve')]}
        write_report(out/'result.json',summary)
        print(json.dumps(summary,ensure_ascii=False,indent=2))
