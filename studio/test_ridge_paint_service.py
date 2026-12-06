"""Reveal an independent artist's existing hair surface and a different artist's transparent holes in live Studio."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright
from export_media import export
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from score_hair_continuations import write_json
from test_creation_chain import capture,native_frame
from test_export_media import difference
from test_ridge_review_service import search
from verify_rgb_ridges import STUDY as FEN,insert_disk
from verify_contour_contacts import STUDY as RYGLE


def take(browser,work,original,scene,project,output,disk,pixel_size):
    model=json.loads(project.read_bytes());view={'id':'original-camera','view':model['view'],'width':pixel_size[0],'height':pixel_size[1]}
    scale=model['view'][2]/pixel_size[0];move=2.7*disk[2]*scale
    commands=[{'op':'param.set','id':'lift','value':{'min':0,'max':1,'default':0}},
        {'op':'skeleton.set','value':{'id':'front-motion','x':0,'y':0,'length':1,'angle':0,'drivers':{'x':[{'parameter':'lift','gain':move}]}}},
        {'op':'skin.set','value':{'id':'front-rigid','target':'test-front','weights':{'front-motion':1}}},
        {'op':'motion-settings','duration':2,'loop':True},
        {'op':'track','name':'lift','keys':[[0,0,'linear'],[1,1,'linear'],[2,0]]}]
    subprocess.run(['node',str(HERE/'cli.mjs'),'apply',str(project),'-'],input=json.dumps({'op':'batch','commands':commands}).encode(),stdout=subprocess.DEVNULL,check=True)
    saved=output/'reviewed.svgrig.json';saved.write_bytes(project.read_bytes())
    html=work/'player.html';pack(saved,html);player=open_page(browser,html,tuple(pixel_size),False)
    _,frames=capture(player,work/'frames.zip',view,[i/24 for i in range(49)]+[1.5,1,0])
    player.close();raw=native_frame(browser,original,view);with_front=native_frame(browser,scene,view)
    y,x=np.indices(raw.shape[:2]);cx,cy,r=disk;mask=(x+.5-cx)**2+(y+.5-cy)**2<=r*r
    neutral=difference(frames[0],with_front);peak=difference(frames[24][mask][:,None,:],raw[mask][:,None,:])
    assert neutral['over8']==0 and peak['over8']==0,(neutral,peak)
    assert all(difference(frames[i],frames[j])['max']==0 for i,j in [(0,48),(36,49),(24,50),(0,51)])
    return {'sampleCount':49,'reverseSeeks':3,'frontTravelSvgUnits':move,'originalDiskPx':int(mask.sum()),
            'neutralComparedWithInput':neutral,'peakDiskComparedWithUnoccludedAuthorSvg':peak,'loopMax':0}


def verify(browser,work,original,side,disk,kind,target,output):
    output.mkdir(parents=True,exist_ok=True);scene=work/'scene.svg';project=work/'live.json'
    doc=import_project(original);scale=doc['view'][2]/side
    insert_disk(original,scene,disk,scale);write_json(project,import_project(scene))
    server=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(project),'0'],stdout=subprocess.PIPE,text=True,encoding='utf8')
    try:
        origin=server.stdout.readline().strip();page=browser.new_page(viewport={'width':1170,'height':850});page.goto(origin)
        page.wait_for_function('!!window.studio');page.evaluate('studio.pause()')
        page.get_by_text('检查遮挡下的原生笔触',exact=True).click();page.locator('[data-ss="size"]').fill(str(side))
        page.get_by_text('从整幅像素检查细线遮挡',exact=True).click()
        page.get_by_label('切口观察方式').select_option('contour-contacts')
        report=search(page);assert report['method']=='contour-contacts'
        pairs=[(f,p) for f in report['fronts'] for p in f['accepted']+f['alternatives']]
        ix=next(i for i,(f,p) in enumerate(pairs) if f['visibleFrontId']=='test-front' and p['status']=='inferred' and
                all(piece['visibleOwner']==target for piece in p['pieces']))
        page.locator('[data-r="rows"]').select_option(str(ix));page.locator('[data-r="note"]').fill('测试按作者原画选择被挡发纹，核对实际可见底材')
        with page.expect_response(lambda r:r.url.endswith('/api/command') and r.request.post_data_json.get('op')=='structure.ridgeReview') as saved:
            page.locator('[data-r="save"]').click()
        assert saved.value.ok,saved.value.text()
        page.wait_for_function('studio.snapshot().structure?.ridgeReviews?.length===1')
        with page.expect_response(lambda r:r.url.endswith('/api/command') and r.request.post_data_json.get('op')=='structure.ridgePaint',timeout=90000) as response:
            page.get_by_role('button',name='临时移开前件核对原画').click()
        assert response.value.ok,response.value.text()
        proof=response.value.json();assert proof['status']==kind and proof['target']==target,proof
        page.wait_for_function('!!studio.snapshot().structure.ridgeReviews[0].nativeObservation')
        page.evaluate("studio.dispatch({op:'undo'})");assert not page.evaluate('!!studio.snapshot().structure.ridgeReviews[0].nativeObservation')
        page.evaluate("studio.dispatch({op:'redo'})");page.reload();page.wait_for_function('!!window.studio?.snapshot()?.structure?.ridgeReviews?.[0]?.nativeObservation')
        page.get_by_text('从整幅像素检查细线遮挡',exact=True).click()
        page.wait_for_function("""reason=>document.querySelector('[data-r="info"]').textContent.includes(reason)""",arg=proof['reason'])
        if target:
            page.get_by_role('button',name='选中已核实的现有绘片').click()
            selection=page.evaluate('studio.getSelection()');assert target in selection,selection
        else:assert not page.get_by_role('button',name='选中已核实的现有绘片').is_visible()
        stale=page.evaluate("""async value=>{const r=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({op:'structure.ridgePaintImport',value,expectRevision:studio.snapshot().revision})});
          return [r.status,(await r.json()).error];}""",proof)
        assert stale[0]==400 and '过期' in stale[1],stale
        if target:
            page.get_by_text('检查遮挡下的原生笔触',exact=True).click();page.locator('[data-ss="size"]').fill(str(side))
            page.get_by_label('切口观察方式').select_option('contour-contacts')
            again=search(page)
            assert again['rgbSha256']==report['rgbSha256']
            page.locator('[data-r="rows"]').select_option(str(ix));page.locator('[data-r="note"]').fill('再次整图扫描并保存原画判断')
            page.locator('[data-r="save"]').click()
            page.wait_for_function("studio.snapshot().structure.ridgeReviews[0].note==='再次整图扫描并保存原画判断'")
            assert page.evaluate('studio.snapshot().structure.ridgeReviews[0].nativeObservation')==proof
        source=page.evaluate('studio.snapshot().source')
        assert source==import_project(scene)['source']
        page.close()
    finally:server.terminate();server.wait(timeout=15)
    motion=take(browser,work,original,scene,project,output,disk,report['pixelSize'])
    write_json(output/'checks.json',{'operatorSelectedOneRgbCandidate':True,'callerSuppliedFrontDuringWholeRgbSearch':False,
               'nativeEvidence':proof,'undoRedoReopen':True,'sourceSvgPreserved':True,'selectedExistingLayer':target,
               'rescanPreservesProofChecked':target is not None,'staleObservationRejected':stale,'replay':motion})
    return report['pixelSize']


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);parser.add_argument('--video',action='store_true')
    args=parser.parse_args();takes=[]
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        for original,side,disk,kind,target in [(RYGLE/'rygle.svg',520,[48,108,18],'existing-paint','path12553'),
                                               (FEN/'fen.svg',592,[192,171,16],'transparent-opening',None)]:
            work=Path(tmp)/original.stem;work.mkdir()
            dest=args.output.resolve()/original.stem
            takes.append((dest,verify(browser,work,original,side,disk,kind,target,dest)))
    if args.video:
        for dest,(w,h) in takes:export(dest/'reviewed.svgrig.json',dest/'reveal.mp4',{'format':'mp4','width':w,'height':h,'fps':24})
