"""Review a measured hair continuation in the real editor, then test both layers over the complete take."""
import argparse
import copy
import hashlib
from io import BytesIO
import json
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from observe import browser_for,open_page,pack
from score_hair_continuations import CASE_DIR,infer,save_candidate,write_json
from test_export_media import difference,screenshot_surface,truth_page


def exec_cmd(pg,cmd):
    return pg.evaluate('c=>studio.dispatch(c)',cmd)


def error_for(pg,cmd):
    return pg.evaluate("async c=>{try{await studio.dispatch(c);return null}catch(e){return e.message}}",cmd)


def rig(pg):
    return pg.evaluate('studio.snapshot().rig')


def editor(browser,work,model,name):
    html=work/(name+'.html');pack(model,html,'editor')
    pg=open_page(browser,html,(1200,830),False)
    pg.locator('summary').filter(has_text='结构分析与局部确认').click()
    return pg


def exercise(browser,work,doc,out,candidate_id=None):
    pg=editor(browser,work,doc,'make')
    candidate=pg.evaluate("id=>{const c=studio.snapshot().structure.connections;return id?c.find(x=>x.id===id):c[0];}",candidate_id)
    pg.locator('select[data-link]').select_option(candidate['id']);pg.locator('input[data-driver]').fill('swing')
    pg.get_by_role('textbox',name='确认依据',exact=True).first.fill('两段可见线的端点已核对，隐藏段为推测')
    assert pg.locator('[data-hair-picture] svg polyline').count()==2
    bind={'op':'structure.bindConnection','id':candidate['id'],'root':'part','parameter':'swing'}
    assert '确认' in error_for(pg,bind)
    start=pg.evaluate('studio.snapshot().revision')
    pg.locator('[data-hair-preview]').click()
    assert '草案' in pg.locator('#msg').inner_text(),pg.locator('#msg').inner_text()
    assert pg.evaluate('studio.snapshot().revision')==start
    pg.get_by_role('button',name='返回文档',exact=True).click();pg.locator('[data-hair-bind]').click()
    r=rig(pg);assert len(r.get('curves',[]))==len(r.get('meshLinks',[]))==1,pg.locator('#msg').inner_text()
    assert r['curves'][0]['target']==candidate['part'] and r['meshLinks'][0]['target']==candidate['owner']
    pg.locator('[data-hair-withdraw]').click();detached=rig(pg)
    assert not detached['curves'] and not detached['meshLinks']
    exec_cmd(pg,{'op':'undo'});assert rig(pg)==r
    exec_cmd(pg,{'op':'redo'});assert rig(pg)==detached
    exec_cmd(pg,{'op':'undo'});assert rig(pg)==r
    exec_cmd(pg,{'op':'style','id':candidate['part'],'name':'opacity','value':'.55'})
    assert '原稿已改变' in error_for(pg,bind)
    exec_cmd(pg,{'op':'undo'});assert rig(pg)==r
    before=pg.evaluate('studio.snapshot().revision')
    assert '有限数' in error_for(pg,{**bind,'gain':'loud'}) and before==pg.evaluate('studio.snapshot().revision')
    cmds=[{'op':'motion-settings','duration':2,'loop':True},{'op':'track','name':'swing',
          'keys':[[0,0,'linear'],[.5,14,'linear'],[1,0,'linear'],[1.5,-14,'linear'],[2,0]]}]
    exec_cmd(pg,{'op':'batch','commands':cmds})
    raw=pg.evaluate('studio.source()');pg.evaluate('studio.seek(0)')
    with pg.expect_download() as saved:pg.locator('#save').evaluate('b=>b.click()')
    path=out/'reviewed.svgrig.json';saved.value.save_as(path);pg.close()
    pg=editor(browser,work,path,'reopen')
    assert rig(pg)==r and pg.evaluate('studio.source()')==raw
    pg.close()
    return path,candidate


