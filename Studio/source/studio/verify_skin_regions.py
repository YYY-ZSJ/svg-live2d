"""Build and replay two independently articulated areas of the same compound source paints."""
import argparse
import json
import tempfile
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE, browser_for, open_page, pack
from test_export_media import difference, pixels, run_export, screenshot_surface, truth_page
from verify_head import sheet
from verify_ink_companions import rgb
from verify_structure import command, write


CASE=HERE/'examples/holdout/footwear-context/post-hoc-two-shoes/case.json'
def read(path):
    return json.loads(path.read_bytes())


def configure(tmp,case,src):
    model=import_project(src)
    base=tmp/'base.json';write(base,model)
    view=np.asarray(model['view'],float)
    scale=view[2:]/case['rasterSize']
    def point(v):return (np.asarray(v)*scale+view[:2]).round(6).tolist()
    fixed=case['fixedBone']
    ops=[{'op':'project.set','title':case['title']},{'op':'motion-settings','duration':2,'loop':True},
         {'op':'skeleton.set','value':{'id':fixed,'x':0,'y':0,'angle':0,'length':100}}]
    rows=[]
    for zone in case['zones']:
        bone=zone['bone'];x,y=point(zone['root'])
        ops.extend([{'op':'param.set','id':bone,'value':{'min':-6,'max':6,'label':zone['label'],'unit':'°'},'initial':0},
                    {'op':'skeleton.set','value':{'id':bone,'parent':fixed,'x':x,'y':y,'length':70,'angle':90,
                                                  'drivers':{'angle':[{'parameter':bone,'gain':1}]}}},
                    {'op':'track','name':bone,'keys':[[i/4,a,'linear'] for i,a in enumerate(zone['degrees'])]}])
        box=zone['box'];rows.append({'bone':bone,'box':point(box[:2])+point(box[2:]),'margin':round(zone['margin']*scale[1],6)})
    command(base,ops)
    local={'op':'skin.bindRegions','id':'regions-'+case['target'],'target':case['target'],'fixedBone':fixed,'note':case['basis'],'regions':rows}
    bound=tmp/'paired.svgrig.json';write(bound,read(base));command(bound,[local])
    return base,bound,local


def raw_page(browser,source,view,size):
    page=browser.new_page(viewport=dict(zip(('width','height'),size)))
    page.set_content('<style>html,body{width:100%;height:100%;margin:0}svg{display:block}</style>')
    page.evaluate("""([xml,view])=>{const s=new DOMParser().parseFromString(xml,'image/svg+xml').documentElement;
      s.setAttribute('viewBox',view.join(' '));s.setAttribute('width','100%');s.setAttribute('height','100%');
      document.body.append(document.importNode(s,true));}""",[source.read_text('utf8'),view])
    return page


def crop(a,box):
    x,y,r,b=box
    return a[y:b,x:r]


def contrast(a,b,box):
    delta=np.abs(crop(a,box).astype('int16')-crop(b,box)).max(axis=2)
    return {'maxRGB':int(delta.max()),'pixelsGt8':int((delta>8).sum())}


def validate_vertices(mesh,rest,rows,case,pose,scale):
    points=np.asarray(mesh['surfaceMap']['svg'])
    expected=np.zeros_like(rest)
    centres={z['bone']:np.asarray(z['root'])*scale for z in case['zones']}
    for i,weight in enumerate(rows):
        for bone,factor in weight.items():
            if bone==case['fixedBone']:p=rest[i]
            else:
                c=centres[bone];rad=np.radians(pose[bone]);cs,sn=np.cos(rad),np.sin(rad)
                p=c+np.array([[cs,-sn],[sn,cs]])@(rest[i]-c)
            expected[i]+=factor*p
    return float(np.hypot(*(points-expected).T).max())


