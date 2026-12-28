"""Author two native parts from confirmed joint marks and replay them against source SVG rotations."""
import argparse
import hashlib
import tempfile
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE, browser_for, open_page, pack
from verify_ankle_binding import native_rotation, verify_edit
from verify_head import sheet
from verify_ink_companions import rgb
from verify_skin_regions import raw_page, read
from verify_structure import command, write

ROOT = HERE / 'examples/holdout/footwear-context/missing-ankles/manual-binding'
NOTE = '按原画可见轮廓选定鞋面，转轴放在已经登记的踝点。'


def xy(view, raster, pixel):
    return (np.asarray(view[:2]) + np.asarray(pixel) * view[2:] / np.asarray(raster)).tolist()


def prepare(name, case, work):
    source = ROOT / case['source']
    assert hashlib.sha256(source.read_bytes()).hexdigest() == case['sourceSha256']
    path = work / 'input.json'
    if name == 'qubodup':
        with zipfile.ZipFile(ROOT.parent / 'interaction/qubodup/editable.zip') as archive:
            path.write_bytes(archive.read('ankles.svgrig.json'))
        model = read(path)
        parts = {p['id']: p for p in model['structure']['parts']}
        assert all(parts[t]['footwearReview']['decision'] == 'unknown' for t in case['paints'].values())
    else:
        model = import_project(source)
        write(path, model)
        command(path, [{'op':'structure.limbJoint', 'name':side + '_ankle',
                        'xy':xy(model['view'], case['raster'], pixel), 'note':NOTE}
                       for side, pixel in case['jointPixels'].items()])
    return path


def author(browser, path, case, keys, work):
    model = read(path)
    expected = work / 'expected.json'
    write(expected, model)
    entry = work / 'editor.html'
    pack(path, entry, 'editor')
    page = open_page(browser, entry, (1250, 880), False)
    page.get_by_text('结构分析与局部确认', exact=True).click()
    panel = page.locator('[data-scan]').locator('..')
    form = panel.locator('fieldset').filter(has=page.get_by_text('从选区补建部件', exact=True))
    for i, (side, paint) in enumerate(case['paints'].items(), 1):
        joint = side + '_ankle'
        tip = xy(model['view'], case['raster'], case['tipPixels'][side])
        root = xy(model['view'], case['raster'], case['jointPixels'][side])
        op = {'op':'structure.part', 'id':'shoe-' + side, 'kind':'accessory', 'targets':[paint],
              'axis':{'rootJoint':joint, 'tip':tip}, 'note':NOTE}
        bind = {'op':'structure.bind', 'id':'review/' + op['id'], 'parameter':side}
        command(expected, [op, bind])
        panel.locator('[data-part]').select_option(paint)
        form.locator('[data-name]').fill(op['id'])
        form.locator('[data-kind]').select_option('accessory')
        form.get_by_label('转轴根点来源').select_option(joint)
        assert form.locator('[data-root]').get_attribute('readonly') is not None
        assert np.allclose([float(v) for v in form.locator('[data-root]').input_value().split(',')], root)
        form.locator('[data-tip]').fill(', '.join(map(str, tip)))
        form.locator('[data-note]').fill(NOTE)
        form.get_by_role('button').click()
        page.wait_for_function("id=>studio.snapshot().structure.parts.some(p=>p.id===id)", arg=bind['id'])
        panel.locator('[data-driver]').fill(side)
        panel.locator('[data-preview]').click()
        assert page.evaluate('studio.snapshot().rig.skins?.length??0') == i - 1
        panel.locator('[data-bind]').click()
        page.wait_for_function('n=>studio.snapshot().rig.skins?.length===n', arg=i)
    final = read(expected)
    actual_rig = page.evaluate('studio.snapshot().rig')
    assert actual_rig == final['rig'], {k:[actual_rig.get(k),value] for k,value in final['rig'].items() if actual_rig.get(k)!=value}
    for part in final['structure']['parts']:
        if part.get('origin') == 'local-selection':
            assert page.evaluate("id=>studio.snapshot().structure.parts.find(p=>p.id===id).axis", part['id']) == part['axis']
    page.locator('#undo').click()
    page.wait_for_function('studio.snapshot().rig.skins.length===1')
    page.locator('#redo').click()
    page.wait_for_function('studio.snapshot().rig.skins.length===2')
    tracks = [{'op':'motion-settings', 'duration':2, 'loop':True}]
    for side, sign in [('right', 1), ('left', -1)]:
        tracks.append({'op':'track', 'name':side, 'keys':[[t, sign*a, 'linear'] for t, a in keys]})
    page.evaluate("items=>studio.dispatch({op:'batch',commands:items})", tracks)
    saved = work / 'manual.svgrig.json'
    with page.expect_download() as download:
        page.locator('#save').evaluate('button=>button.click()')
    download.value.save_as(saved)
    page.close()
    return saved


