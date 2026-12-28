"""Author and replay selected native shoe paints with a reviewed ankle and an independent SVG rotation."""
import argparse
import json
import subprocess
import tempfile
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from test_export_media import difference,pixels,run_export,screenshot_surface,truth_page
from verify_ankle_material import PROTOCOL,NOTE,read
from verify_head import sheet
from verify_ink_companions import rgb
from verify_skin_regions import raw_page
from verify_structure import command,write
from vision_footwear import Models,capture_registered,review
from vision_footwear_region_benchmark import registered

TIMES=[i/12 for i in range(25)]
TRACK=[[0,0,'linear'],[.5,6,'linear'],[1,0,'linear'],[1.5,-6,'linear'],[2,0]]

def prepare(case,work,cache):
    folder=PROTOCOL.parent/case['registered'];ref=registered(folder);src=folder/'source.svg';base=work/'measured.json'
    model=import_project(src);assert model['source']['sha256']==ref['sourceSha256']
    scale=np.asarray(model['view'][2:])/ref['imageSize']
    marks={name:(np.asarray(model['view'][:2])+np.array(xy)*scale).tolist() for name,xy in case['joints'].items()}
    if cache:
        saved=read(cache/(case['name']+'.json'));write(base,saved)
    else:
        write(base,model);command(base,[{'op':'structure.analyze'}])
        a,ids,table,_=capture_registered(base,model['view'],max(ref['imageSize']),ref['rgbSha256'])
        command(base,[{'op':'structure.limbJoint','name':n,'xy':xy,'note':NOTE} for n,xy in marks.items()])
        command(base,[{'op':'structure.import','value':review(read(base),a,ids,table,Models(offline=True))}])
    m=read(base);assert m['source']==model['source'] and {r['name']:r['xy'] for r in m['structure']['limbJointReview']}==marks
    scores=read(PROTOCOL.parent/'reviewed-side'/(case['name']+'.json'))['stages']['twoAnkles']
    registered_ids={p['part'] for p in scores['points'] if p.get('side')=='right' and p['sideScore']=='correct'}
    parts={p['id']:p for p in m['structure']['parts']};chosen=[id for id in parts if id in registered_ids]
    assert set(chosen)==registered_ids and all(parts[i]['footwearReview']['sideHypothesis']=='right' for i in chosen)
    return base,src,ref,chosen,marks['right_ankle']

def bind(browser,base,ids,work):
    expected=work/'cli.json';write(expected,read(base))
    operation={'op':'structure.bindFootStack','side':'right','parts':ids,'note':'核对登记点所在的鞋面和轮廓原件。'}
    command(expected,[operation]);stored=read(expected);entry=work/'editor.html';pack(base,entry,'editor')
    page=open_page(browser,entry,(1250,880),False)
    page.get_by_text('结构分析与局部确认',exact=True).click();page.get_by_text('同侧鞋面共用踝轴',exact=True).click()
    for id in ids:page.locator('[data-paints] input[value="'+id+'"]').check()
    page.locator('[data-shoe-note]').fill(operation['note']);page.locator('[data-shoe-preview]').click()
    assert not page.evaluate('studio.snapshot().rig.skins?.length')
    page.locator('[data-shoe-apply]').click();page.wait_for_function('n=>studio.snapshot().rig.skins?.length===n',arg=len(ids))
    assert page.evaluate('studio.snapshot().rig')==stored['rig']
    page.locator('#undo').click();page.wait_for_function('!studio.snapshot().rig.skins?.length')
    page.locator('#redo').click();page.wait_for_function('n=>studio.snapshot().rig.skins?.length===n',arg=len(ids))
    saved=work/'editable.svgrig.json'
    with page.expect_download() as d:page.locator('#save').evaluate('b=>b.click()')
    d.value.save_as(saved);page.close();assert read(saved)['source']==read(base)['source'] and read(saved)['rig']==stored['rig']
    command(saved,[{'op':'motion-settings','duration':2,'loop':True},{'op':'track','name':'foot-stack-right','keys':TRACK}])
    return saved

def native_rotation(raw,ids,root):
    raw.evaluate("""([ids,root])=>{const svg=document.querySelector('svg'),matrix=e=>DOMMatrix.fromMatrix(e.getScreenCTM()),scene=matrix(svg),items=ids.map(id=>{
      const el=svg.getElementById(id),p=matrix(el.parentElement),parent=scene.inverse().multiply(p);
      return {el,parent,local:p.inverse().multiply(matrix(el)),initial:el.getAttribute('transform')};
    });window.rotateFoot=(angle,count=items.length)=>{const r=new DOMMatrix().translate(...root).rotate(angle).translate(-root[0],-root[1]);
      for(const [i,{el,parent,local,initial}] of items.entries()){if(!angle||i>=count){if(initial===null)el.removeAttribute('transform');else el.setAttribute('transform',initial);}
        else el.setAttribute('transform',parent.inverse().multiply(r).multiply(parent).multiply(local).toString());}}}""",[ids,root])

