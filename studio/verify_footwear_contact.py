"""Compare complete shoes and the fixed ankle seam against registered full-picture observations."""
import argparse
import tempfile
import zipfile
from pathlib import Path
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,open_page,pack
from test_export_media import difference,pixels,run_export,screenshot_surface,truth_page
from verify_ankle_binding import TIMES,native_rotation
from verify_head import sheet
from verify_skin_regions import raw_page,read
from verify_structure import command,write

PROTOCOL=HERE/'examples/holdout/footwear-context/ankle-review/contact/protocol.json'

def subject(case,work):
    ref=read(PROTOCOL.parent/case['registered']/'points.json');size=ref['imageSize']
    with zipfile.ZipFile(PROTOCOL.parent.parent/'stack-replay'/case['name']/'editable.zip') as z:
        source=work/'before.json';source.write_bytes(z.read('editable.svgrig.json'));credits=z.read('CREDITS.txt')
    m=read(source);assert m['source']['sha256']==ref['sourceSha256']
    rig=m['rig'];bone=next(b for b in rig['bones'] if b.get('evidence',{}).get('side')=='right')
    first=bone['evidence']['selected'];parts=[p['id'] for p in m['structure']['parts'] if p.get('footwearReview',{}).get('sideHypothesis')=='right' and
                 any(a['basis']=='reviewed-foot-ankle' for a in p.get('anchorCandidates',[]))]
    scale=np.asarray(m['view'][2:])/size;xy=lambda p:(np.asarray(m['view'][:2])+np.array(p)*scale).tolist()
    contact={'op':'structure.attachFootStack','side':'right','parts':parts,'shared':case['shared'],
             'seam':[xy(v) for v in case['seamPx']],'depth':case['depthPx']*scale[1],
             'note':'原画鞋口处固定，向鞋内连续转为踝骨驱动。共享墨线只在局部随动。'}
    expected=work/'expected.json';write(expected,m);command(expected,[contact]);current=read(expected)
    assert current['pose']==m['pose'] and current['source']==m['source'] and current['animation']==m['animation']
    assert all(b in current['rig']['bones'] for b in rig['bones'])
    all_rigid=work/'all-rigid.json';write(all_rigid,m)
    already={p['id'] for p in first};new=[{'op':'skin.set','value':{'id':bone['id']+'/'+p,'target':p,'weights':{bone['id']:1}}} for p in parts if p not in already]
    if new:command(all_rigid,new)
    return source,expected,all_rigid,contact,bone,[int(v) for v in size],credits

def ui(browser,source,expected,cmd,work):
    entry=work/'editing.html';pack(source,entry,'editor');p=open_page(browser,entry,(1250,880),False)
    p.get_by_text('结构分析与局部确认',exact=True).click();p.get_by_text('同侧鞋面共用踝轴',exact=True).click()
    p.get_by_text('勾选该侧全部候选',exact=True).click();p.get_by_text('固定鞋口并补接共享轮廓',exact=True).click()
    stage=p.locator('svg[aria-label="原画鞋面与所指绘片范围"]');p.locator('[data-shoe-mark]').click();stage.scroll_into_view_if_needed()
    for xy in cmd['seam']:
        x,y=stage.evaluate('(s,p)=>{const a=new DOMPoint(...p).matrixTransform(s.getScreenCTM());return [a.x,a.y]}',xy);p.mouse.click(x,y)
    assert len(p.locator('[data-shoe-seam]').input_value().split())==4
    p.locator('[data-shoe-seam]').fill(' '.join(str(v) for point in cmd['seam'] for v in point))
    p.locator('[data-shoe-depth]').fill(str(cmd['depth']));p.locator('[data-shoe-shared]').fill(' '.join(cmd['shared']))
    p.locator('[data-shoe-note]').fill(cmd['note']);p.locator('[data-shoe-draft]').click();assert not p.evaluate('studio.snapshot().rig.meshLinks?.length')
    p.locator('[data-shoe-attach]').click();p.wait_for_function('studio.snapshot().rig.meshLinks?.length>0')
    assert p.evaluate('studio.snapshot().rig')==read(expected)['rig']
    p.locator('#undo').click();p.wait_for_function('!studio.snapshot().rig.meshLinks?.length');assert p.evaluate('studio.snapshot().rig')==read(source)['rig']
    p.locator('#redo').click();p.wait_for_function('studio.snapshot().rig.meshLinks?.length>0')
    saved=work/'contact.svgrig.json'
    with p.expect_download() as f:p.locator('#save').evaluate('b=>b.click()')
    f.value.save_as(saved);p.close();assert read(saved)['rig']==read(expected)['rig'];return saved

def crop(a,box):
    x,y,r,b=box;return a[y:b,x:r]

def on_white(frame):
    return (frame[:,:,:3]*frame[:,:,3:]+255*(255-frame[:,:,3:])+127)//255