def replay(browser,case,src,bound,baseline,tmp,out,size):
    m=read(bound);scale=np.asarray(m['view'][2:])/case['rasterSize']
    ratio=np.asarray(size)/case['rasterSize']
    def rect(v):return np.rint(np.asarray(v)*np.tile(ratio,2)).astype(int).tolist()
    skin=m['rig']['skins'][0];target=case['target'];entry=tmp/'paired-player.html';pack(bound,entry)
    actual=open_page(browser,entry,size);actual.evaluate('studio.seek(0)')
    whole=open_page(browser,baseline,size);whole.evaluate('studio.seek(0)')
    raw=raw_page(browser,src,m['view'],size);rest=rgb(raw)
    assert np.array_equal(rest,rgb(actual))
    # This separate original SVG keeps all author commands and gets a single native rigid matrix.
    raw.evaluate("""()=>{const s=document.querySelector('svg'),g=document.createElementNS(s.namespaceURI,'g');
      [...s.children].forEach(el=>{if(el.localName==='g')g.append(el)});s.append(g);
      window.whole=(angle,root)=>g.setAttribute('transform','rotate('+[angle,...root].join(' ')+')');}""")
    geom="([t,id])=>{const start=performance.now(),q=studio.seek(t),seekMs=performance.now()-start,m=studio.preview(q.pose,{inspectGeometry:true}).modeling;return {seekMs,pose:q.pose,mesh:m.meshes[id],fold:m.folded[id]??[]};}"
    initial=actual.evaluate(geom,[0,target]);world=np.asarray(initial['mesh']['surfaceMap']['svg']);poses=[];strip=[];before=[];animation=[]
    for i in range(49):
        result=actual.evaluate(geom,[i/24,target]);img=rgb(actual);pose=result['pose'];mesh=result['mesh']
        whole.evaluate('t=>studio.seek(t)',i/24);baseline_img=rgb(whole)
        err=validate_vertices(mesh,world,skin['vertexWeights'],case,pose,scale)
        assert err<.001 and not result['fold'],(i,err,result['fold'])
        moved=any(abs(v)>1e-8 for v in pose.values());kind=mesh['rendering']['method']
        assert kind==('bezier-paths' if moved else 'source-affine'),(i,kind)
        row={'frame':i,'pose':pose,'method':kind,'vertexMaxSvg':err,'seekMs':result['seekMs'],
             'fixedBody':contrast(img,rest,rect(case['protected'])),'wholePaintFixedBody':contrast(baseline_img,rest,rect(case['protected'])),'feet':{}}
        for z in case['zones']:
            angle=pose[z['bone']]
            raw.evaluate('([a,p])=>whole(a,p)',[angle,(np.asarray(z['root'])*scale).tolist()])
            ref=rgb(raw);row['feet'][z['bone']]={'vsRest':contrast(img,rest,rect(z['footROI'])),
                'coreVsNativeRotation':contrast(img,ref,rect(z['coreROI'])),
                'wholePaintCoreVsNativeRotation':contrast(baseline_img,ref,rect(z['coreROI']))}
        if size[1]==1024:
            pair=Image.fromarray(crop(img,rect([34,555,279,640])))
            if i in [0,6,18,30,42]:
                name=str(i/24)+' s · '+','.join(str(round(pose[z['bone']]))+'°' for z in case['zones'])
                strip.append((name,pair));before.append((name,Image.fromarray(crop(baseline_img,rect([34,555,279,640])))))
            animation.append(pair.resize((490,170),Image.Resampling.LANCZOS))
        poses.append(row)
    assert np.array_equal(rest,img)
    if size==tuple(case['rasterSize']):assert max(r['fixedBody']['pixelsGt8'] for r in poses)==0
    for z in case['zones']:
        foot=z['bone'];inactive=[r['feet'][foot]['vsRest'] for r in poses if not r['pose'][foot]]
        if size==tuple(case['rasterSize']):assert max(r['pixelsGt8'] for r in inactive)<=4
        assert max(r['feet'][foot]['vsRest']['pixelsGt8'] for r in poses)>500
    if strip:
        sheet(out/'key-poses.png',strip,width=245);sheet(out/'whole-source-poses.png',before,width=245)
        animation[0].save(out/'feet.gif',save_all=True,append_images=animation[1:-1],duration=42,loop=0,disposal=2)
    actual.close();whole.close();raw.close()
    return poses,entry


