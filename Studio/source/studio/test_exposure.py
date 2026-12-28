"""Controlled full-layer reference with a real source hole, animated front and back, and a third occluder."""
import argparse
import json
import subprocess
import tempfile
from io import BytesIO
from pathlib import Path

from PIL import Image,ImageChops,ImageDraw,ImageFont
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack,screenshot

RULE={'id':'garment-contact','front':'coat','back':'rear','material':'fabric','roi':[[44,10],[95,10],[95,49],[44,49]],
      'resolution':153,'times':[i/12 for i in range(25)],'evidence':'源分层显示外衣覆盖后片；后片完整参考另存，仅用于评分。'}
ART='''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 230 135"><defs><linearGradient id="silk" x1="15%" y1="0" x2="80%" y2="1" gradientTransform="rotate(-9 .5 .5)"><stop offset="0" stop-color="#8b477d"/><stop offset=".65" stop-color="#e4a97e"/><stop offset="1" stop-color="#f1c985"/></linearGradient></defs>
<rect id="paper" width="230" height="135" fill="#d5dfde"/><g id="garment" transform="translate(27 28)"><g id="rear"><path id="fabric" fill="url(#silk)" fill-rule="evenodd" d="M0 12Q18 -1 46 4L123 9Q138 35 125 55Q66 78 13 59Q-3 42 0 12Z {hole}"/><path id="seam" d="M8 51Q36 68 60 64" stroke="#8c6b70" fill="none"/></g>
<g id="coat"><path id="blue" fill="#29495a" d="M50 0Q91 -6 125 4L139 55Q108 73 95 59L84 66Q69 64 49 54Z"/><path d="M54 6Q83 3 110 6M52 49Q80 58 93 54" fill="none" stroke="#92b9b1"/></g>
<g id="clasp"><path d="M67 15Q69 12 71 15L72 46Q68 48 66 44Z" fill="#deb44f"/></g></g></svg>'''
CURVED='M54 23Q57 13 69 17C75 19 83 12 91 16Q95 33 82 43Q69 49 55 38Q50 30 54 23Z'
STRAIGHT='M53 14H91V46H53Z'


def fixture(tmp,missing,hole,masked=False,mesh=False):
    key='masked' if masked else 'missing' if missing else 'complete';svg=tmp/(key+'.svg')
    art=ART.format(hole=hole if missing else '')
    if masked:
        art=art.replace('</defs>',f'<mask id="source-mask" maskUnits="userSpaceOnUse" x="-4" y="-4" width="150" height="90"><rect x="-4" y="-4" width="150" height="90" fill="white"/><path d="{hole}" fill="black"/></mask></defs>').replace('id="fabric"','id="fabric" mask="url(#source-mask)"')
    svg.write_text(art,encoding='utf-8')
    m=import_project(svg);m['rig']['parameters']={'sweep':{'min':0,'max':1},'shift':{'min':-1,'max':1}};m['pose']={'sweep':0,'shift':0}
    m['rig']['forms']=[{'id':'outer','target':'coat','axes':[{'parameter':'sweep','keys':[0,1]}],'keys':[{'at':[1],'value':{'move':[44,0]}}]},
                       {'id':'inner','target':'rear','axes':[{'parameter':'shift','keys':[-1,0,1]}],'keys':[{'at':[-1],'value':{'move':[-5,-1]}},{'at':[1],'value':{'move':[7,2]}}]}]
    m['animation']={'duration':2,'tracks':{'sweep':[[0,0],[1,1],[2,0]],'shift':[[0,0],[.64,-1],[1.36,1],[2,0]]}}
    if mesh:
        vertices=[[-8,-6],[64,-6],[140,-6],[-8,36],[64,36],[140,36],[-8,84],[64,84],[140,84]]
        triangles=[[0,1,4],[0,4,3],[1,2,5],[1,5,4],[3,4,7],[3,7,6],[4,5,8],[4,8,7]]
        m['rig']['skins']=[{'id':'rear-grid','target':'rear','mesh':{'vertices':vertices,'triangles':triangles}}]
        for shape_key in m['rig']['forms'][1]['keys']:
            direction=shape_key['at'][0]
            shape_key['value']['offsets']=[[direction*12,direction*8] if i==4 else [0,0] for i in range(len(vertices))]
    project=tmp/(key+'.svgrig.json');project.write_text(json.dumps(m),encoding='utf-8');return project


