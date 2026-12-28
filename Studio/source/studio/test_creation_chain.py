"""Create two editable characters from raw artwork and verify contact, motion, original edits and exports."""
import argparse
import base64
import hashlib
import json
import math
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from ai_matte import isolate_artwork
from ai_proof import capture as proof
from authoring_chain_cases import CASES, COHORT, configure, read, reference
from import_svg import import_project
from observe import browser_for, download_blob_url, open_page, pack
from replay_take import read_report
from test_export_media import difference, pixels, run_export, screenshot_surface, truth_page
from verify_head import sheet


FPS = 12
TIMES = [i/FPS for i in range(2*FPS+1)]
PEAKS = [0, .25, .5, .75, 1.5]
# The outer crossing viewport uses display pixels. Keep the artwork root, including any nested SVG transforms.
SOURCE_ROOT = '#drawing svg:not([data-studio-viewport-crossing])'


def write(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2)+'\n', encoding='utf8')


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def batch(*commands):
    return {'op':'batch','commands':list(commands)}


def dispatch(page, cmd):
    return page.evaluate('c=>studio.dispatch(c)',cmd)


def capture(page, path, view, times, commands=()):
    spec={'schema':1,'commands':list(commands),'views':[view],'times':times}
    url=page.evaluate('async spec=>URL.createObjectURL((await studio.replay(spec)).archive)',spec)
    download_blob_url(page,path,url)
    rows=read_report(path)['views'][0]['frames']
    with zipfile.ZipFile(path) as z:
        return rows,[pixels(z.read(row['name'])) for row in rows]


def local_geometry(page, case, data):
    args=[SOURCE_ROOT,CASES[case]['target'],CASES[case].get('parent'),data['root'],data['tip'],data['region']]
    return page.evaluate("""([selector,id,parent,r,t,[x,y,w,h]])=>{
      const svg=document.querySelector(selector),root=svg.getScreenCTM();
      function toLocal(name,[x,y]){const m=svg.getElementById(name).getScreenCTM().inverse().multiply(root);
        const p=new DOMPoint(x,y).matrixTransform(m);return [p.x,p.y];}
      const a=parent&&toLocal(parent,[x,y]),b=parent&&toLocal(parent,[x+w,y+h]);
      return [toLocal(id,r),toLocal(id,t),parent&&[...a,b[0]-a[0],b[1]-a[1]]];}""",args)


def path_edits(page, c):
    point=page.evaluate("""async ([id,i])=>{const {pointsOf}=await import('studio/path-data.mjs');
      return pointsOf(studio.inspect(id).attrs.d)[i];}""",[c['paint'],c['point']])
    move={'op':'point','id':c['paint'],'segment':point['segment'],'role':point['role'],
          'x':point['x']+c['delta'][0],'y':point['y']+c['delta'][1]}
    return batch(move,{'op':'style','id':c['paint'],'name':'fill','value':c['color']})


def native_frame(browser, src, view, canvas=True, *, exported=False):
    page=browser.new_page(viewport={'width':view['width'],'height':view['height']},device_scale_factor=1)
    page.goto(src.resolve().as_uri())
    if exported:
        # An export already owns its camera. Setting viewBox on a crossing wrapper would project the image twice.
        size=page.evaluate('()=>{const s=document.documentElement;return [s.width.baseVal.value,s.height.baseVal.value]}')
        assert size==[view['width'],view['height']],(src.name,size)
    else:
        page.evaluate("""v=>{const s=document.documentElement;
          s.setAttribute('width',v.width);s.setAttribute('height',v.height);s.setAttribute('viewBox',v.view.join(' '));}""",view)
    if canvas:
        xml=src.read_bytes().decode('utf8') if exported else None
        uri=page.evaluate("""async ([v,xml])=>{
          const blob=new Blob([xml??new XMLSerializer().serializeToString(document.documentElement)],{type:'image/svg+xml'});
          const u=URL.createObjectURL(blob);try{const img=new Image();img.src=u;await img.decode();
            const c=document.createElementNS('http://www.w3.org/1999/xhtml','canvas');c.width=v.width;c.height=v.height;
            c.getContext('2d').drawImage(img,0,0);return c.toDataURL();}finally{URL.revokeObjectURL(u)}}""",[view,xml])
        rgba=pixels(base64.b64decode(uri.split(',')[1]))
    else:
        rgba=pixels(page.screenshot(omit_background=True))
    page.close();return rgba


