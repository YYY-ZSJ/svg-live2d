"""Use live Studio to review a pigment line, check its independent SVG owners, bind, and replay."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import numpy as np
from PIL import Image

from playwright.sync_api import sync_playwright
from import_svg import import_project
from export_media import export
from observe import HERE, browser_for, open_page, pack
from prepare_full_strand_scene import STUDY as JZA
from score_hair_continuations import write_json
from test_creation_chain import capture,native_frame
from test_export_media import difference
from verify_head import sheet


def search(page,local=False):
    with page.expect_response(lambda r:r.url.endswith('/api/command') and r.request.post_data_json.get('op')=='structure.rgbPairs',timeout=120000) as response:
        page.locator('[data-r="local"]' if local else '[data-r="whole"]').click()
    assert response.value.ok,response.value.text()
    value=response.value.json()
    page.wait_for_function("""document.querySelector('[data-r="rows"]').options.length>0""")
    return value


def run(output,video,method='ridges'):
    output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        work=Path(tmp);model=work/'edit.json';write_json(model,import_project(JZA/'full-scene/narrow-band/scene.svg'))
        server=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(model),'0'],stdout=subprocess.PIPE,text=True,encoding='utf8')
        try:
            origin=server.stdout.readline().strip();page=browser.new_page(viewport={'width':1150,'height':810});page.goto(origin)
            page.wait_for_function('!!window.studio');page.evaluate('studio.pause()')
            page.get_by_text('检查遮挡下的原生笔触',exact=True).click();page.locator('[data-ss="size"]').fill('864')
            page.get_by_text('从整幅像素检查细线遮挡',exact=True).click()
            page.get_by_label('切口观察方式').select_option(method)
            expected={'ink-3','ink-7'} if method=='semantic-contacts' else {'ink-10','ink-5'}
            report=search(page)
            def find(report):
                rows=[(f,p) for f in report['fronts'] for p in f['accepted']+f['alternatives']]
                return next((i,f,p) for i,(f,p) in enumerate(rows) if {q['visibleOwner'] for q in p['pieces']}==expected)
            i,front,pair=find(report);rows=page.locator('[data-r="rows"]');rows.select_option(str(i))
            assert page.locator('[data-r="map"] polyline').count()==2
            if method=='semantic-contacts':
                assert pair['semanticEvidence']['status']=='hair-supported'
                assert '头发／头发' in page.locator('details:has(> [data-r="map"]) > [data-r="info"]').inner_text()
            page.locator('[data-r="note"]').fill('在整图同色填片上的两段墨线，隐藏笔路待核对')
            page.locator('[data-r="save"]').click()
            page.wait_for_function('studio.snapshot().structure?.ridgeReviews?.length===1')
            page.evaluate("studio.dispatch({op:'undo'})");assert not page.evaluate("studio.snapshot().structure?.ridgeReviews?.length")
            page.evaluate("studio.dispatch({op:'redo'})");page.reload();page.wait_for_function("!!window.studio?.snapshot()?.structure?.ridgeReviews")
            page.get_by_text('从整幅像素检查细线遮挡',exact=True).click()
            page.wait_for_function("""document.querySelector('[data-r="note"]').value.startsWith('在整图同色')""")
            note=page.locator('[data-r="note"]')
            page.locator('[data-r="decision"]').select_option('plausible');note.fill('保留像素依据，源笔触另行检查');page.locator('[data-r="save"]').click()
            page.wait_for_function("studio.snapshot().structure.ridgeReviews[0].decision==='plausible'")
            page.evaluate("studio.dispatch({op:'structure.analyze'})")
            assert page.evaluate("studio.snapshot().structure.ridgeReviews.length")==1
            page.get_by_text('检查遮挡下的原生笔触',exact=True).click();page.locator('[data-ss="size"]').fill('864')
            xy=page.evaluate("""({report,front})=>{const [x,y,w,h]=report.view,[pw,ph]=report.pixelSize,[px,py]=front.frontPixel;
                const svg=document.querySelector('[data-r="map"] svg'),p=new DOMPoint(x+(px+.5)*w/pw,y+(py+.5)*h/ph)
                  .matrixTransform(svg.getScreenCTM()),b=svg.getBoundingClientRect();return {x:p.x-b.x,y:p.y-b.y};}""",{'report':report,'front':front})
            page.locator('[data-r="map"] svg').click(position=xy)
            page.get_by_label('切口观察方式').select_option(method)
            local=search(page,True);assert local['condition']=='operator-point'
            i,_,_=find(local);rows.select_option(str(i))
            page.locator('[data-r="native"]').click()
            page.wait_for_function("Object.keys(studio.snapshot().structure?.hairTracks?.nativePairScopes??{}).length>0",timeout=90000)
            pairs=page.evaluate('studio.snapshot().structure.connections')
            native=next(c for c in pairs if {c['part'],c['owner']}==expected)
            commands=[{'op':'structure.confirm','id':p,'value':{'kind':'hair'},'note':'测试中对照作者明确的两段发纹'} for p in sorted(expected)]
            commands.extend([{'op':'structure.connection','id':native['id'],'status':'confirmed','note':'对照原始路径确认笔路'},
                {'op':'structure.bindConnection','id':native['id'],'root':'part','parameter':'swing'},
                {'op':'motion-settings','duration':2,'loop':True},
                {'op':'track','name':'swing','keys':[[0,0,'linear'],[.5,14,'linear'],[1,0,'linear'],[1.5,-14,'linear'],[2,0]]}])
            page.evaluate("commands=>studio.dispatch({op:'batch',commands})",commands)
            doc=json.loads(model.read_bytes());assert doc['rig']['curves'][0]['target'] in expected
            keep=output/'rgb-reviewed.svgrig.json';keep.write_bytes(model.read_bytes())
            html=work/'player.html';pack(keep,html);player=open_page(browser,html,(864,634),False)
            view={'id':'full','view':doc['view'],'width':864,'height':634}
            _,frames=capture(player,work/'frames.zip',view,[i/24 for i in range(49)]+[1.5,.5,0])
            neutral=difference(native_frame(browser,JZA/'full-scene/narrow-band/scene.svg',view),frames[0])
            assert neutral['over8']==0,neutral
            assert all(difference(frames[i],frames[j])['max']==0 for i,j in [(0,48),(36,49),(12,50),(0,51)])
            travel=[difference(frames[0],frames[i]) for i in (12,36)]
            assert min(x['over8'] for x in travel)>0
            verts=np.concatenate([np.array(p['points']) for p in pair['pieces']])
            coords=(verts-np.array(doc['view'][:2]))*np.array(report['pixelSize'])/doc['view'][2:]
            low=(coords.min(0)-18).clip(0).astype(int);high=np.minimum(coords.max(0)+18,report['pixelSize']).astype(int)
            def plate(frame):
                rgba=Image.fromarray(frame[low[1]:high[1],low[0]:high[0]].astype('uint8'))
                canvas=Image.new('RGB',rgba.size,'white');canvas.paste(rgba,mask=rgba.getchannel('A'));return canvas
            sheet(output/'bound-poses.png',[(label,plate(frames[i])) for label,i in [('−14°',36),('0°',0),('+14°',12)]],260)
            stale=page.evaluate("""async v=>{const s=studio.snapshot(),r=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},
              body:JSON.stringify({op:'structure.ridgeReview',value:v,expectRevision:s.revision,decision:'uncertain',note:'复核'})});
              return [r.status,(await r.json()).error]}""",doc['structure']['ridgeReviews'][0]['observation'])
            assert stale[0]==400 and '版本' in stale[1],stale
            write_json(output/'editor.json',{'work':'JZA/narrow-band','method':method,'materialVotes':pair.get('semanticEvidence'),
              'autoProposedPairs':sum(len(f['accepted']) for f in report['fronts']),
              'locallySelectedForegroundPoint':True,'operatorSelectedAndConfirmed':sorted(expected),'nativePair':native['id'],
              'undoRedoReopen':True,'retainedReviewAfterNewAnalysis':True,'staleSnapshot':stale,'boundParameter':'swing',
              'rangeDegrees':[-14,14],'frames':49,'backwardRepeatFrames':3,'loopMax':0,'neutralVsSource':neutral,'changedPeakPixels':travel,
              'humanSeconds':None})
        finally:server.terminate();server.wait(timeout=15)
    if video:export(keep,output/'reviewed.mp4',{'format':'mp4','width':864,'height':634,'fps':24})


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);parser.add_argument('--video',action='store_true')
    parser.add_argument('--method',choices=['ridges','semantic-contacts'],default='ridges')
    args=parser.parse_args();run(args.output.resolve(),args.video,args.method)