def frame(page,t):
    page.evaluate('t=>studio.seek(t)',t);return Image.open(BytesIO(screenshot(page))).convert('RGB')


def differences(a,b):
    d=ImageChops.difference(a,b);r,g,b=d.split();hist=ImageChops.lighter(ImageChops.lighter(r,g),b).histogram()
    return {'changed':a.width*a.height-hist[0],'over8':sum(hist[9:]),'max':max(k for k,v in enumerate(hist) if v)}


def pick_deformed_material(ui):
    ui.locator('[data-e="back"]').fill('rear')
    surface=ui.evaluate('''()=>{const p=studio.seek(1).pose;
      return studio.preview(p,{time:1,animation:true,inspectGeometry:true}).modeling.meshes.rear.surfaceMap}''')
    capture=ui.locator('[data-e="capture"]');capture.click()
    errors=[]
    for indices in surface['triangles'][1:4]:
        center=lambda points:[sum(points[i][axis] for i in indices)/3 for axis in (0,1)]
        svg=center(surface['svg']);source=center(surface['source'])
        x,y=ui.evaluate('''p=>{const q=new DOMPoint(...p).matrixTransform(document.querySelector('#drawing svg').getScreenCTM());return [q.x,q.y]}''',svg)
        ui.mouse.click(x,y)
        local=json.loads(ui.locator('[data-e="roi"]').input_value())[-1]
        errors.append(max(abs(a-b) for a,b in zip(source,local)))
    capture.click()
    assert len(json.loads(ui.locator('[data-e="roi"]').input_value()))==3
    # Chrome quantizes pointer positions to CSS pixels.
    assert max(errors)<.5,errors
    ui.evaluate('studio.seek(0)')
    return max(errors)