def observe_points(page, c, coords):
    return page.evaluate("""([selector,id,coords,times])=>times.map(t=>{
      const state=studio.seek(t),s=document.querySelector(selector);
      const m=s.getScreenCTM().inverse().multiply(s.getElementById(id).getScreenCTM());
      return {t,positions:coords.map(([x,y])=>{const p=new DOMPoint(x,y).matrixTransform(m);return [p.x,p.y]}),
        pose:state.pose,physics:state.physics[0],crossings:state.crossings,mask:state.occlusion};})""",
      [SOURCE_ROOT,c['target'],coords,TIMES])


def variants(page, tmp, case, c, data, view, images):
    part='review/'+c['part']
    ops={'bone':{'op':'skin.remove','id':'auto/'+part+'/'+c['target']},
         'shape':{'op':'form.remove','id':'shape-correction'},
         'inertia':{'op':'physics-remove','id':'local-response'},
         'occlusion':{'op':'binding.remove','kind':'crossing' if 'parent' in c else 'occlusion','id':'contact'}}
    sizes={}
    for name,cmd in ops.items():
        _,alternative=capture(page,tmp/(case+name+'.zip'),view,PEAKS,[cmd])
        sizes[name]=[difference(images[round(t*FPS)],a) for t,a in zip(PEAKS,alternative)]
        assert sizes[name][0]['max']==0,(case,name,sizes[name][0])
        assert max(x['over8'] for x in sizes[name])>6,(case,name,sizes[name])
        if name=='occlusion':
            # Both dynamic orders use the registered contact in root coordinates; pixel antialias covers an extra border.
            x,y,w,h=data['region'];vx,vy,vw,vh=view['view'];sx=view['width']/vw;sy=view['height']/vh
            l,r=math.floor((x-vx)*sx)-2,math.ceil((x+w-vx)*sx)+2
            top,b=math.floor((y-vy)*sy)-2,math.ceil((y+h-vy)*sy)+2
            for t,a in zip(PEAKS,alternative):
                base=images[round(t*FPS)].copy();base[max(0,top):max(0,b),max(0,l):max(0,r)]=a[max(0,top):max(0,b),max(0,l):max(0,r)]
                assert difference(base,a)['over8']==0,(case,t,'mask outside confirmed contact')
    return sizes


def verify_movie(tmp, proj, view, opts, images):
    path=tmp/(proj.stem+'-export.mp4')
    run_export(proj,path,*opts,'--fps',str(FPS))
    checked=subprocess.run(['ffprobe','-v','error','-select_streams','v:0','-count_frames','-show_streams',
                            '-of','json',str(path)],capture_output=True,check=True)
    stream=json.loads(checked.stdout)['streams'][0];count=len(images)-1
    assert stream['codec_name']=='h264' and int(stream['nb_read_frames'])==count and float(stream['duration'])==2
    w,h=view['width'],view['height'];assert (stream['width'],stream['height'])==(w,h)
    decoded=subprocess.run(['ffmpeg','-v','error','-i',str(path),'-map','0:v:0','-pix_fmt','rgb24','-f','rawvideo','-'],
                           check=True,capture_output=True)
    frames=np.frombuffer(decoded.stdout,dtype='uint8').reshape(count,h,w,3);worst=0.
    for actual,source in zip(frames,images):
        alpha=source[:,:,3:4];expected=(source[:,:,:3]*alpha+255*(255-alpha)+127)//255
        worst=max(worst,float(np.abs(actual.astype('int32')-expected).mean()))
    assert worst<3,(proj.name,worst)
    dest=proj.with_suffix('').with_suffix('.mp4');shutil.copyfile(path,dest)
    return {'file':dest.name,'frames':count,'seconds':2,'codec':'h264','maxFrameMeanRGBOnWhite':worst}