def keep_authored_transforms(raw, paints, roots):
    raw.evaluate("""([paints,roots])=>{
      const screen=e=>DOMMatrix.fromMatrix(e.getScreenCTM()), scene=screen(document.querySelector('svg'));
      const items=Object.entries(paints).map(([side,id])=>{
        const el=document.getElementById(id),parent=scene.inverse().multiply(screen(el.parentElement));
        return {el,side,parent,original:el.getAttribute('transform')};
      });
      window.rotateWithOriginal=angles=>{for(const {el,side,parent,original} of items){
        const [x,y]=roots[side],a=angles[side];
        if(!a){if(original===null)el.removeAttribute('transform');else el.setAttribute('transform',original);continue;}
        const rotate=new DOMMatrix().translate(x,y).rotate(a).translate(-x,-y);
        el.setAttribute('transform',parent.inverse().multiply(rotate).multiply(parent).toString()+' '+(original||''));
      }};
    }""", [paints, roots])


def screen_corners(page, ids):
    return np.asarray(page.evaluate("""ids=>ids.flatMap(id=>{
      const e=document.getElementById(id),r=e.getBBox(),m=e.getScreenCTM();
      return [r.x,r.x+r.width].flatMap(x=>[r.y,r.y+r.height].map(y=>{
        const p=new DOMPoint(x,y).matrixTransform(m);return [p.x,p.y];}));
    })""", ids))


def replay(browser, source, project, case, animation, work, output):
    size = tuple(case['raster'])
    model = read(project)
    player = work / 'player.html'
    pack(project, player)
    page = open_page(browser, player, size)
    raw = raw_page(browser, source, model['view'], size)
    # Registration maps each raster axis to its SVG axis. The default player fits the art proportionally.
    raw.evaluate("document.querySelector('svg').setAttribute('preserveAspectRatio','none')")
    camera = "el=>{const m=el.getScreenCTM();return [m.a,m.b,m.c,m.d,m.e,m.f]}"
    registered_matrix = raw.locator('svg').first.evaluate(camera)
    registered = rgb(raw)
    assert hashlib.sha256(registered.tobytes()).hexdigest() == case['rgbSha256']
    raw.evaluate("document.querySelector('svg').removeAttribute('preserveAspectRatio')")
    default_matrix = raw.locator('svg').first.evaluate(camera)
    assert np.allclose(page.locator('#drawing svg').first.evaluate(camera), default_matrix, rtol=0, atol=1e-8)
    paints = case['paints']
    roots = {side:xy(model['view'], size, v) for side,v in case['jointPixels'].items()}
    for side, paint in paints.items():
        native_rotation(raw, [paint], roots[side])
        raw.evaluate('side=>{window[side]=window.rotateFoot}', side)
    keep_authored_transforms(raw, paints, roots)
    rest = rgb(raw)
    assert np.array_equal(rest, rgb(page))
    camera_delta = np.abs(rest.astype('int16') - registered).max(axis=2)
    write(output / 'camera.json', {'registeredRGB':case['rgbSha256'], 'defaultFitRGB':hashlib.sha256(rest.tobytes()).hexdigest(),
          'viewBox':model['view'], 'pixelSize':size, 'registeredUserToPixel':registered_matrix, 'defaultUserToPixel':default_matrix,
          'changedOver8FromAxisRounding':int((camera_delta > 8).sum()), 'playerEqualsDefaultFitAtRest':True})
    rows, stills = [], []
    largest_difference = 0
    split = round(sum(p[0] for p in case['jointPixels'].values()) / 2)
    for time in animation['sampleTimes']:
        angles = page.evaluate('t=>studio.seek(t).pose', time)
        raw.evaluate('p=>{window.right(p.right);window.left(p.left)}', angles)
        actual = rgb(page)
        reference = rgb(raw)
        error = np.abs(actual.astype('int16') - reference).max(axis=2)
        by_corner = screen_corners(page, list(paints.values())) - screen_corners(raw, list(paints.values()))
        raw.evaluate('p=>rotateWithOriginal(p)', angles)
        factored = rgb(raw)
        equivalent = np.abs(reference.astype('int16') - factored).max(axis=2)
        visible_error = error > 8
        if int(visible_error.sum()) > largest_difference:
            largest_difference = int(visible_error.sum())
            y, x = np.where(visible_error)
            box = (max(0, int(x.min())-6), max(0, int(y.min())-6),
                   min(size[0], int(x.max())+7), min(size[1], int(y.max())+7))
            marked = actual.copy()
            marked[visible_error] = [190, 0, 80]
            crops = [(label, Image.fromarray(frame).crop(box)) for label,frame in
                     [('Studio',actual),('Native',reference),('Difference > 8',marked)]]
            sheet(output / 'largest-difference.png', crops, width=max(110, box[2]-box[0]))
            write(output / 'largest-difference.json', {'time':time,'crop':box,'count':largest_difference,'max':int(error.max())})
        moved = np.abs(actual.astype('int16') - rest).max(axis=2)
        assert not moved[:case['wholeStaticRows']].any()
        if time in (0, 2):
            assert not moved.any()
        contact = {}
        for side, (x, y) in case['jointPixels'].items():
            contact[side] = int((moved[y-5:y+6, x-5:x+6] > 8).sum())
        rows.append({'time':time, 'degrees':[angles['right'], angles['left']],
                     'nativeMax':int(error.max()), 'nativeOver8':int((error > 8).sum()),
                     'maxNativeCornerDistancePx':float(np.linalg.norm(by_corner, axis=1).max()),
                     'equivalentNativeComparisonsOver8':int((equivalent > 8).sum()),
                     'runtimeVsFactoredNativeOver8':int((np.abs(actual.astype('int16') - factored).max(axis=2) > 8).sum()),
                     'movedByPictureSide':[int((v > 8).sum()) for v in (moved[:, :split], moved[:, split:])],
                     'changedIn11pxAnkleWindows':contact})
        if time in (0, .5, 1.5):
            stills.append((str(angles['right']) + ' deg', Image.fromarray(actual[case['wholeStaticRows']:])))
    assert min(max(row['movedByPictureSide'][i] for row in rows) for i in (0, 1)) > 20
    sheet(output / 'poses.png', stills, width=size[0])
    raw.close()
    page.close()
    return rows


