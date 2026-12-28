"""Compare Studio's default export against transparent browser screenshots at fixed output coordinates."""
import argparse
import base64
import hashlib
import json
import subprocess
import tempfile
import zipfile
from contextlib import contextmanager
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from hair_fork_fixture import prepare
from observe import HERE, browser_for, open_page, pack
from test_export_media import difference, pixels, run_export, screenshot_surface, truth_page


def export_bytes(page, options):
    encoded = page.evaluate("""async opts=>{
      const file=await studio.exportMedia(opts);
      return await new Promise((ok,no)=>{const r=new FileReader();r.onerror=()=>no(r.error);
        r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(file);});
    }""", options)
    return base64.b64decode(encoded)


def peak_images(path, actual, old, reference):
    # Crop around the most different visible pixel at 1:1. A single nearest zoom applies to all three views.
    d = abs(actual[:, :, 3] - old[:, :, 3])
    y, x = np.unravel_index(np.argmax(d), d.shape)
    left = max(0, min(int(x)-32, actual.shape[1]-64))
    top = max(0, min(int(y)-32, actual.shape[0]-64))
    montage = Image.new('RGB', (3*192, 192), 'white')
    for i, rgba in enumerate([reference, old, actual]):
        crop = Image.fromarray(rgba[top:top+64, left:left+64].astype('uint8')).resize((192,192), Image.Resampling.NEAREST)
        montage.paste(crop, (i*192,0), crop.getchannel('A'))
    montage.save(path)
    return [left, top, 64, 64]


def compare_hair(browser, work, out):
    cfg, _, project, _ = prepare(work, 'sheet')
    editor = work/'hair.html';pack(project,editor,'editor')
    page = open_page(browser,editor,(1140,800),False)
    records = {}
    for name, view, size in [('full',cfg['view'],(1024,1024)),('crop',[411.5,148,27,25],(517,409))]:
        opts = {'width':size[0],'height':size[1],'view':view}
        live = truth_page(browser,editor,size,view,camera=True)
        rows = []
        for t in [0,.5,1.5,2]:
            reference = screenshot_surface(live,t)
            page.evaluate('t=>studio.seek(t)',t)
            actual = pixels(export_bytes(page,opts))
            old = pixels(export_bytes(page,{**opts,'rasterizer':'canvas','time':t}))
            row = {'t':t,'default':difference(actual,reference),'wholeCanvas':difference(old,reference)}
            assert row['default']['max']==0,(name,row)
            if t==.5:
                assert row['wholeCanvas']['max']>32,row
                if name=='crop':row['montageSourceRectangle']=peak_images(out/'edge.png',actual,old,reference)
            rows.append(row)
        if name=='crop':
            frames=export_bytes(page,{**opts,'format':'png-sequence','fps':2,'includeEnd':True})
            with zipfile.ZipFile(BytesIO(frames)) as archive:
                manifest=json.loads(archive.read('frames.json'))
                assert len(manifest['frames'])==5
                for f in manifest['frames']:
                    assert difference(pixels(archive.read(f['name'])),screenshot_surface(live,f['time']))['max']==0
            (out/'crop.frames.zip').write_bytes(frames)
        live.close();records[name]={'view':view,'size':size,'poses':rows}
    # The export mask must be reconstructed in output pixels even when a different monitor hosts the editor.
    high=browser.new_page(viewport={'width':1080,'height':760},device_scale_factor=2)
    high.goto(editor.as_uri());high.wait_for_function('!!window.studio')
    regular=export_bytes(page,{**opts,'time':.5})
    assert difference(pixels(export_bytes(high,{**opts,'time':.5})),pixels(regular))['max']==0
    high.close();page.close()
    return records


@contextmanager
def local_editor(browser,project):
    with subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(project),'0'],stdout=subprocess.PIPE,
                          text=True,encoding='utf8') as server:
        page=browser.new_page(viewport={'width':1240,'height':880})
        try:
            page.goto(server.stdout.readline().strip());page.wait_for_function('!!window.studio')
            yield page
        finally:page.close();server.terminate()


