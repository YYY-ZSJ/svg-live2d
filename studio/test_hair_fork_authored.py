"""Replay a source-registered author's transparent/gradient fork at 1024 px, 24 fps, both extrema and wrap."""
import argparse
import base64
import gzip
import io
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from observe import browser_for,pack
from hair_fork_fixture import AREA,prepare
from hair_fork_metrics import Probes,premul


def runtime_page(browser,work,file,model,side,ratio=1):
    offline=work/'player.html';pack(file,offline)
    imports=re.search(r'<script type="importmap">.*?</script>',offline.read_text(encoding='utf8'),re.S).group()
    probe=work/'view.html';probe.write_text('<meta charset="utf-8"><style>*{margin:0}#stage{width:100vw;height:100vh}svg{display:block}</style>'+imports+
        '''<div id="stage"></div><script type="module">
import {mountDrawing} from 'studio/runtime.mjs';
import {sample} from 'studio/model.mjs';
window.start=m=>{const r=mountDrawing(document.querySelector('#stage'),m);
  window.frame=t=>{const pose=sample(m,t);const modes=r.draw(pose,{time:t,animation:true,inspectGeometry:true}).modeling;
    let maps=Object.fromEntries(Object.entries(modes.meshes).map(([id,v])=>[id,v.surfaceMap]));
    const sheet=modes.meshes['hair-material'];
    if(sheet){maps={};for(const [name,region] of Object.entries(sheet.curveRegions)){
      const data=sheet.surfaceMap,rows=region.rows;
      const anchors=rows.flatMap(row=>[row[0],row.at(-1)]),inner=rows.flatMap(row=>row.slice(1,-1));
      const ids=[...anchors.slice(0,-2),...inner,...anchors.slice(-2)],index=new Map(ids.map((n,i)=>[n,i]));
      maps[{'shaft':'shaft-surface','left-tip':'left-surface','right-tip':'right-surface'}[name]]={
        source:ids.map(i=>data.source[i]),svg:ids.map(i=>data.svg[i]),triangles:region.faces.map(i=>data.triangles[i].map(n=>index.get(n)))};
    }}
    return {pose,maps,folded:modes.folded};};
};</script>''',encoding='utf8')
    page=browser.new_page(viewport={'width':side,'height':side},device_scale_factor=ratio);page.goto(probe.as_uri());page.wait_for_function('!!window.start')
    page.evaluate('m=>start(m)',model)
    return page,offline


def capture(page):return Image.open(io.BytesIO(page.screenshot(omit_background=True))).convert('RGBA')


def native(browser,file,size):
    page=browser.new_page(viewport={'width':size,'height':size});page.goto(file.as_uri())
    page.evaluate("s=>{document.documentElement.setAttribute('width',s);document.documentElement.setAttribute('height',s);}",size)
    result=capture(page);page.close();return result


def assessment(cfg,result):
    limits=cfg['limits']
    return {'neutralOriginal':result['neutralMaxPremultiplied']<=limits['neutralMaxPremultiplied'],
            'rootSection':result['rootSectionMaxSvg']<=limits['rootAndForkSvg'],'fullFork':result['forkSectionMaxSvg']<=limits['rootAndForkSvg'],
            'materialLandmarks':result['materialP95']<=limits['anchorP95Channels'],
            'opaqueJoint':result['opaqueSeamBelowFloor']==0,'silhouette':not result['silhouetteMisses'] and
            result['silhouetteP95Px']<=limits['edgeP95Px'] and result['silhouetteMaxPx']<=limits['edgePeakPx'],
            'freeTips':result['peakTipTravelSvg']>=limits['farTipTravelSvg'],'wrap':result['loopMax']==0,
            'ordinaryPlayer':max(result['playerDisplayMax'])<=2,'pngExport':max(result['playerExportMax'])<=2,'folds':not result['foldFrames']}


def white(im):
    m=Image.new('RGBA',im.size,(246,242,235,255));m.alpha_composite(im);return m.convert('RGB')