def run(output):
    protocol = read(ROOT / 'protocol.json')
    pixel_failures = []
    with sync_playwright() as api, browser_for(api) as browser:
        for name, case in protocol['cases'].items():
            dest = output / name
            dest.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory() as tmp:
                work = Path(tmp)
                path = prepare(name, case, work)
                project = author(browser, path, case, protocol['animation']['keys'], work)
                rows = replay(browser, ROOT / case['source'], project, case, protocol['animation'], work, dest)
                native_pass = all(row['nativeOver8'] == 0 for row in rows)
                if not native_pass:
                    pixel_failures.append(name)
                edit = verify_edit(browser, project, list(case['paints'].values()), {'imageSize':case['raster']},
                                   work, dest, case['sourceUrl'])
                for saved in (project, work / 'edited.svgrig.json'):
                    reopened = work / 'reopened.html'
                    pack(saved, reopened, 'editor')
                    editor = open_page(browser, reopened, (1010, 760), False)
                    expected = read(saved)
                    for key in ('source', 'structure', 'rig', 'animation', 'history'):
                        assert editor.evaluate('key=>studio.snapshot()[key]', key) == expected[key], (name, saved.name, key)
                    editor.close()
                write(dest / 'result.json', {'sourceSha256':case['sourceSha256'], 'manualPaints':case['paints'],
                      'confirmedJointPixels':case['jointPixels'], 'uiCliUndoRedoSaveReopen':True,
                      'originalAndEditedEditorReopenMatched':['source','structure','rig','animation','history'],
                      'nativePixelGate':native_pass, 'frames':rows,
                      'afterSourceEdits':edit, 'humanOperationSeconds':None})
                print(name, len(rows), 'nativeOver8', max(r['nativeOver8'] for r in rows), edit, flush=True)
    return pixel_failures


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--require-native-match', action='store_true', help='Return failure after recording any native pixel gate miss.')
    args = parser.parse_args()
    failures = run(args.output)
    if args.require_native_match and failures:
        raise SystemExit('独立原生 SVG 像素门槛未通过：' + ', '.join(failures))