def verify_still(browser, tmp, proj, view, opts, t, canvas, stage):
    paused=tmp/f'{proj.stem}-{t}s.svg'
    run_export(proj,paused,*opts,'--time',str(t))
    diff=difference(native_frame(browser,paused,view,exported=True),canvas)
    assert diff['mean']<.12 and diff['over8']<100,(paused.name,diff)
    independent=difference(native_frame(browser,paused,view,False,exported=True),stage)
    assert independent['max']==0,(paused.name,independent)
    shutil.copyfile(paused,proj.parent/paused.name)
    return {'file':paused.name,'time':t,'independentSvgDifference':diff,'standaloneSvgVsStage':independent}


def verify_sequences(browser, tmp, proj, html, view, images):
    camera=view.get('view')
    size=(view['width'],view['height'])
    opts=['--width',str(size[0]),'--height',str(size[1])]
    if camera:
        opts.extend(['--view',*map(str,camera)])
    name=proj.stem+('-camera' if camera else '-full')
    legacy=tmp/(name+'-canvas.zip')
    run_export(proj,legacy,*opts,'--fps',str(FPS),'--include-end','--rasterizer','canvas')
    with zipfile.ZipFile(legacy) as z:
        rows=json.loads(z.read('frames.json'))['frames']
        assert [r['time'] for r in rows]==TIMES
        for a,r in zip(images,rows,strict=True):
            assert np.array_equal(a,pixels(z.read(r['name']))),(name,'canvas',r['time'])
    stage=truth_page(browser,html,size,camera,camera=camera is not None)
    native=[screenshot_surface(stage,t) for t in TIMES];stage.close()
    # Read the same pose twice while a layer is crossing, then seek back into it.
    review=open_page(browser,html,size,offline=True)
    isolate_artwork(review)
    for t in (0,.5,.5,1.5,.5):
        shot=np.asarray(proof(review,camera,t,True),dtype='int32')
        err=difference(native[round(t*FPS)],shot)
        assert err['max']==0,(name,'proof',t,err)
    review.close()
    pngs=tmp/(name+'-frames.zip');run_export(proj,pngs,*opts,'--fps',str(FPS),'--include-end')
    with zipfile.ZipFile(pngs) as z:
        rows=json.loads(z.read('frames.json'))['frames']
        assert [r['time'] for r in rows]==TIMES
        for a,r in zip(native,rows):
            err=difference(a,pixels(z.read(r['name'])))
            assert err['max']==0,(name,r['time'],err)
    return opts,native


def verify_export(browser, tmp, proj, view, images, full, original_images):
    html=tmp/(proj.stem+'-display.html');pack(proj,html,'player')
    verify_sequences(browser,tmp,proj,html,full,original_images)
    opts,native=verify_sequences(browser,tmp,proj,html,view,images)
    positive,negative=[verify_still(browser,tmp,proj,view,opts,t,images[round(t*FPS)],native[round(t*FPS)]) for t in (.5,1.5)]
    return {'pngFrames':len(native),'fullAndCameraExact':True,'proofSamplesPerView':5,'sequencePixelExact':True,'legacyReplayMatchesCanvas':True,
            **positive,'oppositeExtreme':negative,'video':verify_movie(tmp,proj,view,opts,native)}