def character(browser, work, out, case, size, page):
    source=HERE/'examples/creation-evidence'/f'{case}.svgrig.json'
    editor=work/(case+'.html');pack(source,editor,'editor')
    portable=open_page(browser,editor,(1240,880),False);stage=truth_page(browser,editor,size)
    opts={'width':size[0],'height':size[1]}
    rest=screenshot_surface(stage,0)
    t=.375;peak=screenshot_surface(stage,t)
    assert difference(rest,peak)['over8']>100
    page.evaluate('t=>studio.seek(t)',t)
    local_peak=pixels(export_bytes(page,opts))
    assert difference(local_peak,peak)['max']==0
    portable.evaluate('t=>studio.seek(t)',t)
    file_peak=pixels(export_bytes(portable,opts))
    portable_delta=difference(file_peak,peak)
    assert portable_delta['over2']==0,(case,portable_delta)
    if case=='allorge':assert portable_delta['max']==0,portable_delta
    else:peak_images(out/'scarf.png',local_peak,file_peak,peak)
    proof_panel=portable.locator('details').filter(has=portable.locator('[data-ex="save"]'))
    proof_panel.locator('summary').click()
    for field,n in zip(('w','h'),size):proof_panel.locator(f'[data-ex="{field}"]').fill(str(n))
    proof_panel.locator('[data-ex="preview"]').click()
    proof=proof_panel.locator('[data-ex="proof"] img')
    proof.wait_for(state='visible')
    proof_bytes=proof.evaluate("""async img=>{await img.decode();const b=await (await fetch(img.src)).blob();
      return await new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(b);});}""")
    assert np.array_equal(file_peak,pixels(base64.b64decode(proof_bytes)))
    proof_panel.locator('[data-ex="close"]').click()
    panel=page.locator('details').filter(has=page.locator('[data-ex="save"]'))
    panel.locator('summary').click()
    for field,n in zip(('w','h'),size):panel.locator(f'[data-ex="{field}"]').fill(str(n))
    with page.expect_download() as download:panel.locator('[data-ex="save"]').click()
    downloaded=work/(case+'-ui.png');download.value.save_as(downloaded)
    assert difference(pixels(downloaded.read_bytes()),peak)['max']==0
    with page.expect_download() as download:page.locator('#save').click()
    saved=work/(case+'.json');download.value.save_as(saved)
    player=work/(case+'-again.html');pack(saved,player,'player')
    reopened=open_page(browser,player,(900,740),False)
    assert np.array_equal(pixels(export_bytes(reopened,opts)),file_peak)
    dest=work/(case+'-cli.png')
    result=json.loads(run_export(saved,dest,'--width',str(size[0]),'--height',str(size[1])).stdout)
    assert result['rasterizer']=='display' and difference(pixels(dest.read_bytes()),peak)['max']==0
    with local_editor(browser,saved) as again:
        transport=again.evaluate("async()=>(await(await fetch('/api/state')).json()).clock")
        assert transport['mode']=='animation' and transport['time']==t and not transport['playing']
        assert difference(pixels(export_bytes(again,opts)),peak)['max']==0
    # A transient pose preview after a seek must override the paused clock, including in the panel.
    model=json.loads(source.read_text(encoding='utf8'))
    page.evaluate('p=>studio.preview(p)',model['pose'])
    manual=export_bytes(page,opts);explicit=export_bytes(page,{**opts,'pose':model['pose']})
    assert manual==explicit and difference(pixels(manual),peak)['over8']>100
    with page.expect_download() as download:panel.locator('[data-ex="save"]').click()
    preview=work/(case+'-preview.png');download.value.save_as(preview)
    assert difference(pixels(preview.read_bytes()),pixels(explicit))['max']==0
    cmd={'op':'style','id':{'stilg4r':'path3954','allorge':'path4420-0'}[case],'name':'fill','value':'#00872f'}
    page.evaluate('t=>studio.seek(t)',t)
    candidate=page.evaluate("""async cmd=>{const {documentSession}=await import('studio/model.mjs');
      const model=documentSession(studio.snapshot()).preview(cmd).model;studio.previewCommand(cmd);return model;}""",cmd)
    draft=work/(case+'-draft.json');draft.write_text(json.dumps(candidate),encoding='utf8')
    candidate_html=work/(case+'-draft.html');pack(draft,candidate_html,'player')
    oracle=truth_page(browser,candidate_html,size);draft_reference=screenshot_surface(oracle,t);oracle.close()
    assert difference(draft_reference,peak)['over8']>0
    assert difference(pixels(export_bytes(page,opts)),draft_reference)['max']==0
    page.evaluate('studio.discardPreview()')
    assert difference(pixels(export_bytes(page,opts)),peak)['max']==0
    for p in [stage,portable,reopened]:p.close()
    return {'projectSha256':hashlib.sha256(source.read_bytes()).hexdigest(),'size':size,'time':t,
            'movingPixelsOver8':difference(rest,peak)['over8'],'peakMaxPremultipliedError':0,
            'entryPoints':['local UI current','local API current','reopened local session','CLI saved clock'],
            'portableReopenExact':True,'portableProofEqualsDownload':True,'portableComparedWithNative':portable_delta,
            'manualPreviewAfterSeek':['UI','API'],'uncommittedStyleAndDiscardExact':True}


def verify(out):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        work=Path(tmp)
        hair=compare_hair(browser,work,out)
        characters={}
        for case,size in [('stilg4r',(576,640)),('allorge',(288,640))]:
            temp_project=work/(case+'-served.json')
            temp_project.write_bytes((HERE/'examples/creation-evidence'/f'{case}.svgrig.json').read_bytes())
            with local_editor(browser,temp_project) as page:characters[case]=character(browser,work,out,case,size,page)
        result={'browser':browser.version,'hair':hair,'cropSequenceFrames':5,'outputScaleFactors':[1,2],
                'characters':characters}
    (out/'checks.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n')
    return result


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    print(json.dumps(verify(parser.parse_args().output),ensure_ascii=False))