def replay(browser,case,projects,bone,size,work,out):
    m=read(projects[-1]);source=PROTOCOL.parent/case['registered']/'source.svg'
    original=raw_page(browser,source,m['view'],size)
    # Rotate just the root art group(s), in a new SVG, independently of all Studio bones and surfaces.
    root=original.evaluate("""()=>{const svg=document.querySelector('svg'),g=document.createElementNS(svg.namespaceURI,'g');g.id='native-artwork';
      [...svg.children].filter(x=>!['defs','metadata','style','title','desc'].includes(x.localName)).forEach(e=>g.append(e));svg.append(g);return g.id}""")
    pivot=[bone['x'],bone['y']];native_rotation(original,[root],pivot)
    rest=pixels(original.screenshot(omit_background=True));records={};strips=[]
    master=next(s for s in m['rig']['skins'] if any(r['bone']==bone['id'] for r in s.get('regionBinding',{}).get('regions',[])))
    owned=[master['target'],*[link['target'] for link in m['rig']['meshLinks'] if link['source']==master['id']]]
    native_owned=raw_page(browser,source,m['view'],size);native_rotation(native_owned,owned,pivot)
    core_refs={}
    for label,path in zip(('registeredPaints','allCandidatePaints','fixedSeam'),projects):
        entry=path.with_suffix('.html');pack(path,entry);page=truth_page(browser,entry,size);rows=[]
        for t in TIMES:
            # These are the five registered linear keys, sampled over one complete cycle.
            angle=float(np.interp(t,[0,.5,1,1.5,2],[0,6,0,-6,0]))
            if angle not in core_refs:
                refs=[]
                for reference in (original,native_owned):
                    reference.evaluate('a=>rotateFoot(a)',angle)
                    refs.append(crop(pixels(reference.screenshot(omit_background=True)),case['core']).copy())
                core_refs[angle]=(*refs,difference(*refs))
            entire,owned_ref,reference_delta=core_refs[angle]
            actual=screenshot_surface(page,t);lower=crop(actual,case['core'])
            er=difference(entire,lower)
            protection=[difference(crop(actual,b),crop(rest,b)) for b in case['protect']];fixed=max(r['max'] for r in protection)
            neck=crop(actual,case['interiorCollar']);old=crop(rest,case['interiorCollar'])
            holes=int(((neck[:,:,3]<32)&(old[:,:,3]>240)).sum())
            white=int(((on_white(neck).min(axis=2)>247)&(on_white(old).min(axis=2)<=247)).sum())
            rows.append({'t':t,'degrees':angle,'coreOver8':er['over8'],'coreVsNativeOwned':difference(owned_ref,lower),
                         'nativeWholeVsNativeOwned':reference_delta,'protectedMax':fixed,'protected':protection,
                         'newClearCollarPixels':holes,'newWhiteCollarPixels':white})
            if label=='fixedSeam' and t in (.5,1.5):
                rows[-1]['paintMethods']=page.evaluate('t=>Object.fromEntries(Object.entries(renderTruth(t).modeling.meshes).map(([id,v])=>[id,v.rendering?.method]))',t)
            if t in (.5,1.5):
                x,_,r,_=case['core'];strips.append((label+' '+str(angle),Image.fromarray(on_white(actual)[case['protect'][0][3]:,x:r].astype('uint8'))))
            if t in (0,2):assert difference(rest,actual)['max']==0
        page.close();records[label]=rows
    original.close();native_owned.close();sheet(out/'limits.png',strips,width=250)
    return records

def run(out):
    for case in read(PROTOCOL)['cases']:
        dest=out/case['name'];dest.mkdir(parents=True,exist_ok=True)
        with tempfile.TemporaryDirectory() as t,sync_playwright() as api,browser_for(api) as browser:
            work=Path(t);source,expected,all_rigid,cmd,bone,size,credits=subject(case,work)
            saved=ui(browser,source,expected,cmd,work);rows=replay(browser,case,[source,all_rigid,saved],bone,size,work,dest)
            single=work/'limit.svg';run_export(saved,single,'--width',str(size[0]),'--height',str(size[1]),'--time','.5')
            truth=truth_page(browser,saved.with_suffix('.html'),size);reference=screenshot_surface(truth,.5);truth.close()
            p=browser.new_page(viewport=dict(zip(('width','height'),size)));p.goto(single.as_uri());svg=difference(reference,pixels(p.screenshot(omit_background=True)));p.close()
            assert svg['over8']==0,svg
            frames=rows['fixedSeam'];status={'protectedExact':all(r['protectedMax']==0 for r in frames),
                'noNewClearCollarPixels':all(r['newClearCollarPixels']==0 for r in frames),
                'coreMatchesNativeRotationWithin8':all(r['coreOver8']==0 for r in frames)}
            write(dest/'replay.json',{'sourceSha256':read(saved)['source']['sha256'],'parts':cmd['parts'],'shared':cmd['shared'],'seam':cmd['seam'],'sourceSize':size,
                'depth':cmd['depth'],'stages':rows,'fixedSeamChecks':status,'independentExport':svg,'uiPreviewUndoRedoSaveReopen':True,'artistSeconds':None})
            with zipfile.ZipFile(dest/'editable.zip','w',zipfile.ZIP_DEFLATED) as z:
                z.write(saved,saved.name);z.write(single,single.name);z.writestr('CREDITS.txt',credits)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);run(p.parse_args().output)