def author(browser, empty, tmp, out, case, registry):
    c=CASES[case];src=COHORT/case/registry['original'];score_file=COHORT/'first-pass'/case/'result.json'
    score_hash=sha(score_file);score=read(score_file)
    assert sha(src)==score['sourceSha256']==registry['originalSha256']
    initial=import_project(src);data=reference(case,initial['view']);w,h=data['size']
    full={'id':'full','width':w,'height':h}
    view={**full,'view':initial['view']}
    credit=' · '.join([registry['author'],registry['license'],registry['sourceUrl']])
    ui=open_page(browser,empty,(1040,820),False);ui.locator('#file').set_input_files(src)
    ui.wait_for_function('x=>studio.snapshot().source.sha256===x',arg=registry['originalSha256'])
    assert ui.evaluate('studio.snapshot().source.svg')==initial['source']['svg']
    base_id=ui.evaluate('studio.replayIdentity()')
    originals=native_frame(browser,src,view)
    _,uncropped=capture(ui,tmp/(case+'-uncropped.zip'),full,[0])
    _,bare=capture(ui,tmp/(case+'-raw.zip'),view,[0])
    native_difference=difference(originals,uncropped[0])
    assert native_difference['max']==0,native_difference
    bare_file=tmp/(case+'-native.json');write(bare_file,initial);bare_html=tmp/(case+'-native.html');pack(bare_file,bare_html)
    surface=truth_page(browser,bare_html,(w,h))
    dom_difference=difference(native_frame(browser,src,view,False),screenshot_surface(surface,0));surface.close()
    assert dom_difference['max']==0,dom_difference
    commands=[{'op':'structure.analyze'}];dispatch(ui,commands[0])
    automatic=ui.evaluate('i=>studio.snapshot().structure.parts.find(p=>p.id===i)??null',data['frozenPiece'])
    if 'members' in c:
        cmd={'op':'group','id':c['target'],'members':c['members']};dispatch(ui,cmd);commands.append(cmd)
    local_root,local_tip,contact=local_geometry(ui,case,data)
    setup=configure(case,data,local_root,local_tip,contact,credit);dispatch(ui,setup);commands.append(setup)
    _,natural=capture(ui,tmp/(case+'-natural.zip'),full,[0])
    assert np.array_equal(natural[0],uncropped[0]),(case,'native frame changed')
    _,bound=capture(ui,tmp/(case+'-bound.zip'),view,[0,.5])
    assert difference(bare[0],bound[0])['max']==0,(case,'default no longer native')
    assert difference(*bound)['over8']>100,(case,'motion not visible')
    part='review/'+c['part'];edits=path_edits(ui,c);dispatch(ui,edits)
    assert ui.evaluate('id=>studio.reviewStructure(id).candidates[0].sourceState',part)=='stale'
    _,edited=capture(ui,tmp/(case+'-edited.zip'),view,[.5])
    edit_difference=difference(bound[1],edited[0]);assert edit_difference['over8']>40,(case,edit_difference)
    ui.locator('#undo').click();_,undo=capture(ui,tmp/(case+'-undo.zip'),view,[.5])
    ui.locator('#redo').click();_,redo=capture(ui,tmp/(case+'-redo.zip'),view,[.5])
    assert np.array_equal(bound[1],undo[0]) and np.array_equal(edited[0],redo[0])
    confirm={'op':'structure.confirm','id':part,'value':{},'note':c['note']+' 改稿后重核同一部件、根、梢与接触范围。 '+credit}
    dispatch(ui,confirm);commands.extend([edits,{'op':'undo'},{'op':'redo'},confirm])
    assert ui.evaluate('id=>studio.reviewStructure(id).candidates[0].sourceState',part)=='current'
    points=observe_points(ui,c,[local_root,local_tip])
    roots=[math.dist(data['root'],r['positions'][0]) for r in points]
    tips=[math.dist(data['tip'],r['positions'][1]) for r in points]
    assert max(roots)<1e-3 and max(tips)>2,(case,max(roots),max(tips))
    assert min(r['pose']['sway'] for r in points)==-6 and max(r['pose']['sway'] for r in points)==6
    assert max(abs(r['physics']['offset']) for r in points)>.15
    assert any(r['crossings'] or any(v>.99 for v in r['mask']) for r in points)
    ui.evaluate('studio.seek(.75)');pose_at_save=ui.evaluate('studio.observe()')
    proj=out/(case+'.svgrig.json')
    with ui.expect_download() as dl:ui.locator('#save').click()
    dl.value.save_as(proj)
    _,original_images=capture(ui,tmp/(case+'-full.zip'),full,TIMES)
    rows,images=capture(ui,tmp/(case+'-author.zip'),view,TIMES)
    assert np.array_equal(images[0],images[-1]) and len(set(r['rgbaSha256'] for r in rows))>16
    results=variants(ui,tmp,case,c,data,view,images)
    ui.close()
    player=tmp/(case+'-player.html');pack(proj,player);reopened=open_page(browser,player,(1040,820),False)
    assert reopened.evaluate('studio.observe()')==pose_at_save
    reopened_rows,_=capture(reopened,tmp/(case+'-reopen.zip'),view,TIMES)
    assert rows==reopened_rows
    for i in [22,3,19,0,12]:
        assert reopened.evaluate('t=>studio.seek(t)',TIMES[i])==rows[i]['observation']
    reopened.close()
    exported=verify_export(browser,tmp,proj,view,images,full,original_images)
    # A second execution consumes the actual data-only command list starting from an untouched raw import.
    spec={'schema':1,'base':{'sourceFingerprint':base_id['sourceFingerprint']},'commands':commands,
          'views':[view],'timeline':{'start':0,'end':2,'fps':FPS,'includeEnd':True},'inspect':[c['target'],c['paint']],'includeProject':True}
    write(out/(case+'-script.json'),spec)
    from_raw=tmp/(case+'-clean.svgrig.json');write(from_raw,initial);packed=tmp/(case+'-clean.html');pack(from_raw,packed)
    clean=open_page(browser,packed,(800,700),False);url=clean.evaluate('async c=>URL.createObjectURL((await studio.replay(c)).archive)',spec)
    rebuilt=tmp/(case+'-rebuilt.zip');download_blob_url(clean,rebuilt,url);clean.close()
    assert read_report(rebuilt)['views'][0]['frames']==rows
    with zipfile.ZipFile(rebuilt) as z:
        rebuilt_model=json.loads(z.read('result.svgrig.json'));saved=read(proj)
        for key in ('source','view','rig','pose','structure','history','animation'):
            assert rebuilt_model[key]==saved[key],(case,key)
    assert sha(src)==registry['originalSha256'] and sha(score_file)==score_hash
    x,y,r,b=data['view'];vx,vy,vw,vh=view['view'];crop=(round((x-vx)*w/vw),round((y-vy)*h/vh),round((x+r-vx)*w/vw),round((y+b-vy)*h/vh))
    crop_image=lambda a:Image.fromarray(a.astype('uint8')).crop(crop)
    sheet(out/(case+'-motion.png'),[(label,crop_image(im)) for label,im in [
        ('Original',bound[0]),('Before edit · +6°',bound[1]),('Source edit · +6°',images[6]),('Source edit · −6°',images[18])]],190)
    return {'source':registry,'originalAndScoringFileUnchanged':True,'originalScoringSha256':score_hash,
            'rawSvgExactTree':True,'rawVsNativeSvgCanvas':native_difference,'rawVsNativeDom':dom_difference,'sourceEditedAtPeak':edit_difference,
            'frozenSinglePiece':data['frozenPiece'],'unassistedSvgCandidate':None if automatic is None else {k:automatic.get(k) for k in ['id','kind','status','confidence','axis']},
            'confirmedWholeSurface':c['target'],'reviewedCoordSystem':{'root':data['root'],'tip':data['tip'],'localRoot':local_root,'localTip':local_tip,'contact':data['region']},
            'views':[view],'frames':len(rows),'fps':FPS,'peakRootErrorSvg':max(roots),'peakTipMotionSvg':max(tips),
            'peakSpringDegrees':max(abs(r['physics']['offset']) for r in points),'stateAtSave':.75,'reverseSeeks':5,
            'undoRedoPixelExact':True,'reopenedFramesMatch':True,'cleanCommandRebuild':True,
            'ablationsAt':PEAKS,'ablations':results,'export':exported,'humanCorrectionTime':None,'frameRgbaSha256':[r['rgbaSha256'] for r in rows]}


def run(out):
    registry=read(COHORT/'freeze.json')['cases']
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(folder);src=tmp/'empty.svg';src.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"/>',encoding='utf8')
        base=tmp/'empty.json';write(base,import_project(src));empty=tmp/'editor.html';pack(base,empty,'editor')
        result={case:author(browser,empty,tmp,out,case,registry[case]) for case in CASES}
        write(out/'checks.json',{'browser':browser.version,'cases':result})
        for id,r in result.items():print(id,r['frames'],r['sourceEditedAtPeak'],r['peakRootErrorSvg'],r['peakTipMotionSvg'],{k:max(i['over8'] for i in v) for k,v in r['ablations'].items()},flush=True)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);out=p.parse_args().output.resolve()
    out.mkdir(parents=True,exist_ok=True);run(out)
