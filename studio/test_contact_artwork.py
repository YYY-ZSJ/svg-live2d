"""Replay independent hand/leg controls on registered layers and on a distributable sewing study."""
import argparse
import json
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from contact_case import FOLDER, P, PARTS, authored_faults, repairs, source_model
from contact_measure import grade, probes, semantic
from observe import browser_for, open_page, pack
from test_creation_chain import batch, dispatch
from test_export_media import difference
from verify_head import sheet

PEAKS=[0,.5,1.5,2.5,3.5,4]
VIEWS={'grip':[535,453,373,352],'knee':[555,807,261,265]}

def write(path,data,pretty=True):
    path.write_text(json.dumps(data,ensure_ascii=False,indent=2 if pretty else None,separators=None if pretty else (',',':'))+'\n',encoding='utf8',newline='\n')

def summary(result):
    conditions={}
    for key,c in result['conditions'].items():
        conditions[key]={k:v for k,v in c.items() if k!='contacts'}
        conditions[key]['anchors']=[{'index':i+1,**v} for i,v in enumerate(c['contacts'].values())]
    numeric={k:len(v) if isinstance(v,list) else v for k,v in result['inputs'].items()}
    semantic={k:{name:n for name,n in row.items() if name!='rows'} for k,row in result['semantic'].items()}
    return {**result,'conditions':conditions,'semantic':semantic,'inputs':numeric}

def check(page,rows,reviewed=()):
    times=[i/P['action']['fps'] for i in range(P['action']['samples'])]
    spec={'schema':1,'commands':[],'times':times,'audit':{'tolerance':P['surfaceTolerance'],'contacts':[r[0] for r in rows]}}
    return grade(page.evaluate('s=>studio.auditMotion(s)',spec),rows,reviewed)

def pictures(page):
    # Keep the full production SVG stage and the same pixel scale; change only the camera for each ROI.
    return {key:page.evaluate("""async ([view,times])=>{
      const {openExportFrame}=await import('studio/export-frame.mjs'),f=await openExportFrame(studio.snapshot(),
        {view,width:view[2],height:view[3]});try{const images=[];for(const t of times)images.push((await f.pixels(t)).toDataURL());return images;}
      finally{f.close();}}""",[view,PEAKS]) for key,view in VIEWS.items()}

def rgba(data):
    from base64 import b64decode
    from io import BytesIO
    return np.asarray(Image.open(BytesIO(b64decode(data.split(',')[1]))).convert('RGBA')).astype('int16')

def compare(out,prior,after,unbound):
    result={}
    for region in VIEWS:
        fixed=[rgba(v) for v in after[region]];broken=[rgba(v) for v in prior[region]]
        result[region]={'restVersusSource':difference(fixed[0],rgba(unbound[region][0])),
                        'closedLoopPixels':difference(fixed[0],fixed[-1]),
                        'changesAtPeaks':[difference(a,b)['over8'] for a,b in zip(broken,fixed)]}
        i=1 if region=='grip' else 2
        def paint(arr):
            im=Image.fromarray(arr.astype('uint8'));bg=Image.new('RGB',im.size,'#efeeeb');bg.paste(im,mask=im.getchannel('A'));return bg
        sheet(out/(region+'-comparison.png'),[(t,paint(a)) for t,a in [('原稿中性',fixed[0]),('错误归属',broken[i]),('修复后同帧',fixed[i])]],VIEWS[region][2])
    return result

def auto_commands(page,targets):
    return page.evaluate("""ids=>{const s=document.querySelector('#drawing svg'),rest=s.getScreenCTM().inverse();
      return ids.map(target=>{const n=s.getElementById(target),r=n.getBBox(),m=rest.multiply(n.getScreenCTM());
        return {op:'skin.auto',value:{id:'skin/'+target,target},bounds:[r.x,r.y,r.width,r.height],
          localToRoot:[m.a,m.b,m.c,m.d,m.e,m.f],cols:2,rows:2,influences:4,falloff:2};});}""",targets)

def ui_change(page,c):
    page.get_by_text('修正部件的接触绑定',exact=True).click()
    el=lambda k:page.locator('[data-cb="'+k+'"]')
    el('part').select_option(c['id']);el('target').select_option(c['target'])
    el('mode').select_option('rigid');el('bone').select_option(c['binding']['bone']);el('note').fill(c['note'])
    original=page.evaluate('studio.replayIdentity()')
    el('preview').click();assert page.evaluate('studio.snapshot().revision')==original['revision']
    assert page.evaluate('studio.replayIdentity().revision')==original['revision']+1
    el('cancel').click();assert page.evaluate('studio.replayIdentity()')==original
    el('apply').click();assert page.evaluate('studio.replayIdentity().revision')==original['revision']+1

