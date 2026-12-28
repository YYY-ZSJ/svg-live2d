"""Reveal an independent artist's existing hair surface and a different artist's transparent holes in live Studio."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import xml.etree.ElementTree as ET

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from export_media import export
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from score_hair_continuations import write_json
from test_creation_chain import capture,native_frame
from test_export_media import difference
from verify_head import sheet
from test_ridge_review_service import search
from verify_rgb_ridges import STUDY as FEN,insert_disk
from verify_contour_contacts import STUDY as RYGLE
from verify_semantic_contacts import STUDY as ADAM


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


def edited_take(browser,work,original,scene,project,dest,disk,size,command):
    variant=work/'edit-variant.json';variant.write_bytes(project.read_bytes())
    subprocess.run(['node',str(HERE/'cli.mjs'),'apply',str(variant),'-'],input=json.dumps(command).encode(),stdout=subprocess.DEVNULL,check=True)
    (dest/'edited.svgrig.json').write_bytes(variant.read_bytes())
    view={'id':'original','view':json.loads(variant.read_bytes())['view'],'width':size[0],'height':size[1]}
    def oracle(svg):
        root=ET.parse(svg).getroot();obj=next(x for x in root.iter() if x.get('id')==command['id'])
        obj.set('style',obj.get('style','')+';'+command['name']+':'+command['value']+'!important')
        path=work/(svg.stem+'-edited.svg');path.write_bytes(ET.tostring(root,encoding='utf-8'))
        return native_frame(browser,path,view)
    html=work/'edited-player.html';pack(variant,html);player=open_page(browser,html,tuple(size),False)
    _,frames=capture(player,work/'edited.zip',view,[0,1,2]);player.close()
    y,x=np.indices(frames[0].shape[:2]);cx,cy,r=disk;area=(x+.5-cx)**2+(y+.5-cy)**2<=r*r
    rest=difference(frames[0],oracle(scene));release=difference(frames[1][area][:,None,:],oracle(original)[area][:,None,:])
    changed=difference(frames[0],native_frame(browser,scene,view));loop=difference(frames[0],frames[2])
    assert rest['over8']==0 and release['over8']==0 and changed['over8']>0 and loop['max']==0,(rest,release,changed,loop)
    def plate(frame):
        ra=4*r;cut=frame[max(0,cy-ra):cy+ra,max(0,cx-ra):cx+ra]
        rgba=Image.fromarray(cut.astype('uint8'));base=Image.new('RGB',rgba.size,'white')
        base.paste(rgba,mask=rgba.getchannel('A'));return base
    sheet(dest/'edited-reveal.png',[(label,plate(frame)) for label,frame in [
        ('初始遮挡',native_frame(browser,scene,view)),('原画移开前件',native_frame(browser,original,view)),('修改原稿后播放',frames[1])]],230)
    return {'command':command,'editedNeutralVsNativeSvg':rest,'editedPeakVsNativeSvgInDisk':release,
            'changedRestPixels':changed,'loopMax':loop['max']}


def verify(browser,work,original,side,disk,kind,target,output,method='contour-contacts'):
    output.mkdir(parents=True,exist_ok=True);scene=work/'scene.svg';project=work/'live.json'
    doc=import_project(original);scale=max(doc['view'][2:])/side
    insert_disk(original,scene,disk,scale);write_json(project,import_project(scene))
    server=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(project),'0'],stdout=subprocess.PIPE,text=True,encoding='utf8')
    try:
        origin=server.stdout.readline().strip();page=browser.new_page(viewport={'width':1170,'height':850});page.goto(origin)
        page.wait_for_function('!!window.studio');page.evaluate('studio.pause()')
        page.get_by_text('检查遮挡下的原生笔触',exact=True).click();page.locator('[data-ss="size"]').fill(str(side))
        page.get_by_text('从整幅像素检查细线遮挡',exact=True).click()
        page.get_by_label('切口观察方式').select_option(method)
        report=search(page);assert report['method']==method
        pairs=[(f,p) for f in report['fronts'] for p in f['accepted']+f['alternatives']]
        ix=next(i for i,(f,p) in enumerate(pairs) if f['visibleFrontId']=='test-front' and (method=='semantic-contacts' or p['status']=='inferred') and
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
            page.wait_for_function('id=>studio.getSelection().includes(id)',arg=target)
            selection=page.evaluate('studio.getSelection()');assert target in selection,selection
        else:assert not page.get_by_role('button',name='选中已核实的现有绘片').is_visible()
        stale=page.evaluate("""async value=>{const r=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({op:'structure.ridgePaintImport',value,expectRevision:studio.snapshot().revision})});
          return [r.status,(await r.json()).error];}""",proof)
        assert stale[0]==400 and '过期' in stale[1],stale
        if target:
            page.get_by_text('检查遮挡下的原生笔触',exact=True).click();page.locator('[data-ss="size"]').fill(str(side))
            page.get_by_label('切口观察方式').select_option(method)
            again=search(page)
            assert again['rgbSha256']==report['rgbSha256']
            page.locator('[data-r="rows"]').select_option(str(ix));page.locator('[data-r="note"]').fill('再次整图扫描并保存原画判断')
            page.locator('[data-r="save"]').click()
            page.wait_for_function("studio.snapshot().structure.ridgeReviews[0].note==='再次整图扫描并保存原画判断'")
            assert page.evaluate('studio.snapshot().structure.ridgeReviews[0].nativeObservation')==proof
        reviewed=page.evaluate('studio.snapshot().structure.ridgeReviews[0]')
        strict_check=None
        if method=='semantic-contacts':
            assert reviewed['observation']['semanticEvidence']==pairs[ix][1]['semanticEvidence']
            assert reviewed['semanticHair']=='unknown'
            page.get_by_label('切口观察方式').select_option('semantic-supported')
            strict=search(page);candidates=[p for f in strict['fronts'] for p in f['accepted']]
            assert all(p['semanticEvidence']['status']=='hair-supported' for p in candidates)
            assert len(candidates)==sum(p['semanticEvidence']['status']=='hair-supported' for f in report['fronts'] for p in f['accepted'])
            assert len(pairs)==sum(len(f['accepted'])+len(f['alternatives']) for f in strict['fronts'])
            strict_check={'retainedCandidates':len(candidates),'allReviewable':len(pairs)}
        source=page.evaluate('studio.snapshot().source')
        assert source==import_project(scene)['source']
        edit=None;changed_source=None
        if method=='semantic-contacts':
            edit={'op':'style','id':target,'name':'stroke','value':'#8055b9'}
            page.evaluate('c=>studio.dispatch(c)',edit)
            changed_source=page.evaluate("""async review=>{const r=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},
              body:JSON.stringify({op:'structure.ridgePaint',review,expectRevision:studio.snapshot().revision})});
              return [r.status,(await r.json()).error];}""",reviewed['id'])
            assert changed_source[0]>=400 and ('原稿已变化' in changed_source[1] or '重新检查' in changed_source[1]),changed_source
            page.evaluate("studio.dispatch({op:'undo'})")
        page.close()
    finally:server.terminate();server.wait(timeout=15)
    motion=take(browser,work,original,scene,project,output,disk,report['pixelSize'])
    edited=edited_take(browser,work,original,scene,project,output,disk,report['pixelSize'],edit) if edit else None
    write_json(output/'checks.json',{'operatorSelectedOneRgbCandidate':True,'callerSuppliedFrontDuringWholeRgbSearch':False,
               'nativeEvidence':proof,'undoRedoReopen':True,'sourceSvgPreserved':True,'selectedExistingLayer':target,
               'method':method,'selectedCandidateStatus':pairs[ix][1]['status'],'modelMaterial':reviewed['observation'].get('semanticEvidence'),
               'strictHairReview':strict_check,
               'rescanPreservesProofChecked':target is not None,'staleObservationRejected':stale,
               'changedSourceRequiresMeasurement':changed_source,'replay':motion,'sourceEdit':edited})
    return report['pixelSize']


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);parser.add_argument('--video',action='store_true')
    parser.add_argument('--semantic-artist',action='store_true',help='核验带滤镜和渐变的新作者完整角色')
    args=parser.parse_args();takes=[]
    scenarios=[(RYGLE/'rygle.svg',520,[48,108,18],'existing-paint','path12553'),
               (FEN/'fen.svg',592,[192,171,16],'transparent-opening',None)]
    if args.semantic_artist:scenarios=[(ADAM/'schoolgirl.svg',640,[211,161,13],'existing-paint','path12707')]
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        for original,side,disk,kind,target in scenarios:
            work=Path(tmp)/original.stem;work.mkdir()
            dest=args.output.resolve()/original.stem
            method='semantic-contacts' if args.semantic_artist else 'contour-contacts'
            takes.append((dest,verify(browser,work,original,side,disk,kind,target,dest,method)))
    if args.video:
        for dest,(w,h) in takes:
            for project,name in [('reviewed.svgrig.json','reveal.mp4'),('edited.svgrig.json','edited.mp4')]:
                if (dest/project).is_file():export(dest/project,dest/name,{'format':'mp4','width':w,'height':h,'fps':24})