def verify(output,shape):
    output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        tmp=Path(temp);hole=STRAIGHT if shape=='straight' else CURVED;mesh=shape=='mesh'
        missing=fixture(tmp,True,hole,mesh=mesh);full=fixture(tmp,False,hole,mesh=mesh);masked=fixture(tmp,False,hole,True,mesh)
        for role,project in [('before',missing),('complete',full),('editor',missing),('masked',masked)]:pack(project,tmp/(role+'.html'),'editor' if role=='editor' else 'player')
        with sync_playwright() as api,browser_for(api) as browser:
            opened=lambda name:open_page(browser,tmp/(name+'.html'),(460,270),capture=True)
            old,ref=opened('before'),opened('complete');ui=open_page(browser,tmp/'editor.html',(1150,800),capture=False)
            checked=ui.evaluate('r=>studio.exposure(r)',RULE);whole=ref.evaluate('r=>studio.exposure(r)',RULE)
            assert whole['proposal'] is None and whole['missingUnion']==0,whole
            clipped=opened('masked');masked_report=clipped.evaluate('r=>studio.exposure(r)',RULE);clipped.close()
            mask_peak=max(s['maskedGeometry'] for s in masked_report['samples']);assert masked_report['proposal'] is None and masked_report['missingUnion']==0 and mask_peak>1000,masked_report
            assert checked['proposal'] and checked['proposal']['paint']['gradient'] and checked['missingUnion']>1000,checked
            if mesh:assert max(s.get('materialTriangles',0) for s in checked['samples'])>=2,checked['samples']
            assert checked['restCheck']=={'changedPixels':0,'maxError':0}
            assert max(s['otherForeground'] for s in checked['samples'])>100,checked['samples']
            assert checked['unsupported']==0
            # A change earlier in the same transaction also invalidates the sampled geometry.
            rejected=ui.evaluate('''c=>{try{studio.dispatch({op:'batch',commands:[{op:'pose',values:{sweep:0.1}},{op:'exposure.apply',candidate:c,note:'stale'}]});return false;}catch{return studio.snapshot().revision===c.sourceRevision;}}''',checked);assert rejected
            ui.locator('details').filter(has=ui.locator('[data-e="analyze"]')).locator('summary').click()
            pick_error=pick_deformed_material(ui) if mesh else None
            values={**RULE,'roi':json.dumps(RULE['roi']),'times':','.join(map(str,RULE['times'])),'note':'固定动作区间，按源渐变和相邻后片确认推定轮廓。'}
            for name,v in values.items():ui.locator(f'[data-e="{name}"]').fill(str(v))
            ui.locator('[data-e="analyze"]').click();ui.locator('[data-e="preview"]:enabled').wait_for();ui.locator('[data-e="preview"]').click()
            ui.wait_for_function("!!document.querySelector('#drawing #garment-contact-completion')");assert not ui.evaluate('studio.snapshot().exposures?.length')
            ui.locator('[data-e="cancel"]').click();ui.locator('[data-e="apply"]').click();ui.wait_for_function('studio.snapshot().exposures?.length===1')
            current=ui.evaluate('studio.snapshot()');assert current['exposures'][0]['inferred']
            assert ui.evaluate("()=>{try{studio.dispatch({op:'delete',id:'garment-contact-completion'});return false;}catch{return !!document.querySelector('#drawing #garment-contact-completion');}}")
            ui.locator('[data-e="remove"]').click();assert not ui.evaluate('studio.snapshot().exposures.length')
            ui.locator('#undo').click();assert ui.evaluate('studio.snapshot().exposures.length')==1
            with ui.expect_download() as d:ui.locator('#save').click()
            saved=output/'已确认补片.svgrig.json';d.value.save_as(saved);ui.close();pack(saved,tmp/'fixed.html');fixed=opened('fixed')
            rest=differences(frame(old,0),frame(fixed,0));assert rest['changed']==0,rest
            amended=fixed.evaluate('r=>studio.exposure(r)',RULE)
            metrics=[]
            video=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-video_size','1380x294','-framerate','24','-i','-','-an','-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',str(output/'同条件补全回放.mp4')],stdin=subprocess.PIPE)
            try:
                labels=['A  缺失原稿','B  已确认的推定补片','C  完整分层参照'];font=ImageFont.truetype('msyh.ttc',14)
            except OSError:
                labels=['A  missing surface','B  inferred patch','C  full-layer reference'];font=ImageFont.load_default()
            try:
                for i in range(48):
                    t=i/24;a,b,c=[frame(p,t) for p in (old,fixed,ref)];before,after=differences(a,c),differences(b,c)
                    metrics.append({'t':t,'before':before,'after':after});sheet=Image.new('RGB',(1380,294),'#f1f2ea');pen=ImageDraw.Draw(sheet)
                    for j,(img,label) in enumerate(zip((a,b,c),labels)):sheet.paste(img,(460*j,24));pen.text((460*j+8,2),label,fill='#263b3f',font=font)
                    video.stdin.write(sheet.tobytes());
                    if i==24:sheet.save(output/'最大显露对照.png')
            finally:video.stdin.close();status=video.wait()
            assert status==0
            peak_before=max(m['before']['over8'] for m in metrics);peak_after=max(m['after']['over8'] for m in metrics)
            assert peak_before>2000 and peak_after<peak_before*.06,(peak_before,peak_after)
            decoded=subprocess.run(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=nb_read_frames','-of','csv=p=0',str(output/'同条件补全回放.mp4')],capture_output=True,text=True,check=True)
            assert int(decoded.stdout.strip())==48
            result={'rule':RULE,'shape':shape,'decodedFrames':48,'rest':rest,'inputSha256':checked['inputSha256'],'candidateRestCheck':checked['restCheck'],'missingUnion':checked['missingUnion'],'remainingMissingUnion':amended['missingUnion'],'completeMissingUnion':whole['missingUnion'],
                    'proposedVertices':checked['proposal']['vertices'],'otherForegroundPeak':max(s['otherForeground'] for s in checked['samples']),'peakPixelsOver8':[peak_before,peak_after],
                    'maskedGeometryPeak':mask_peak,'maskedMissingUnion':masked_report['missingUnion'],'sampledMaterialTriangles':max(s.get('materialTriangles',0) for s in checked['samples']),
                    'panelPreview':True,'removeUndoReopen':True,'frames':metrics}
            if mesh:result['pickedMaterialMaxErrorSvgUnits']=pick_error
            (output/'显露评估.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');return {k:v for k,v in result.items() if k not in ('frames','rule')}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);p.add_argument('--shape',choices=('curved','straight','mesh'),default='curved')
    args=p.parse_args();print(json.dumps(verify(args.output,args.shape),ensure_ascii=False,indent=2))