def repair(page,auto,ui=False,selected=None):
    minimal=page.evaluate('()=>{const m=studio.snapshot();return {rig:m.rig,structure:{parts:m.structure.parts.map(p=>({id:p.id}))}}}')
    commands,counts=repairs(minimal,auto,selected)
    if ui:
        dispatch(page,batch(*commands[:-1]));ui_change(page,commands[-1])
    else:dispatch(page,batch(*commands))
    return counts

def run(browser,tmp,out,src,private):
    m=source_model(src,private,tmp);m['title']='夹点、衣片与交叉腿 · 接触绑定回归'
    source=tmp/'seed.json';write(source,m,False);entry=tmp/'seed.html';pack(source,entry,'editor')
    p=open_page(browser,entry,(1010,850),False);rows=probes(private);out.mkdir(parents=True,exist_ok=True)
    log=lambda stage:print(('私有' if private else '公开')+' '+stage,flush=True)
    analysis=semantic(p);log('源标签和匿名结构已检查')
    reference={s['target'] for s in m['rig']['skins']}
    targets=[n[1]['id'] for n in m['source']['svg'][2:] if isinstance(n,list) and n[0]=='g' and n[1]['id'] not in reference]
    eight=[t for _,_,ts in PARTS for t in ts];four=P['fourObjectOrder']
    solve=auto_commands(p,targets);origin=pictures(p)
    dispatch(p,batch({'op':'structure.analyze'},*authored_faults()))
    write(out/'faults.svgrig.json',p.evaluate('studio.snapshot()'),False)
    a=check(p,rows);log('A '+str(a['correct']));before=pictures(p)
    budget=repair(p,False,ui=not private);b=check(p,rows,eight);log('B '+str(b['correct']))
    if b['correct']!=b['total'] or b['diagnostics']:
        write(out/'diagnose-b.json',b);raise AssertionError((b['correct'],b['total'],b['diagnostics'],out))
    fixed=pictures(p);images=compare(out,before,fixed,origin)
    # Exercise the true editor history. A single last UI edit or the whole repair transaction is reversible.
    state=p.evaluate('()=>studio.snapshot().rig');p.locator('#undo').click();assert p.evaluate('()=>studio.snapshot().rig')!=state
    p.locator('#redo').click();assert p.evaluate('()=>studio.snapshot().rig')==state
    project=out/'confirmed.svgrig.json';p.evaluate('studio.seek(0)')
    with p.expect_download() as dl:p.locator('#save').click()
    dl.value.save_as(project)
    p.close();entry=out/'editor.html' if private else tmp/'confirmed.html';pack(project,entry,'editor')
    player=out/'player.html' if private else tmp/'player.html';pack(project,player)
    p=open_page(browser,player,(730,620),False);fresh=check(p,rows,eight);assert fresh==b;p.close()
    log('独立播放器、撤销重做及关键局部已核对')
    p=open_page(browser,tmp/'seed.html',(1010,850),False);dispatch(p,batch({'op':'structure.analyze'},*solve))
    c=check(p,rows);log('C '+str(c['correct']))
    c4budget=repair(p,True,selected=four);c4=check(p,rows,four);log('C4 '+str(c4['correct']))
    dispatch(p,{'op':'undo'});c8budget=repair(p,True);c8=check(p,rows,eight);p.close();log('C8 '+str(c8['correct']))
    return {'schema':1,'sourceSha256':P['privateSource' if private else 'publicSource']['sha256'],'browser':browser.version,
            'companionSourceSha256':P['privateRepair']['sha256'] if private else None,
            'action':P['action'],'tolerance':P['surfaceTolerance'],'semantic':analysis,
            'inputs':{'referenceDrawings':sorted(reference),'suppliedBones':len(m['rig']['bones']),'automaticWeightTargets':targets,
                      'reviewedTargetsC4':four,'reviewedTargetsBAndC8':eight,'localReviewBudgetB':budget,'localReviewBudgetC4':c4budget,
                      'localReviewBudgetC8':c8budget,'humanMinutes':None},
            'conditions':{'A':a,'B':b,'C':c,'C4':c4,'C8':c8},'images':images,'savedPlayerMatches':True,'undoRedoRestoresRig':True}

if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);ap.add_argument('--private-source',type=Path)
    args=ap.parse_args();out=args.output.resolve()
    with tempfile.TemporaryDirectory() as d,sync_playwright() as api,browser_for(api) as browser:
        result=run(browser,Path(d),out,args.private_source or FOLDER/'sewing-study.svg',bool(args.private_source))
    write(out/'contacts.json',result)
    if args.private_source:write(out/'anonymous.json',summary(result))
