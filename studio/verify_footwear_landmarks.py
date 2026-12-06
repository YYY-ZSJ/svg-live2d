"""Check projected ankle ambiguity and retained source observations in the actual editor."""
import argparse
import hashlib
import json
import os
import tempfile
import zipfile
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from verify_structure import command,write
from vision_anime_editor_check import live_server
from vision_footwear import Models,capture_registered,review
from vision_footwear_region_benchmark import part_for_leaf
from verify_footwear_skin_evidence import archived_detector

ROOT=HERE/'examples/holdout/footwear-context/landmark-overlap'


def score(m,ref,result,codes,table):
    leaves=part_for_leaf(m,result['parts']);joints=result['footwearReview']['context']['ankles'];rows={}
    for name,xy in ref['anklesInOriginalPixels'].items():
        raw=joints.get(name.split('_')[0]);part=leaves.get(table.get(int(codes[xy[1],xy[0]])),{})
        material=part.get('footwearReview',{})
        err=float(np.linalg.norm(np.asarray(raw['xy'])-xy)) if raw else None
        rows[name]={'sourceAtMark':part.get('id'),'reference':xy,'observation':raw,'errorPixels':err,
                    'withinRegisteredDistance':bool(err is not None and err<=.04*np.linalg.norm(ref['raster'])),
                    'material':material.get('decision'),'side':material.get('sideHypothesis'),
                    'skinWitness':material.get('skinPaintEvidence')}
    return rows


def check_editor(project,ref,positions,work,out):
    with live_server(project,os.environ.copy()) as url,sync_playwright() as api,browser_for(api) as b:
        p=b.new_page(viewport={'width':1200,'height':920},accept_downloads=True);p.goto(url);p.wait_for_function('!!window.studio')
        p.get_by_text('肢体归属与随骨绑定',exact=True).click()
        p.get_by_text('在原画上确认关节或取局部观察点',exact=True).click()
        field=lambda k:p.locator('[data-lj="'+k+'"]')
        summary=p.evaluate('studio.snapshot().structure.footwearReview.context')
        for count,(name,xy) in enumerate(positions.items(),1):
            field('name').select_option(name);message=field('status').inner_text()
            side=name.split('_')[0]
            if side in summary['ankles']:assert '鞋面复核的原始踝点' in message
            assert ('两个模型踝点' in message)==(summary['anklePair'].get('distinguishable') is False)
            if count==1:field('board').screenshot(path=str(out/'automatic.png'))
            field('x').fill(str(xy[0]));field('y').fill(str(xy[1]))
            field('note').fill('在完整静止原画上估计靴筒或小腿与足部相接处。');field('save').click()
            p.wait_for_function('n=>studio.snapshot().structure.limbJointReview?.length===n',arg=count)
            assert not p.evaluate('studio.snapshot().structure.footwearReview')
        old=p.evaluate('studio.snapshot().structure.lastFootwearLandmarks');assert old['space']=='svg-rest-user'
        assert all(old['joints'][s+'_ankle']['captureXY']==v['xy'] for s,v in summary['ankles'].items())
        p.locator('#undo').click();p.wait_for_function('studio.snapshot().structure.limbJointReview.length===1')
        p.locator('#redo').click();p.wait_for_function('studio.snapshot().structure.limbJointReview.length===2')
        field('board').screenshot(path=str(out/'reviewed.png'))
        saved=work/'corrected.json'
        with p.expect_download() as dl:p.locator('#save').evaluate('b=>b.click()')
        dl.value.save_as(saved);p.close()
        entry=work/'reopened.html';pack(saved,entry,'editor');p=open_page(b,entry,(720,640))
        reopened=p.evaluate('studio.snapshot().structure');p.close()
        assert reopened['lastFootwearLandmarks']==old
        assert {r['name']:r['xy'] for r in reopened['limbJointReview']}==positions
    return saved


def run(out):
    protocol=json.loads((ROOT/'protocol.json').read_bytes());old=archived_detector(protocol['baselineCommit']);models=Models(offline=True)
    for ref in protocol['cases']:
        name=ref['name'];src=ROOT/ref['source'];dest=out/name;dest.mkdir(parents=True,exist_ok=True)
        assert hashlib.sha256(src.read_bytes()).hexdigest()==ref['sourceSha256']
        with tempfile.TemporaryDirectory() as folder:
            work=Path(folder);p=work/'project.json';m=import_project(src);write(p,m);command(p,[{'op':'structure.analyze'}]);m=json.loads(p.read_bytes())
            rgb,codes,table,captures=capture_registered(p,m['view'],max(ref['raster']),ref['rgbSha256']);args=(rgb,codes,table,models)
            initial,current=old(m,*args),review(m,*args)
            stages={k:score(m,ref,result,codes,table) for k,result in [('baseline',initial),('automatic',current)]}
            command(p,[{'op':'structure.import','value':current}])
            scale=np.asarray(m['view'][2:])/ref['raster'];origin=np.array(m['view'][:2])
            positions={n:(origin+xy*scale).tolist() for n,xy in ref['anklesInOriginalPixels'].items()}
            saved=check_editor(p,ref,positions,work,dest)
            corrected=json.loads(saved.read_bytes());new=review(corrected,*args)
            stages['twoReviewedPoints']=score(corrected,ref,new,codes,table)
            command(saved,[{'op':'structure.import','value':new}]);final=json.loads(saved.read_bytes())
            assert 'lastFootwearLandmarks' not in final['structure'] and final['source']==m['source']
            for side,mark in new['footwearReview']['context']['ankles'].items():
                assert mark['modelObservation']==current['footwearReview']['context']['ankles'].get(side)
            with zipfile.ZipFile(dest/'editable.zip','w',zipfile.ZIP_DEFLATED) as z:
                z.write(saved,'two-reviewed-ankles.svgrig.json');z.writestr('CREDITS.txt',str(ref.get('sourceUrl','https://openclipart.org/detail/282747'))+' · Openclipart CC0')
            pairs=[r['footwearReview']['context']['anklePair'] for r in (current,new)]
            write(dest/'result.json',{'sourceSha256':ref['sourceSha256'],'captureSha256':captures,'raster':ref['raster'],
                  'pairBeforeAndAfterReview':pairs,'stages':stages,'editorUndoRedoDownloadReopen':True,'manualPoints':2,'humanOperationSeconds':None})
            print(name,pairs,flush=True)


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);run(ap.parse_args().output)