def replay(browser,src,project,ref,ids,root,work,out):
    m=read(project);size=tuple(ref['imageSize']);entry=work/'player.html';pack(project,entry)
    page=open_page(browser,entry,size);raw=raw_page(browser,src,m['view'],size);native_rotation(raw,ids,root)
    page.evaluate('studio.seek(0)');rest=rgb(raw);assert np.array_equal(rest,rgb(page))
    # The opposite side's measured shoe samples and the upper third of the full picture must remain stationary.
    opposite=[r['xy'] for r in ref['points'] if r.get('side')=='left'];stills=[];rows=[]
    for t in TIMES:
        angle=page.evaluate("t=>studio.seek(t).pose['foot-stack-right']",t);actual=rgb(page)
        raw.evaluate('a=>rotateFoot(a)',angle);expected=rgb(raw);delta=np.abs(actual.astype('int16')-expected).max(axis=2)
        motion=np.abs(actual.astype('int16')-rest).max(axis=2)
        assert not motion[:size[1]//3].any() and all(not motion[y,x] for x,y in opposite)
        raw.evaluate('a=>rotateFoot(a,1)',angle);single=np.abs(rgb(raw).astype('int16')-expected).max(axis=2)
        rows.append({'t':t,'angle':angle,'nativeMax':int(delta.max()),'nativeOver8':int((delta>8).sum()),
                     'singlePaintVsStackOver8':int((single>8).sum()),'movedOver8':int((motion>8).sum())})
        if t in (0,.5,1.5):
            y=max(p['xy'][1] for p in ref['points'] if p['label']=='shoe')
            stills.append((str(angle)+' deg',Image.fromarray(actual[max(0,y-int(size[1]*.15)):,:])))
    assert max(r['movedOver8'] for r in rows)>20 and {r['angle'] for r in rows}>={6,-6} and np.array_equal(rest,actual)
    assert max(r['nativeOver8'] for r in rows)==0 and max(r['singlePaintVsStackOver8'] for r in rows)>20
    sheet(out/'poses.png',stills,width=size[0]);page.close();raw.close()
    return rows

def verify_edit(browser,src,ids,ref,work,out,credit):
    size=tuple(ref['imageSize']);before=work/'player.html';after=work/'edited.html';edited=work/'edited.svgrig.json'
    write(edited,read(src));original=truth_page(browser,before,size);at_peak=screenshot_surface(original,.5);original.close()
    command(edited,[{'op':'style','id':ids[0],'name':'fill','value':'#96502a'}]);pack(edited,after)
    page=truth_page(browser,after,size);style=screenshot_surface(page,.5);page.close()
    target=ids[-1];points=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'points',str(edited),target]))
    vertex=max((p for p in points if p['role']=='end'),key=lambda p:p['y'])
    ys=[p['y'] for p in points];command(edited,[{'op':'point','id':target,'index':vertex['index'],'x':vertex['x'],'y':vertex['y']+.08*(max(ys)-min(ys))}])
    pack(edited,after);page=truth_page(browser,after,size);final=screenshot_surface(page,.5);page.close()
    vector=work/'edited-limit.svg';run_export(edited,vector,'--time','.5','--width',str(size[0]),'--height',str(size[1]))
    single=browser.new_page(viewport=dict(zip(('width','height'),size)));single.goto(vector.as_uri());external=pixels(single.screenshot(omit_background=True));single.close()
    edits={'style':difference(at_peak,style),'point':difference(style,final),'portionVsIndependentSvg':difference(final,external)}
    assert min(edits[k]['over8'] for k in ('style','point'))>0 and edits['portionVsIndependentSvg']['over8']==0,edits
    with zipfile.ZipFile(out/'editable.zip','w',zipfile.ZIP_DEFLATED) as z:
        for f in (src,edited,vector):z.write(f,f.name)
        z.writestr('CREDITS.txt',credit+'\nPublished under CC0. https://openclipart.org/share\n')
    return edits

def run(out,cache):
    for case in read(PROTOCOL)['cases']:
        dest=out/case['name'];dest.mkdir(parents=True,exist_ok=True)
        with tempfile.TemporaryDirectory() as tmp:
            work=Path(tmp);base,src,ref,ids,root=prepare(case,work,cache)
            with sync_playwright() as api,browser_for(api) as browser:
                saved=bind(browser,base,ids,work)
                credit={'firkin':'Cartoon man 15, Firkin (original credited to Pixabay). https://openclipart.org/detail/237788',
                        'j4p4n':'Full Standing Kid, j4p4n. https://openclipart.org/detail/286610'}[case['name']]
                records=replay(browser,src,saved,ref,ids,root,work,dest);edits=verify_edit(browser,saved,ids,ref,work,dest,credit)
                write(dest/'replay.json',{'sourceSha256':ref['sourceSha256'],'size':ref['imageSize'],'selectedNativeIds':ids,
                    'reviewedAnkle':root,'uiPreviewUndoRedoSaveSameAsCli':True,'poseSamples':records,'editAndReopen':edits,
                    'scope':'right foot source paints supported at registered shoe points, all other source paints stationary','actualHumanSeconds':None})

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);p.add_argument('--prepared',type=Path)
    args=p.parse_args();run(args.output,args.prepared)