def ambiguous(browser,work,protocol):
    # This hand placement contains two actual alternatives produced by the frozen matcher.
    folder=CASE_DIR/'prepared/hand-left';records,proposals=infer(folder,protocol)
    doc=save_candidate(folder,work,records,proposals,protocol)
    pg=editor(browser,work,doc,'ambiguous')
    choices=pg.evaluate("studio.snapshot().structure.connections.filter(x=>x.hypothesis==='alternative')")
    overlap=next((a,b) for i,a in enumerate(choices) for b in choices[i+1:] if any(x in b['ends'] for x in a['ends']))
    a,b=overlap;pg.locator('select[data-link]').select_option(a['id'])
    assert pg.locator('[data-hair-picture] svg path').count()>=2
    pg.locator('[data-acceptlink]').click()
    fail=error_for(pg,{'op':'structure.connection','id':b['id'],'status':'confirmed'})
    assert '已确认续线' in fail,fail
    pg.locator('[data-hair-withdraw]').click();pg.locator('select[data-link]').select_option(b['id'])
    pg.locator('[data-acceptlink]').click()
    assert pg.evaluate("id=>studio.snapshot().structure.connections.find(c=>c.id===id).status",b['id'])=='confirmed'
    pg.close();return {'alternatives':[a['id'],b['id']],'simultaneousRejected':True,'withdrawAndChooseOther':True}


def missed_pair(browser,work,protocol):
    folder=CASE_DIR/'prepared/hand-right';records,predictions=infer(folder,protocol)
    assert not predictions['ordered'] and not predictions['alternatives']
    # The manually chosen pair comes from the reserved reference, after the frozen automatic score.
    reference=json.loads((folder/'hidden-reference.json').read_bytes());pair=reference[0]['ends']
    pg=editor(browser,work,save_candidate(folder,work,records,predictions,protocol),'omitted')
    pg.locator('summary').filter(has_text='从可见端点补建续线').click()
    selects=[pg.get_by_label('第一段端点',exact=True),pg.get_by_label('第二段端点',exact=True)]
    for select,(trace,end) in zip(selects,pair):select.select_option(label=f'ink-{trace} · {trace} '+('末端' if end else '起端'))
    pg.locator('[data-end-note]').fill('对照保留的作者全发丝，人工补建本次漏配')
    pg.locator('[data-end-save]').click()
    before=pg.evaluate('studio.snapshot().structure.connections')
    assert len(before)==1 and before[0]['hypothesis']=='local-proposal',pg.locator('#msg').inner_text()
    c=before[0];assert pg.locator('select[data-link]').input_value()==c['id']
    pg.locator('[data-hair-bind]').click()
    assert rig(pg)['curves'][0]['evidence']['continuation']==c['id'],pg.locator('#msg').inner_text()
    exec_cmd(pg,{'op':'structure.analyze'})
    current=pg.evaluate("studio.snapshot().structure.connections.find(c=>c.hypothesis==='local-proposal')")
    assert current['currentInference']=='not-reproduced' and current['review']['visibleContours'] and current['status']=='confirmed'
    pg.locator('select[data-link]').select_option(c['id']);pg.locator('[data-hair-withdraw]').click()
    assert not rig(pg)['curves']
    exec_cmd(pg,{'op':'undo'});assert rig(pg)['curves']
    pg.close();return {'case':'hand-right','pairFromOriginalArtistReference':pair,'algorithmOfferedThisPair':False,'manualId':c['id'],
                       'manualAcceptedAndBound':True,'survivesDifferentAnalyzer':True}


def restored_reference(m,c,case,protocol,case_dir):
    truth=json.loads((case_dir/'prepared'/case/'hidden-reference.json').read_bytes())
    pair=next((row for row in truth if sorted(c['ends'])==sorted(row['ends'])),None)
    if not pair:return None
    ref=copy.deepcopy(m)
    def find(n,id_):
        if isinstance(n,str):return None
        if n[1].get('id')==id_:return n
        return next((r for child in n[2:] if (r:=find(child,id_)) is not None),None)
    attrs=find(ref['source']['svg'],c['part'])[1];x,y,w,h=protocol['view'];W,H=protocol['pixels']
    points=[[x+a*w/W,y+b*h/H] for a,b in pair['hiddenPx']]
    # Independent geometric truth, used only by the comparison page. All other strokes remain identical.
    attrs['d']+=' M'+' L'.join(' '.join(f'{z:.5f}' for z in p) for p in points)
    return ref


def isolated_movement(browser,work,m,c,size):
    counts={}
    for target in (c['part'],c['owner']):
        each=copy.deepcopy(m)
        # Keep every bound source object in place, paint just this one stroke and its foreground occluder.
        for child in each['source']['svg'][2:]:
            if isinstance(child,list) and child[1].get('id','').startswith('ink-') and child[1]['id']!=target:
                child[1]['style']='opacity:0!important'
        doc=work/(target+'.json');write_json(doc,each);html=work/(target+'.html');pack(doc,html);pg=truth_page(browser,html,size)
        rest=screenshot_surface(pg,0);counts[target]=[difference(rest,screenshot_surface(pg,t))['over8'] for t in (.5,1.5)]
        pg.close()
    return counts


