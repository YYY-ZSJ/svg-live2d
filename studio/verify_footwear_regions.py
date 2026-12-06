"""Replay model-proposed bilateral windows both on their source paint and on a reviewed paint stack."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import zipfile

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE, browser_for, open_page, pack
from verify_head import sheet
from verify_ink_companions import rgb
from verify_footwear_edit import mixed_source_edit
from verify_skin_regions import CASE, configure, contrast, crop, raw_page, read
from verify_structure import command, write


def by_side(candidate):
    return {r['side']:r for r in candidate['regions']}


def conditions(work,case,source):
    imported=work/'source.json'; write(imported,import_project(source)); command(imported,[{'op':'structure.analyze'}])
    measured=work/'measured.json'
    subprocess.run(['node',str(HERE/'cli.mjs'),'review-footwear',str(imported),str(measured)],check=True,stdout=subprocess.DEVNULL)
    structure=read(measured);part=next(p for p in structure['parts'] if p['id']==case['sharedFill']);r=part['footwearReview']
    assert r['sideReason']=='both-sides-in-source-paint' and not r['sideHypothesis']
    assert not any(a['basis']=='predicted-foot-ankle' for a in part.get('anchorCandidates',[]))
    command(imported,[{'op':'structure.import','value':structure}]); base,manual,_=configure(work,case,source)
    rows={'oldAbstained':(base,[z['bone'] for z in case['zones']]),'manual':(manual,[z['bone'] for z in case['zones']])}
    by_part={p['id']:p.get('footwearReview') for p in structure['parts']}
    assert by_part['path3006']['decision']=='other' and 'bilateral' not in by_part['path3006']
    view=read(imported)['view'];unit=np.array(view[2:])/case['rasterSize']
    roots={side:(np.asarray(z['root'])*unit+view[:2]).round(6).tolist() for side,z in zip(('right','left'),case['zones'])}
    for name,target in [('sourcePaint',None),('reviewedStack',case['target']),('reviewedAnkles',case['target'])]:
        project=work/(name+'.json');write(project,read(imported))
        bind={'op':'structure.bindFootRegions','id':part['id'],'note':'后验对照：检查源鞋面和叠绘范围'}
        if target:bind['target']=target
        if name=='reviewedAnkles':bind['roots']=roots
        command(project,[bind]);m=read(project)
        sides={b['evidence']['side']:b['id'] for b in m['rig']['bones'] if b.get('evidence')}
        bones=[sides['right'],sides['left']];ops=[{'op':'motion-settings','duration':2,'loop':True}]
        ops.extend({'op':'track','name':id,'keys':[[i/4,a,'linear'] for i,a in enumerate(z['degrees'])]}
                   for z,id in zip(case['zones'],bones));command(project,ops);rows[name]=(project,bones)
    return imported,rows,r['bilateral']


def inspect_editor(browser,source,expected,case,out,work):
    entry=work/'editor.html';pack(source,entry,'editor');page=open_page(browser,entry,(1280,960),False)
    panel=page.locator('details').filter(has=page.locator('[data-scan]')).first;panel.locator(':scope > summary').click()
    panel.locator('[data-part]').select_option(case['sharedFill'])
    pair=panel.locator('details').filter(has=page.locator('[data-pair="apply"]')).first
    pair.locator(':scope > summary').click();stage=pair.locator('svg');stage.locator('circle').nth(1).wait_for(state='visible')
    assert stage.locator('circle').count()==2 and stage.locator('rect').count()==2
    stage.screenshot(path=out/'proposed-regions.png');q=lambda name:pair.locator('[data-pair="'+name+'"]')
    assert q('target').input_value()==case['sharedFill'];q('target').select_option(case['target']);q('note').fill('后验对照：检查源鞋面和叠绘范围')
    for bone in read(expected)['rig']['bones']:
        e=bone.get('evidence',{})
        if e.get('axisBasis')!='reviewed-ankle':continue
        side=e['side'];root=e['axis'][0];pair.get_by_label('点选修正的踝点').select_option(side)
        x,y=stage.evaluate('(s,p)=>{const v=new DOMPoint(...p).matrixTransform(s.getScreenCTM());return [v.x,v.y]}',root)
        page.mouse.click(x,y);entry=pair.locator('[data-ankle='+side+']');picked=list(map(float,entry.input_value().split()))
        assert np.linalg.norm(np.asarray(root)-picked)<3, (root,picked)
        entry.fill(' '.join(map(str,root)));entry.press('Tab')
    q('preview').click();assert not page.evaluate('studio.snapshot().rig.skins?.length')
    q('apply').click();page.wait_for_function('studio.snapshot().rig.skins?.length===1')
    assert page.evaluate('studio.snapshot().rig.skins')==read(expected)['rig']['skins']
    page.locator('#undo').click();page.wait_for_function('!studio.snapshot().rig.skins?.length')
    page.locator('#redo').click();page.wait_for_function('studio.snapshot().rig.skins?.length===1')
    save=work/'ui.json'
    with page.expect_download() as dl:page.locator('#save').evaluate('b=>b.click()')
    dl.value.save_as(save);page.close();authored=read(save);reference=read(expected)
    assert authored['source']==reference['source']
    for key,value in reference['rig'].items():
        assert authored['rig'].get(key)==value,(key,authored['rig'].get(key) if key=='bones' else 'saved rig differs',value if key=='bones' else None)
    command(save,[{'op':'motion-settings','duration':2,'loop':True}]+[{'op':'track','name':k,'keys':v} for k,v in reference['animation']['tracks'].items()])
    pack(save,work/'reopened.html');pack(expected,work/'original.html')
    pages=[open_page(browser,work/(n+'.html'),tuple(case['rasterSize'])) for n in ('reopened','original')]
    for t in [0,.25,.75,1.25,2]:
        for p in pages:p.evaluate('t=>studio.seek(t)',t)
        assert np.array_equal(*[rgb(p) for p in pages])
    for p in pages:p.close()
    checks,exported=mixed_source_edit(browser,save,case,work)
    with zipfile.ZipFile(out/'editable.zip','w',zipfile.ZIP_DEFLATED) as z:
        z.write(save,'student-reviewed-feet.svgrig.json');z.write(work/'recolor.json','student-mixed-edited.svgrig.json');z.write(exported,'reviewed-extreme.svg');z.writestr('CREDITS.txt',case['credit']+'\n')
    return checks


def replay(browser,case,src,rows,proposal,work,out,size):
    view=read(rows['manual'][0])['view'];unit=np.array(view[2:])/case['rasterSize'];mult=np.array(size)/case['rasterSize']
    rect=lambda v:np.rint(np.asarray(v)*np.tile(mult,2)).astype(int).tolist()
    pages={}
    for key,(project,_) in rows.items():
        entry=work/(key+'.html');pack(project,entry);pages[key]=open_page(browser,entry,size)
    raw=raw_page(browser,src,view,size);rest=rgb(raw)
    raw.evaluate("""()=>{const s=document.querySelector('svg'),g=document.createElementNS(s.namespaceURI,'g');
      [...s.children].forEach(el=>{if(el.localName==='g')g.append(el)});s.append(g);
      window.native=(a,p)=>g.setAttribute('transform','rotate('+[a,...p].join(' ')+')');}""")
    rows_out=[];stills=[];candidates=by_side(proposal)
    for i in range(49):
        phase={k:page.evaluate('t=>studio.seek(t).pose',i/24) for k,page in pages.items()}
        imgs={k:rgb(page) for k,page in pages.items()}
        if i in (0,48):assert all(np.array_equal(a,rest) for a in imgs.values())
        frame={'frame':i,'body':{k:contrast(a,rest,rect(case['protected'])) for k,a in imgs.items()},'feet':{}}
        for j,(side,zone) in enumerate(zip(('right','left'),case['zones'])):
            angles={k:phase[k][bones[j]] for k,(_,bones) in rows.items()};angle=angles['manual']
            assert all(abs(v-angle)<1e-8 for v in angles.values())
            foot={};core=rect(zone['coreROI']);full=rect(zone['footROI']);pose_root=(np.asarray(zone['root'])*unit+view[:2]).tolist()
            for name,root in [('manualAxisNative',pose_root),('modelAxisNative',candidates[side]['root'])]:
                raw.evaluate('([a,p])=>native(a,p)',[angle,root]);ref=rgb(raw)
                foot[name]={k:contrast(a,ref,core) for k,a in imgs.items()}
            foot['vsRest']={k:contrast(a,rest,full) for k,a in imgs.items()};foot['degrees']=angle;frame['feet'][side]=foot
        if size[1]==640 and i in [6,18,30]:
            region=rect([37,563,275,640]);names={'oldAbstained':'原单轴拒判','manual':'人工范围和轴','sourcePaint':'自动范围·仅源棕色','reviewedStack':'同一候选·人工选绘组','reviewedAnkles':'同一绘组·修正踝点'}
            stills.extend((str(i/24)+'s '+names[k],Image.fromarray(crop(a,region))) for k,a in imgs.items())
        rows_out.append(frame)
    for p in [*pages.values(),raw]:p.close()
    if stills:
        lines=[]
        for j in range(0,len(stills),len(rows)):
            path=work/('strip'+str(j)+'.png');sheet(path,stills[j:j+len(rows)],width=230)
            with Image.open(path) as im:lines.append(im.copy())
        contact=Image.new('RGB',(lines[0].width,sum(im.height for im in lines)));y=0
        for im in lines:contact.paste(im,(0,y));y+=im.height
        contact.save(out/'scope-and-axis.png')
    return rows_out


def run(out):
    out.mkdir(parents=True,exist_ok=True);case=read(CASE);src=(CASE.parent/case['source']).resolve()
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        work=Path(tmp);base,rows,proposal=conditions(work,case,src);edit=inspect_editor(browser,base,rows['reviewedAnkles'][0],case,out,work)
        result={'sample':'previously seen culturalibre/Student','browser':browser.version,'proposal':proposal,'ankleErrorPixels':{},'frames':{},
                'manualOperationSeconds':None,'sourceAndGroupAreSeparate':True,'uiUndoRedoReopen':True,'sourceEditAndExport':edit}
        view=read(base)['view'];scale=np.array(view[2:])/case['rasterSize']
        for side,zone in zip(('right','left'),case['zones']):
            measured=(np.array(by_side(proposal)[side]['root'])-view[:2])/scale
            result['ankleErrorPixels'][side]=float(np.linalg.norm(measured-zone['root']))
        for size in [tuple(case['rasterSize']),(500,1024)]:
            frames=replay(browser,case,src,rows,proposal,work,out,size)
            for side in ('left','right'):
                def worst(condition):return max(frame['feet'][side]['manualAxisNative'][condition]['pixelsGt8'] for frame in frames)
                assert worst('reviewedAnkles')<worst('reviewedStack')<worst('sourcePaint'),(size,side)
            result['frames'][str(size[1])]=frames
        write(out/'replay.json',result)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);run(parser.parse_args().output)