def inspector(browser,base,expected,cmd,tmp):
    html=tmp/'editor.html';pack(base,html,'editor');page=open_page(browser,html,(1380,960),False)
    root=page.locator('details').filter(has=page.locator('[data-scan]')).first
    root.locator(':scope > summary').click()
    box=root.locator('details').filter(has=page.locator('[data-rs=target]')).first
    box.locator(':scope > summary').click();q=lambda k:box.locator('[data-rs="'+k+'"]')
    q('target').fill(cmd['target']);q('target').press('Tab');q('fixed').select_option(cmd['fixedBone'])
    picker=box.locator('details');picker.locator('summary').click();stage=picker.locator('svg')
    for i,r in enumerate(cmd['regions']):
        q('bone').select_option(r['bone']);a,b=r['box'][:2],r['box'][2:]
        if i==0:
            stage.scroll_into_view_if_needed()
            screen=lambda v:stage.evaluate('(s,p)=>{const v=new DOMPoint(...p).matrixTransform(s.getScreenCTM());return [v.x,v.y]}',v)
            page.mouse.move(*screen(a));page.mouse.down();page.mouse.move(*screen(b),steps=4);page.mouse.up()
            assert len(q('box').input_value().split())==4
        # Enter the exact registered values after the mouse gesture for an identical CLI/UI model.
        q('box').fill(' '.join(map(str,r['box'])));q('margin').fill(str(r['margin']));q('add').click()
    q('note').fill(cmd['note']);q('preview').click();assert not page.evaluate('studio.snapshot().rig.skins?.length')
    q('apply').click();page.wait_for_function('studio.snapshot().rig.skins?.length===1')
    assert page.evaluate('studio.snapshot().rig.skins')==read(expected)['rig']['skins']
    page.locator('#undo').click();page.wait_for_function('!studio.snapshot().rig.skins?.length')
    page.locator('#redo').click();page.wait_for_function('studio.snapshot().rig.skins?.length===1')
    saved=tmp/'ui-saved.json'
    with page.expect_download() as d:page.locator('#save').evaluate('button=>button.click()')
    d.value.save_as(saved);page.close()
    assert read(saved)['source']==read(expected)['source']
    pack(saved,tmp/'ui-player.html');flat=open_page(browser,tmp/'ui-player.html',(313,640));other=open_page(browser,tmp/'paired-player.html',(313,640))
    for t in [0,.25,.75,1.25,2]:
        for p in [flat,other]:p.evaluate('t=>studio.seek(t)',t)
        assert np.array_equal(rgb(flat),rgb(other))
    flat.close();other.close()
    return saved


def export_and_edit(browser,saved,case,entry,tmp):
    original=read(saved);edit=tmp/'recolor.json';write(edit,original)
    command(edit,[{'op':'style','id':case['sharedFill'],'name':'fill','value':'#814c2e'}])
    edited=tmp/'recolor.html';pack(edit,edited);size=tuple(case['rasterSize']);t=1.25
    page=truth_page(browser,edited,size);reference=screenshot_surface(page,t)
    posed=page.evaluate("ids=>Object.fromEntries(ids.map(id=>[id,document.querySelector('svg').getElementById(id).getAttribute('d')]))",case['layers'])
    page.close()
    other=truth_page(browser,entry,size);old=screenshot_surface(other,t);other.close()
    changed=difference(old,reference);assert changed['over8']>100
    export=tmp/'posed.svg';run_export(edit,export,'--width',str(size[0]),'--height',str(size[1]),'--time',str(t))
    parsed=ET.parse(export);ids={n.get('id'):n for n in parsed.iter()}
    assert all(ids[id_].get('d')==d for id_,d in posed.items())
    assert not any(n.tag.endswith('}image') for n in parsed.iter())
    single=browser.new_page(viewport=dict(zip(('width','height'),size)));single.goto(export.as_uri())
    delta=difference(reference,pixels(single.screenshot(omit_background=True)));single.close()
    assert delta['max']==0,delta
    return export,{'sourceStyleEditChanged':changed,'exportedNativePathIds':list(posed),'independentSvgVsRuntime':delta}


def run(out):
    out.mkdir(parents=True,exist_ok=True);case=read(CASE);src=(CASE.parent/case['source']).resolve()
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(folder);base,bound,cmd=configure(tmp,case,src)
        misplaced=tmp/'whole-paint.json';write(misplaced,read(base))
        command(misplaced,[{'op':'skin.set','value':{'id':'whole','target':case['sharedFill'],'weights':{case['zones'][0]['bone']:1}}}])
        baseline=tmp/'whole.html';pack(misplaced,baseline)
        poses,entry=replay(browser,case,src,bound,baseline,tmp,out,tuple(case['rasterSize']))
        high,_=replay(browser,case,src,bound,baseline,tmp,out,(500,1024))
        saved=inspector(browser,base,bound,cmd,tmp);export,edit=export_and_edit(browser,saved,case,entry,tmp)
        assert import_project(src)['source']==read(saved)['source']
        with zipfile.ZipFile(out/'editable.zip','w',zipfile.ZIP_DEFLATED) as z:
            z.write(saved,'student-two-shoes.svgrig.json');z.write(export,'recolored-extreme.svg');z.writestr('CREDITS.txt',case['credit'])
        report={'source':case['source'],'browser':browser.version,'provenance':case['basis'],'uiDragPreviewUndoRedoSaveReopen':True,
                'sourcePreserved':True,'restVsOriginalMaxRGB':0,'endVsStartMaxRGB':0,'humanOperationSeconds':None,'editAndExport':edit,
                'renderedSizes':[[*case['rasterSize']],[500,1024]],'frames':poses,'frames1024':high}
        write(out/'checks.json',report)
        print({k:v for k,v in report.items() if not k.startswith('frames')})


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path)
    run(ap.parse_args().output.resolve())
