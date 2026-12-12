"""Replay transparent artwork through the raster import UI, editable SVG and portable player."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from hair_fork_metrics import premul
from observe import HERE,browser_for,open_page,pack
from test_export_display import export_bytes,local_editor
from test_export_media import pixels
from vision_vectorize import vectorize

CASE=HERE/'examples/holdout/raster-evidence/rgba'


def old_studio(work,revision):
    archive=work/'baseline.tar'
    subprocess.run(['git','archive','-o',str(archive),revision,'studio/*.py','studio/*.mjs','studio/shell.html','studio/studio.css'],cwd=HERE.parent,check=True)
    with tarfile.open(archive) as f:f.extractall(work/'previous',filter='data')
    return work/'previous/studio'


def reconstruct(module,source,work,side):
    name=module.parent.name+'-'+str(side)
    project=work/(name+'.json')
    subprocess.run([sys.executable,'-B','-X','utf8',str(module/'vision_structure.py'),str(source),str(work/(name+'-proposal.json')),
                    '--raster','--offline','--max-side',str(side),'--project',str(project)],check=True,stdout=subprocess.DEVNULL)
    return project


def paint(browser,work,project,edit=False):
    model=json.loads(project.read_bytes());w,h=map(int,model['view'][2:])
    html=work/(project.stem+'.html');pack(project,html,'editor')
    page=open_page(browser,html,(960,640),False)
    def capture(p):return pixels(export_bytes(p,{'width':w,'height':h}))
    original=capture(page);path=page.locator('#drawing path')
    assert page.locator('#drawing image').count()==0
    count=path.count()
    if edit:
        page.get_by_text('工程与画幅',exact=True).click()
        page.get_by_role('button',name='检查纯矢量母版').click()
        assert page.locator('li').filter(has_text='分析草稿').is_visible()
        target=path.evaluate_all("paths=>paths.reduce((a,b)=>a.getAttribute('d').length>b.getAttribute('d').length?a:b).id")
        page.evaluate("id=>studio.dispatch({op:'style',id,name:'fill',value:'#0765e4'})",target)
        updated=capture(page);assert np.any(premul(updated)!=premul(original))
        page.locator('#undo').click();assert np.array_equal(capture(page),original)
        page.locator('#redo').click();assert np.array_equal(capture(page),updated)
        with page.expect_download() as dl:page.locator('#save').click()
        saved=work/'reopened.json';dl.value.save_as(saved);player=work/'reopened.html';pack(saved,player)
        fresh=open_page(browser,player,(940,680),False);assert np.array_equal(capture(fresh),updated);fresh.close()
    page.close();return original,count


def errors(expected,actual):
    diff=np.abs(expected[:,:,3].astype(int)-actual[:,:,3])
    visible=expected[:,:,3]>0
    rgb=np.abs(premul(expected)-premul(actual))[:,:,:3]
    return {'alphaMax':int(diff.max()),'alphaChanged':int((diff>0).sum()),'colorVisibleMae':round(float(rgb[visible].mean()),4) if np.any(visible) else 0}


def controls(browser,work):
    data=np.zeros((24,64,4),dtype='uint8')
    data[:,:,:3]=[233,68,132];data[:12,:,:3]=[16,88,156];data[12:,32:,:3]=[31,201,96]
    data[:,:,3]=(np.arange(24*64)%256).reshape(24,64);data[8:14,10:29,3]=0
    results={}
    for label,array in [('ramp',data),('empty',np.zeros_like(data))]:
        f=work/(label+'.png');Image.fromarray(array).save(f)
        input_rgb=np.array(Image.alpha_composite(Image.new('RGBA',(64,24),'white'),Image.open(f)).convert('RGB'))
        labels=np.zeros(array.shape[:2],dtype='uint8');model,_,_=vectorize(f,input_rgb,labels,labels)
        project=work/(label+'.json');project.write_text(json.dumps(model),encoding='utf8')
        actual,paths=paint(browser,work,project)
        row=errors(array,actual);row['paths']=paths
        assert row['alphaMax']==0 and np.max(abs(premul(array)-premul(actual)))<=1.1,(label,row)
        results[label]=row
    return results


def verify(out):
    registration=json.loads((CASE/'registration.json').read_bytes());source=CASE/'Tux.png'
    assert hashlib.sha256(source.read_bytes()).hexdigest()==registration['sha256']
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw,browser_for(pw) as browser:
        work=Path(tmp);old=old_studio(work,registration['baseline']);rows=[]
        for side in registration['longSides']:
            previous=reconstruct(old,source,work,side)
            if side==registration['longSides'][0]:
                current=work/'Tux.svgrig.json'
                with local_editor(browser,HERE/'examples/mouse-head.svgrig.json') as editor:
                    with editor.expect_download(timeout=120000) as dl:editor.locator('input[data-image]').set_input_files(source)
                    dl.value.save_as(current)
            else:current=reconstruct(HERE,source,work,side)
            before,_=paint(browser,work,previous);after,count=paint(browser,work,current,edit=True)
            size=tuple(reversed(after.shape[:2]))
            with Image.open(source) as raw:reference=np.array(raw.convert('RGBA').resize(size,Image.Resampling.LANCZOS))
            row={'size':size,'paths':count,'baseline':errors(reference,before),'current':errors(reference,after)}
            assert row['baseline']['alphaMax']==255 and row['current']['alphaMax']==0 and row['current']['colorVisibleMae']<=5,row
            if side==registration['longSides'][0]:
                copy=Image.new('RGB',(size[0]*3,size[1]),'#528092')
                for i,r in enumerate((before,reference,after)):
                    im=Image.fromarray(r.astype('uint8'));copy.paste(im,(i*size[0],0),im)
                copy.save(out/'comparison.png')
                (out/'editable.svgrig.json').write_bytes(current.read_bytes())
            rows.append(row)
        result={'sourceSha256':registration['sha256'],'browser':browser.version,'cases':rows,'controls':controls(browser,work),
                'savedReopenedRgbaExact':True,'undoRedoExact':True,'embeddedImageCount':0,'humanOperationSeconds':None}
    (out/'checks.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf8',newline='\n');print(json.dumps(result))


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('out',type=Path);verify(ap.parse_args().out.resolve())