def verify(work,out,assembly):
    cfg,model,file,full=prepare(work,assembly);side=cfg['renderSide'];fps=cfg['fps'];frames=round(cfg['duration']*fps)
    stills={};folds=[];cost=[];player_diffs=[];display_diffs=[]
    ffmpeg=['ffmpeg','-nostdin','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{side}x{side}','-r',str(fps),
            '-i','-','-c:v','libx264','-preset','fast','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',str(work/'fork.mp4')]
    with sync_playwright() as api,browser_for(api) as browser:
        native_large=premul(native(browser,full,side*2));native_small=premul(native(browser,full,side))
        p,offline=runtime_page(browser,work,file,model,side);probe=Probes(cfg,native_large,p.evaluate('frame(0)')['maps'])
        with subprocess.Popen(ffmpeg,stdin=subprocess.PIPE) as video:
            for i in range(frames+1):
                started=time.perf_counter();pose=p.evaluate('t=>frame(t)',i/fps);pic=capture(p)
                cost.append(1000*(time.perf_counter()-started));a=premul(pic)
                probe.measure(a,pose['maps'],i)
                if pose['folded']:folds.append([i,pose['folded']])
                if i in [0,frames//4,3*frames//4,frames]:stills[i]=pic
                if i<frames:video.stdin.write(white(pic).tobytes())
            video.stdin.close()
            if video.wait():raise RuntimeError('FFmpeg 编码未完成')
        p.close()
        player=browser.new_page(viewport={'width':side,'height':side});player.goto(offline.as_uri());player.wait_for_function('!!window.studio')
        player.add_style_tag(content='#board{position:fixed;z-index:20;inset:0;margin:0;width:100vw!important;height:100vh!important;box-shadow:none}#handles{display:none!important}')
        for i in [0,frames//4,3*frames//4]:
            player.evaluate('t=>studio.seek(t)',i/fps)
            shown=0;ref=premul(stills[i])
            for backdrop in [0,255]:
                player.locator('#board').evaluate("(e,n)=>e.style.backgroundColor='rgb('+[n,n,n].join(' ')+')'",backdrop)
                frame=Image.open(io.BytesIO(player.locator('#drawing').screenshot())).convert('RGB')
                expected=ref[:,:,:3]+(255-ref[:,:,3,None])*backdrop/255
                shown=max(shown,float(np.max(abs(np.asarray(frame,dtype=float)-expected))))
            display_diffs.append(shown)
            url=player.evaluate("""async ([t,w])=>{const blob=await studio.exportMedia({format:'png',time:t,width:w,height:w});return await new Promise((ok,no)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=no;reader.readAsDataURL(blob);});}""",[i/fps,side])
            im=Image.open(io.BytesIO(base64.b64decode(url.split(',',1)[1]))).convert('RGBA')
            player_diffs.append(float(np.max(abs(premul(im)-premul(stills[i])))))
        chrome=browser.version
    result=probe.report();rest=premul(stills[0]);diff=np.abs(rest-native_small).max(axis=2)
    result.update({'assembly':assembly,'framesChecked':frames+1,'fps':fps,'renderSide':side,'neutralMaxPremultiplied':float(diff.max()),
                   'neutralPixelsOver4':int(np.sum(diff>4)),'loopMax':float(np.max(abs(rest-premul(stills[frames])))),
                   'playerExportMax':player_diffs,'playerDisplayMax':display_diffs,'foldFrames':folds,'renderReadbackMedianMs':float(np.median(cost)),
                   'renderReadbackP95Ms':float(np.percentile(cost,95)),'browser':chrome,'sourceSha256':cfg['sha256']})
    result['checks']={name:bool(ok) for name,ok in assessment(cfg,result).items()};out.mkdir(parents=True,exist_ok=True)
    (out/'metrics.json').write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
    if probe.seam_failures:
        (out/'seam-failures.json.gz').write_bytes(gzip.compress(json.dumps(probe.seam_failures,separators=(',',':')).encode(),mtime=0))
    shutil.copyfile(file,out/'hair.svgrig.json');shutil.copyfile(work/'fork.mp4',out/'fork.mp4')
    card=Image.new('RGB',(900,300))
    for j,i in enumerate([3*frames//4,0,frames//4]):card.paste(white(stills[i]).resize((300,300),Image.Resampling.LANCZOS),(300*j,0))
    card.save(out/'extremes.png')
    if result['neutralPixelsOver4']:
        # Preserve actual failed locations for diagnosis rather than removing them from scoring.
        diagnostic=np.zeros((side,side,3),dtype=np.uint8);diagnostic[:,:,0]=np.minimum(255,diff*5)
        Image.fromarray(diagnostic).save(out/'neutral-error.png')
    return result


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    parser.add_argument('--assembly',choices=['separate','additive','binary','sheet'],default='separate')
    parser.add_argument('--scope',choices=['all','material'],default='all',help='all 同时验收网页 Canvas PNG。material 验收原稿、动画、发束和真实播放器，仍报告 PNG 差异。')
    args=parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:r=verify(Path(tmp),args.output,args.assembly)
    checks={name:ok for name,ok in r['checks'].items() if args.scope=='all' or name!='pngExport'}
    print(json.dumps(r,ensure_ascii=False));raise SystemExit(0 if all(checks.values()) else 1)