def playback(browser,work,path,c,protocol,out,*,case_dir=CASE_DIR):
    m=json.loads(path.read_bytes());size=protocol['pixels'];first=None;max_error=0.;travel=[];missing=[];selected=[];previous={}
    case=next(entry['id'] for entry in protocol['cases'] if
              hashlib.sha256((case_dir/'prepared'/entry['id']/'visible.svg').read_bytes()).hexdigest()==m['source']['sha256'])
    html=work/'after.html';pack(path,html);pg=truth_page(browser,html,size,geometry=True)
    original=browser.new_page(viewport={'width':size[0],'height':size[1]},device_scale_factor=1)
    original.goto((case_dir/'prepared'/case/'visible.svg').as_uri())
    rest=np.asarray(Image.open(BytesIO(original.screenshot(omit_background=True))).convert('RGBA'),dtype=np.int32)
    original.close();front=np.asarray(Image.open(case_dir/'prepared'/case/'occluder.png'))==255;front_error=0
    truth=restored_reference(m,c,case,protocol,case_dir);ref=None
    if truth:
        control=work/'complete.json';write_json(control,truth);control_html=work/'complete.html';pack(control,control_html);ref=truth_page(browser,control_html,size)
    for i in [*range(49),36,12,0]:
        t=i/24;modeling=pg.evaluate('t=>renderTruth(t).modeling',t)
        assert not modeling['folded'],(i,modeling['folded'])
        meshes=[modeling['meshes'][c[k]]['surfaceMap'] for k in ('part','owner')]
        coords=[np.array(k['svg']) for k in meshes];max_error=max(max_error,float(np.max(np.abs(coords[0]-coords[1]))))
        height=screenshot_surface(pg,t);front_error=max(front_error,int(np.max(np.abs(height[front]-rest[front]))))
        if first is None:first=height.copy();base=coords[0].copy()
        travel.append(float(np.linalg.norm(coords[0]-base,axis=1).max()))
        if i in (0,12,36,48):
            if i in previous:assert difference(height,previous[i])['max']==0
            else:previous[i]=height.copy()
        if ref:missing.append(difference(height,screenshot_surface(ref,t))['over8'])
        if i in (0,12,36) and len(selected)<3:selected.append(Image.fromarray(height.astype('uint8')))
    loop=difference(first,previous[48]);neutral=difference(first,rest)
    assert loop['max']==0 and neutral['over8']==0 and max_error<1e-8 and max(travel)>1,(neutral,loop,max_error,max(travel))
    sheet=Image.new('RGBA',(size[0]*3,size[1]))
    for i,im in enumerate(selected):sheet.paste(im,(i*size[0],0))
    sheet.save(out/'poses.png');pg.close()
    if ref:ref.close()
    changes=isolated_movement(browser,work,m,c,size)
    assert front_error==0 and all(max(ends)>0 for ends in changes.values()),(front_error,changes)
    return {'opaqueOccluderMaxChannelError':front_error,'isolatedStrokesPixelsOver8AtExtremes':changes,'case':case,'connection':c['id'],'targets':[c['part'],c['owner']],'rangeDegrees':[-14,14],'size':size,
        'sampledPoses':49,'extraSeeks':[1.5,.5,0],'sharedMeshMaxAbsSvg':max_error,'maxTravelSvg':max(travel),
        'neutralVersusInputSvg':neutral,'loop':loop,'truthAddedBehindOccluder':bool(truth),'visibleTruthDifferencePixelsOver8ByFrame':missing}


def verify(out):
    out.mkdir(parents=True,exist_ok=True);protocol=json.loads((CASE_DIR/'protocol.json').read_bytes())
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        work=Path(folder)
        path,c=exercise(browser,work,CASE_DIR/'first-pass/candidates.svgrig.json',out)
        interactions=ambiguous(browser,work,protocol);omitted=missed_pair(browser,work,protocol)
        results=playback(browser,work,path,c,protocol,out)
    write_json(out/'checks.json',{'review':interactions,'manualRecovery':omitted,'playback':results})
    print(json.dumps(results,ensure_ascii=False))


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('out',type=Path);verify(p.parse_args().out)
