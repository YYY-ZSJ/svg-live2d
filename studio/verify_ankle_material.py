"""Compare automatic versus locally assisted shoe/skin material and side on registered native SVGs."""
import argparse
import hashlib
import json
import os
import tempfile
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from verify_structure import command,write
from vision_anime_editor_check import live_server
from vision_footwear import Models,capture_registered,review
from vision_footwear_region_benchmark import part_for_leaf,point_score,registered

PROTOCOL=HERE/'examples/holdout/footwear-context/ankle-review/protocol.json'
NOTE='在完整静止原画上标出鞋口上方的踝点。'


def read(path):return json.loads(path.read_bytes())


def evaluate(project,ref,rgb,codes,table,models,manual_id=None):
    model=read(project);structure=review(model,rgb,codes,table,models);command(project,[{'op':'structure.import','value':structure}]);model=read(project)
    sources=part_for_leaf(model,model['structure']['parts']);origin=np.array(model['view'][:2]);unit=np.array(model['view'][2:])/ref['imageSize']
    points=[];by_label=defaultdict(Counter);by_side=Counter();seen_manual=0
    for p in ref['points']:
        x,y=p['xy'];source=table.get(int(codes[y,x]));assert source==p['source'] and rgb[y,x].tolist()==p['rgb']
        part=sources.get(source);row=point_score(p,part,origin+[x,y]*unit)
        if manual_id and (part or {}).get('id')==manual_id:
            seen_manual+=1;assert part['status']=='confirmed' and part['kind']=='skin'
            row.update(material='other',kindScore='wrong' if p['label']=='shoe' else 'correct',decisionBasis='explicit-skin-confirmation')
        else:row['decisionBasis']='inference'
        by_label[p['label']][row['kindScore']]+=1
        if p.get('side'):by_side[row['sideScore']]+=1
        row['axisCandidates']=[a for a in (part or {}).get('anchorCandidates',[]) if a['basis'] in ('reviewed-foot-ankle','predicted-foot-ankle')]
        points.append(row)
    return {'points':points,'byLabel':by_label,'shoeSides':by_side,'directlyConfirmedPoints':seen_manual,
            'modelContext':structure['footwearReview']['context'],'weightHashes':structure['footwearReview']['weightsSha256']}


def editor_ankles(project,positions,work):
    with live_server(project,os.environ.copy()) as url,sync_playwright() as api,browser_for(api) as browser:
        page=browser.new_page(viewport={'width':1200,'height':850});page.goto(url);page.wait_for_function('!!window.studio')
        page.get_by_text('肢体归属与随骨绑定',exact=True).click();page.get_by_text('在原画上确认关节或取局部观察点',exact=True).click()
        field=lambda n:page.locator('[data-lj='+n+']')
        for name,(x,y) in positions.items():
            field('name').select_option(name);field('x').fill(str(x));field('y').fill(str(y));field('note').fill(NOTE);field('save').click()
            page.wait_for_function('n=>studio.snapshot().structure.limbJointReview?.some(r=>r.name===n)',arg=name)
            assert not page.evaluate('studio.snapshot().structure.footwearReview')
        page.locator('#undo').click();page.wait_for_function('studio.snapshot().structure.limbJointReview.length===1')
        page.locator('#redo').click();page.wait_for_function('studio.snapshot().structure.limbJointReview.length===2')
        saved=work/'ui-ankles.json'
        with page.expect_download() as dl:page.locator('#save').evaluate('b=>b.click()')
        dl.value.save_as(saved);page.close();entry=work/'reopened.html';pack(saved,entry);other=open_page(browser,entry,(640,640),False)
        assert other.evaluate('studio.snapshot().structure.limbJointReview')==read(saved)['structure']['limbJointReview'];other.close()
    assert read(project)['structure']['limbJointReview']==read(saved)['structure']['limbJointReview']


def run(out):
    out.mkdir(parents=True,exist_ok=True);models=Models(offline=True)
    for case in read(PROTOCOL)['cases']:
        folder=(PROTOCOL.parent/case['registered']).resolve();ref=registered(folder);src=folder/'source.svg';assert hashlib.sha256(src.read_bytes()).hexdigest()==ref['sourceSha256']
        with tempfile.TemporaryDirectory() as tmp:
            work=Path(tmp);project=work/'character.json';model=import_project(src);write(project,model);command(project,[{'op':'structure.analyze'}]);origin=np.array(model['view'][:2]);unit=np.array(model['view'][2:])/ref['imageSize']
            rgb,codes,table,captures=capture_registered(project,model['view'],max(ref['imageSize']),ref['rgbSha256'])
            args=(ref,rgb,codes,table,models);scored={'automatic':evaluate(project,*args)}
            marks={name:(origin+np.array(xy)*unit).tolist() for name,xy in case['joints'].items()}
            if case['name']=='firkin':editor_ankles(project,marks,work)
            else:command(project,[{'op':'structure.limbJoint','name':name,'xy':xy,'note':NOTE} for name,xy in marks.items()])
            scored['twoAnkles']=evaluate(project,*args)
            p=next(p for p in scored['twoAnkles']['points'] if p['xy']==case['skinPoint']);skin=p['part']
            command(project,[{'op':'structure.confirm','id':skin,'value':{'kind':'skin'},'note':'从指定裸踝可见点确认此原稿绘片的皮肤归属。'}]);scored['twoAnklesOneSkin']=evaluate(project,*args,manual_id=skin)
            for side in ('left','right'):
                obs=scored['twoAnkles']['modelContext']['ankles'][side];assert obs['review']['xy']==marks[side+'_ankle'] and obs['basis']=='reviewed-foot-ankle'
            write(out/(case['name']+'.json'),{'case':case['name'],'captures':captures,'marks':marks,'confirmedSkinPart':skin,'stages':scored,'uiUndoRedoSaveReopen':case['name']=='firkin','actualHumanSeconds':None})


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);run(parser.parse_args().output)
