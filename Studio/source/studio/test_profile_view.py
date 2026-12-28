"""Compare a supplied vector side drawing with a separately assembled native SVG at the same angles."""
import argparse
import hashlib
import json
import math
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from import_svg import import_project
from observe import HERE, browser_for, open_page, pack
from test_export_media import difference, pixels, screenshot_surface, truth_page

ART = HERE / 'examples/profile-view'
SIZE = (160, 160)
MATRIX = [1, .1, -.1, 1, 84, 18]
BASE = [-20, 20]
LIMIT = 35
MARKS = [[12, 12], [65, 15], [32, 58], [48, 27]]


def write(path, model):
    path.write_text(json.dumps(model, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf8', newline='\n')


def pairs():
    a, b, c, d, e, f = MATRIX
    return [{'from': [x, y], 'to': [a*x+c*y+e, b*x+d*y+f]} for x, y in MARKS]


def character():
    m = import_project(ART/'messenger-front.svg')
    m['title'] = '银铃信使 · 额外视角'
    m['rig'].update(parameters={'yaw': {'min': -20, 'max': 20, 'label': '转头', 'unit': '°'}, 'pitch': {'min': -10, 'max': 10}},
                    projection={'origin': [80, 70], 'focal': 400, 'yaw': 'yaw', 'pitch': 'pitch'},
                    surfaces=[{'id': 'head-plane', 'targets': ['head'], 'depth': 0, 'center': [80, 70], 'slope': [0, 0]}])
    m['pose'] = {'yaw': 0, 'pitch': 0}
    m['animation'] = {'duration': 2, 'loop': True, 'tracks': {'yaw': keys(20)}}
    m['workspace'] = {'mode': 'pose', 'playing': False}
    return m


def keys(limit):
    return [[0, 0, 'linear'], [.5, -20, 'linear'], [1, 0, 'linear'], [1.5, limit, 'linear'], [2, 0]]


def angle(i, limit):
    k = min(i//12, 3)
    values = [0, -20, 0, limit, 0]
    t = (i-k*12)/12
    return values[k]*(1-t)+values[k+1]*t


def save(ui, file):
    with ui.expect_download() as d:
        ui.locator('#save').click()
    d.value.save_as(file)


def author(browser, tmp, base):
    html = tmp/'edit.html'
    pack(base, html, 'editor')
    ui = open_page(browser, html, (1080, 780), False)
    panel = ui.locator('details').filter(has=ui.get_by_text('额外视角与局部补形', exact=True))
    panel.locator('summary').click()
    panel.locator('[data-file]').set_input_files(ART/'ear-side.svg')
    panel.locator('[data-donor]').wait_for(state='visible')
    for k, v in [('id','side-ear'),('parent','head'),('before','head-shell'),('limit','35'),('tolerance','.001'),
                 ('note','侧面原稿绘出的耳廓和银夹，位于前发后方。')]:
        panel.locator('[data-'+k+']').fill(v)
    panel.locator('[data-param]').select_option('yaw')
    panel.locator('[data-pairs]').fill('\n'.join(' '.join(map(str, [*p['from'],*p['to']])) for p in pairs()))
    panel.locator('[data-check]').click()
    panel.locator('[data-result]').wait_for(state='visible')
    forecast = panel.locator('[data-status]').inner_text()
    assert ui.evaluate('studio.snapshot().rig.parameters.yaw.max') == 20
    panel.locator('[data-apply]').click()
    ui.wait_for_function('studio.snapshot().rig.parameters.yaw.max===35')
    ui.locator('#undo').click()
    assert ui.evaluate('studio.snapshot().viewCorrections?.length??0') == 0
    ui.locator('#redo').click()
    assert ui.evaluate('studio.snapshot().rig.parameters.yaw.max') == LIMIT
    original_track = tmp/'unmodified-track.json'
    save(ui, original_track)
    ui.evaluate("keys=>studio.dispatch({op:'track',name:'yaw',keys})", keys(LIMIT))
    saved = tmp/'saved.json'
    save(ui, saved)
    mapped = ui.evaluate('studio.snapshot().viewCorrections[0].objects["silver-clip"]')
    ui.evaluate("id=>studio.dispatch({op:'style',id,name:'fill',value:'#902a7e'})", mapped)
    edited = tmp/'edited.json'
    save(ui, edited)
    ui.locator('#undo').click()
    assert ui.evaluate('id=>studio.inspect(id).attrs.fill', mapped) == '#c9e3da'
    ui.close()
    return original_track, saved, edited, forecast


def reference(browser):
    page = browser.new_page(viewport={'width': 160, 'height': 160})
    page.goto((ART/'messenger-front.svg').as_uri())
    page.evaluate("""([side,matrix])=>{
      const ns='http://www.w3.org/2000/svg',g=()=>document.createElementNS(ns,'g');
      const h=document.getElementById('head'),holder=g(),patch=g();
      h.before(holder);holder.append(h);h.prepend(patch);
      // Independent artwork in the supplied view. Namespacing its one colliding paint server avoids a host gradient.
      const donor=new DOMParser().parseFromString(side.replaceAll('id="ink"','id="side-ink"').replaceAll('url(#ink)','url(#side-ink)'),'image/svg+xml');
      // Place the supplied standalone viewport at its declared viewBox origin. Preserve its edge clipping.
      const native=document.importNode(donor.documentElement,true);native.setAttribute('x','10');native.setAttribute('y','5');patch.append(native);
      patch.setAttribute('transform','matrix('+matrix.join(' ')+')');
      window.nativePose=(angle,edited=false)=>{
        const c=Math.cos(angle*Math.PI/180);
        holder.setAttribute('transform','matrix('+c+' 0 0 1 '+(80*(1-c))+' 0)');
        patch.setAttribute('opacity',Math.max(0,Math.min(1,(angle-20)/15)));
        document.getElementById('silver-clip').setAttribute('fill',edited?'#902a7e':'#c9e3da');
      };
    }""", [(ART/'ear-side.svg').read_text(encoding='utf8'), MATRIX])
    return page


def run(out):
    out.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as root, sync_playwright() as pw, browser_for(pw) as browser:
        tmp = Path(root)
        base = tmp/'base.json'
        write(base, character())
        original_track, saved, edited, forecast = author(browser, tmp, base)
        pages = []
        for i, file in enumerate([base, original_track, saved, edited]):
            html = tmp/f'p{i}.html'
            pack(file, html, 'player')
            pages.append(truth_page(browser, html, SIZE))
        native = reference(browser)
        max_old = max_new = edit_error = edit_count = 0
        samples = []
        first = None
        for i in [*range(49), 36, 24, 0]:
            a, b = [screenshot_surface(p, i/24) for p in pages[:2]]
            max_old = max(max_old, difference(a, b)['max'])
            angle_i = angle(i, LIMIT)
            native.evaluate('v=>nativePose(v)',angle_i)
            truth = pixels(native.screenshot(omit_background=True))
            output = screenshot_surface(pages[2], i/24)
            error = difference(output,truth)
            if error['max']>2 and i in (12,30,36):
                print('reference deviation',i,error,flush=True)
            max_new = max(max_new,error['max'])
            if i == 0:
                if first is not None:assert np.array_equal(first,output)
                first = output
            if i in [12, 30, 36] and len(samples)<3:samples.append(output)
            if i == 36:
                native.evaluate('v=>nativePose(v,true)',angle_i)
                changed = screenshot_surface(pages[3],i/24)
                edit_error = difference(changed,pixels(native.screenshot(omit_background=True)))['max']
                edit_count = difference(output,changed)['over8']
        assert max_old == 0 and max_new <= 2 and edit_error <=2 and edit_count>5,(max_old,max_new,edit_error,edit_count)
        m = json.loads(saved.read_bytes())
        rec = m['viewCorrections'][0]
        assert rec['reference']['sha256'] == hashlib.sha256((ART/'ear-side.svg').read_bytes()).hexdigest()
        write(out/'messenger.svgrig.json',m)
        result = {'source':m['source']['sha256'],'reference':rec['reference']['sha256'],'matrix':rec['fit']['matrix'],
                  'maxLandmarkError':rec['fit']['max'],'referenceScope':'authored two-view development fixture','oldRange':BASE,'newRange':[-20,LIMIT],
                  'size':SIZE,'framesPerCondition':49,'repeatFrames':[36,24,0],'oldVsOriginalMaxPremultiplied':max_old,
                  'expandedVsNativeMaxPremultiplied':max_new,'editedVsNativeMaxPremultiplied':edit_error,'editedPixelsOver8':edit_count,
                  'forecast':forecast,'previewUndoRedoSaveReopen':True}
        write(out/'replay.json',result)
        sheet=Image.new('RGBA',(480,160))
        for j,a in enumerate(samples):sheet.paste(Image.fromarray(a.astype('uint8')),(160*j,0))
        sheet.save(out/'poses.png')
        print(json.dumps(result,ensure_ascii=False))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out',type=Path)
    run(parser.parse_args().out)
