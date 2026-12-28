"""Click author-contour candidates in the actual editor and compare the on-canvas selection with the API."""
import argparse
import base64
import io
import json
import tempfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from observe import browser_for
from score_hair_continuations import write_json
from test_compound_paint import QUERY,SOURCE,fixture
from test_continuation_play import editor


def pick(page,point,target,size):
    box=page.locator('details').filter(has=page.locator(':scope > summary',has_text='检查复合路径的填色和孔洞')).last
    if not box.evaluate('e=>e.open'):box.locator('summary').first.click()
    page.locator('[data-contour-id]').fill(target);page.locator('[data-contour-size]').fill(str(size))
    query={'contour':target,'point':point,'pixelSize':size}
    expected=page.evaluate('q=>studio.sourceStroke(q)',query)
    stage=page.locator('[data-contour-view] svg');stage.scroll_into_view_if_needed()
    x,y=stage.evaluate('(svg,p)=>{const a=new DOMPoint(...p).matrixTransform(svg.getScreenCTM());return [a.x,a.y]}',point)
    page.mouse.click(x,y)
    page.wait_for_function("document.querySelector('[data-contour-view]').parentNode.querySelector('output').textContent.startsWith('点击处有')")
    result=page.locator('[data-contour-candidates] option').evaluate_all("opts=>opts.slice(1).map(o=>Number(o.value))")
    assert set(result)=={v['subpath'] for v in expected['candidates']},(result,expected)
    return expected


def verify(out):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        work=Path(tmp);fixture(browser,work);pg=editor(browser,work,work/'holes.json','geometry')
        hole=pick(pg,[27,26],'compound',96)
        assert not hole['insideCompoundFill'] and {v['subpath'] for v in hole['candidates']}=={0,1}
        assert pg.locator('[data-contour-index]').input_value()==''
        pg.locator('[data-contour-candidates]').select_option('1');pg.locator('[data-contour-new]').fill('detached')
        pg.locator('[data-contour-run]').click();pg.wait_for_function("document.querySelector('[data-contour-id]').parentNode.parentNode.querySelector('output').textContent.includes('超差')")
        assert pg.locator('[data-contour-apply]').is_disabled()
        solid=pick(pg,[64,14],'compound',96);assert pg.locator('[data-contour-index]').input_value()=='2'
        assert solid['insideCompoundFill'];pg.close()
        pg=editor(browser,work,SOURCE,'julio')
        q={k:v for k,v in QUERY.items() if k!='splitId'}
        observed=pg.evaluate('q=>studio.sourceStroke(q)',q)
        img=np.asarray(Image.open(io.BytesIO(base64.b64decode(observed['overlay'].split(',',1)[1]))).convert('RGBA'))
        distance=cv2.distanceTransform((img[:,:,3]>0).astype('uint8'),cv2.DIST_L2,5)
        y,x=np.unravel_index(distance.argmax(),distance.shape);grid=observed['grid']
        point=[grid['x']+(x+.5)*grid['step'],grid['y']+(y+.5)*grid['step']]
        full=pick(pg,point,QUERY['contour'],864);assert 12 in [v['subpath'] for v in full['candidates']]
        pg.locator('[data-contour-candidates]').select_option('12');assert pg.locator('[data-contour-index]').input_value()=='12'
        pg.locator('[data-contour-run]').click();pg.wait_for_function("document.querySelector('[data-contour-overlay]').hasAttribute('href')")
        assert pg.locator('[data-contour-view] circle').is_visible()
        pg.locator('[data-contour-view] svg').screenshot(path=str(out/'picked.png'));pg.close()
        report={'fixtureHole':hole,'fixtureSolid':solid,'fullJulio':full,'selected':12,'recheckedContribution':observed['counts']}
        write_json(out/'checks.json',report);print([(v['subpath'],v['boundaryWithinPx']) for v in full['candidates']])


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);verify(ap.parse_args().output.resolve())
