"""Score real garment material against the untouched author layer, under one registered motion."""
import argparse
import base64
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from cloth_reference import EVIDENCE,FROZEN,fixture,rule,source,write_report
from observe import browser_for,open_page,pack
from test_creation_chain import capture,dispatch,native_frame,write
from test_export_media import difference,pixels
from verify_head import sheet


def player(browser,tmp,tag,model,mode='player'):
    proj=tmp/(tag+'.json');write(proj,model)
    html=tmp/(tag+'.html');pack(proj,html,mode)
    return open_page(browser,html,(800,720),False)


def proposal(page,spec):
    candidate=page.evaluate('r=>studio.exposure(r)',spec)
    if candidate['proposal']:
        dispatch(page,{'op':'exposure.apply','candidate':candidate,'note':'依已登记的可见衣料延续方向，确认此局部推定补片。'})
    return candidate


def check_in_panel(page,spec):
    page.locator('details').filter(has=page.locator('[data-e="analyze"]')).locator('summary').click()
    values={**spec,'roi':json.dumps(spec['roi']),'times':','.join(map(str,spec['times'])), 'note':'局部确认，依据已登记的源图层与摆动范围。'+spec['evidence']}
    for k in ['id','front','back','material','evidence','roi','times','resolution','note']:
        page.locator(f'[data-e="{k}"]').fill(str(values[k]))
    if spec.get('outline'):page.locator('[data-e="outline"]').fill(spec['outline'])
    page.locator('[data-e="contour"]' if spec['coverage']=='material-contour' else '[data-e="bridge"]').check()
    if spec.get('contourMode')=='corner':page.locator('[data-e="corner"]').check()
    if spec.get('contourMode')=='source-span':page.locator('[data-e="source-span"]').check()
    if spec.get('paintFrame')=='keep-visible':page.locator('[data-e="paint-frame"]').check()
    page.locator('[data-e="analyze"]').click();page.locator('[data-e="analyze"]:enabled').wait_for()

def confirm_in_panel(page,spec):
    check_in_panel(page,spec)
    page.locator('[data-e="apply"]:enabled').wait_for()
    preview=page.locator('[data-e="result"]').inner_text()
    if spec.get('contourMode')=='source-span':
        before=page.evaluate('studio.source()')
        page.locator('[data-e="source-span"]').uncheck();page.locator('[data-e="apply"]').click()
        page.wait_for_function("document.querySelector('#msg').textContent.includes('接触条件已修改')")
        assert before==page.evaluate('studio.source()')
        page.locator('[data-e="source-span"]').check()
    page.locator('[data-e="apply"]').click();page.wait_for_function('studio.snapshot().exposures?.length===1')
    assert page.evaluate('studio.snapshot().exposures[0].rule.coverage')==spec['coverage']
    return preview


def material_at_peak(page,view,c):
    result=page.evaluate("""async ([v,c])=>{
      const {openExportFrame}=await import('studio/export-frame.mjs');
      const {sampleRgba,visibleInstance}=await import('studio/exposure-render.mjs');
      const frame=await openExportFrame(studio.snapshot(),v);
      try{
        frame.render(1);const svg=frame.svg,back=svg.getElementById('reviewed-garment');
        const [x,y,w,h]=v.view,grid={x,y,step:w/v.width,w:v.width,h:v.height};
        const rgba=await sampleRgba(svg,svg,grid,[visibleInstance(back)]),canvas=document.createElement('canvas');
        canvas.width=v.width;canvas.height=v.height;
        canvas.getContext('2d').putImageData(new ImageData(rgba,v.width,v.height),0,0);
        const m=svg.getScreenCTM().inverse().multiply(back.getScreenCTM());
        const toPixel=(cx,cy)=>{const p=new DOMPoint(cx,cy).matrixTransform(m);return [(p.x-x)/w*v.width,(p.y-y)/h*v.height];};
        return {image:canvas.toDataURL(),rows:(c.edgeOffsetsLocalY??[]).map(d=>toPixel(c.cut.cx,c.cut.cy+d))};
      }finally{frame.close();}
    }""",[view,c])
    return pixels(base64.b64decode(result['image'].split(',')[1])),result['rows']


def layer_metrics(image,truth,rows):
    a=image.astype(float);b=truth.astype(float)
    for q in [a,b]:q[:,:,:3]*=q[:,:,3,None]/255
    error=np.abs(a-b);aa,ab=a[:,:,3],b[:,:,3];edges=[]
    for x,y in rows:
        def edge(channel):
            positions=np.flatnonzero(np.diff((channel[round(y)]>=128).astype(int)))+.5
            return None if len(positions)==0 else float(min(positions,key=lambda v:abs(v-x)))
        ref=edge(ab);located=edge(aa);edges.append({'row':round(y),'expectedX':ref,'observedX':located,
                                                    'absoluteError':None if located is None or ref is None else abs(located-ref)})
    return {'pixelsOver8':int((error.max(axis=2)>8).sum()),'meanPremultipliedRgba':float(error.mean()),
            'alphaMae':float(error[:,:,3].mean()),'underdrawn':int((ab-aa>8).sum()),'overdrawn':int((aa-ab>8).sum()),
            'partialAlphaPixelsInReference':int(((ab>8)&(ab<247)).sum()),'edgePositions':edges}


def evidence_movie(path,streams,fps):
    h,w=streams[0][0].shape[:2]
    args=['ffmpeg','-hide_banner','-loglevel','error','-y','-f','rawvideo','-pixel_format','rgb24','-video_size',f'{len(streams)*w}x{h}',
          '-framerate',str(fps),'-i','-','-an','-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2','-c:v','libx264','-crf','15','-pix_fmt','yuv420p',str(path)]
    with subprocess.Popen(args,stdin=subprocess.PIPE) as proc:
        for frames in zip(*(s[:-1] for s in streams)):
            proc.stdin.write(np.concatenate(frames,axis=1)[:,:,:3].astype('uint8').tobytes())
        proc.stdin.close();assert proc.wait()==0
    probe=subprocess.run(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=nb_read_frames',
                          '-of','csv=p=0',str(path)],capture_output=True,text=True,check=True)
    assert int(probe.stdout.strip())==len(streams[0])-1
    return int(probe.stdout.strip())


def intact_control(page,tmp,name,spec,view,truth):
    intact=proposal(page,{**spec,'id':'intact-check'})
    if not intact['proposal']:return {'vertices':0,'peakAltered':0,'unsupported':intact['unsupported']}
    _,frames=capture(page,tmp/(name+'intact.zip'),view,spec['times'])
    dispatch(page,{'op':'undo'})
    return {'vertices':intact['proposal']['vertices'],'peakAltered':max(difference(a,b)['over8'] for a,b in zip(frames,truth)),
            'unsupported':intact['unsupported']}


def opacity_control(ref,new,c,view,spec):
    for p in [ref,new]:
        for k,v in [('opacity','.61'),('fill-opacity','.74')]:
            dispatch(p,{'op':'style','id':c['material'],'name':k,'value':v})
    expected,_=material_at_peak(ref,view,c);before,rows=material_at_peak(new,view,c)
    checked=proposal(new,{**spec,'times':[0,1,2],'id':'soft-check'})
    paint=checked['proposal']['paint'];assert paint['opacity']==.61 and paint['fillOpacity']==.74
    after,_=material_at_peak(new,view,c)
    metrics=[layer_metrics(a,expected,rows) for a in (before,after)]
    assert metrics[1]['alphaMae']<metrics[0]['alphaMae']/5
    return {'fillOpacity':paint['fillOpacity'],'opacity':paint['opacity'],'before':metrics[0],'after':metrics[1]}


def saved_patch(browser,new,tmp,out,name,view,spec,before,case=None):
    c=case or FROZEN['cases'][name];path=out/(name+'.svgrig.json')
    path.write_text(json.dumps(new.evaluate('studio.snapshot()'),ensure_ascii=False,separators=(',',':')),encoding='utf8')
    reopened=player(browser,tmp,name+'reopened',json.loads(path.read_text(encoding='utf8')))
    _,corrected=capture(reopened,tmp/(name+'restored.zip'),view,spec['times']);reopened.close()
    _,current=capture(new,tmp/(name+'current.zip'),view,spec['times'])
    assert all(np.array_equal(a,b) for a,b in zip(corrected,current))
    material,_=material_at_peak(new,view,c)
    dispatch(new,{'op':'exposure.remove','id':spec['id']})
    _,removed=capture(new,tmp/(name+'removed.zip'),view,[0,1,2])
    assert all(np.array_equal(a,before[i]) for i,a in zip([0,8,16],removed))
    dispatch(new,{'op':'undo'});restored,_=material_at_peak(new,view,c);assert np.array_equal(restored,material)
    return corrected,material


def check_case(browser,tmp,out,name,baseline):
    c=FROZEN['cases'][name];orig=fixture(tmp,name,False);damaged=fixture(tmp,name,True)
    view={'id':'cloth','view':c['view'],'width':c['pixels'],'height':c['pixels']};times=rule(name,None)['times']
    ref=player(browser,tmp,name+'ref',orig);old=player(browser,tmp,name+'old',damaged)
    _,truth=capture(ref,tmp/(name+'ref.zip'),view,times)
    _,before=capture(old,tmp/(name+'old.zip'),view,times)
    src=native_frame(browser,source(c),view);native=difference(truth[0],src)
    neutral=difference(truth[0],before[0]);assert neutral['over8']==0,(name,neutral)
    actual,rows=material_at_peak(ref,view,c);missing,_=material_at_peak(old,view,c)
    fullview={'id':'whole','view':orig['view'],'width':round(orig['view'][2]),'height':round(orig['view'][3])}
    if not baseline:
        _,fullref=capture(ref,tmp/(name+'full.zip'),fullview,[0]);_,fulldamaged=capture(old,tmp/(name+'damaged-full.zip'),fullview,[0])
    oldreport=proposal(old,rule(name,None))
    _,legacy=capture(old,tmp/(name+'legacy.zip'),view,times)
    legacy_mat,_=material_at_peak(old,view,c)
    results={'nativeNeutral':native,'damagedNeutral':neutral,'legacyCandidate':oldreport,
             'missingLayer':layer_metrics(missing,actual,rows),'legacyLayer':layer_metrics(legacy_mat,actual,rows)}
    streams=[before,legacy];labels=['Missing','Previous']
    if not baseline:
        results['fullSourceNeutral']=difference(native_frame(browser,source(c),fullview),fullref[0])
        results['fullDamagedNeutral']=difference(fullref[0],fulldamaged[0])
        assert results['fullSourceNeutral']['max']==0
        new=player(browser,tmp,name+'new',damaged,'editor');spec=rule(name,'material-bridge')
        results['intactControl']=intact_control(ref,tmp,name,spec,view,truth)
        assert results['intactControl']['vertices']==0
        improved=proposal(new,spec);assert improved['proposal'],improved.get('withheld',improved['samples'])
        assert improved['restCheck']['changedPixels']==0
        if name=='scarf':
            dispatch(new,{'op':'undo'});confirm_in_panel(new,spec);results['confirmedInEditor']=True
        corrected,after=saved_patch(browser,new,tmp,out,name,view,spec,before)
        results['improvedLayer']=layer_metrics(after,actual,rows)
        results['improvedCandidate']=improved
        _,fullafter=capture(new,tmp/(name+'full-after.zip'),fullview,[0])
        results['fullPatchNeutral']=difference(fullafter[0],fulldamaged[0]);assert results['fullPatchNeutral']['max']==0
        results['savedReopenedUndoRemove']=True
        if name=='sleeve':
            dispatch(new,{'op':'exposure.remove','id':spec['id']})
            results['additionalCssOpacityControl']=opacity_control(ref,new,c,view,spec)
        streams.append(corrected);labels.append('Inferred');new.close()
    streams.append(truth);labels.append('Author')
    results['frames']=[{'time':t,**{label:difference(frames[i],truth[i]) for label,frames in zip(labels[:-1],streams[:-1])}} for i,t in enumerate(times)]
    ref.close();old.close()
    sheet(out/(name+'-peak.png'),[(label,Image.fromarray(frames[8].astype('uint8'))) for label,frames in zip(labels,streams)],view['width'])
    if not baseline:
        results['decodedMovieFrames']=evidence_movie(out/(name+'-motion.mp4'),streams,FROZEN['motion']['fps'])
        old_peak=max(v['Missing']['over8'] for v in results['frames']);new_peak=max(v['Inferred']['over8'] for v in results['frames'])
        assert new_peak<old_peak/3 and results['improvedLayer']['alphaMae']<results['missingLayer']['alphaMae']/3
    write_report(out/(name+'.json'),results)
    print(name,neutral,[max(r[l]['over8'] for r in results['frames']) for l in labels[:-1]],
          {k:results[k]['pixelsOver8'] for k in ['missingLayer','legacyLayer','improvedLayer'] if k in results},flush=True)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);p.add_argument('--baseline',action='store_true')
    p.add_argument('--case',choices=FROZEN['cases']);args=p.parse_args();out=args.output.resolve();out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as d,sync_playwright() as api,browser_for(api) as browser:
        for name in [args.case] if args.case else FROZEN['cases']:check_case(browser,Path(d),out,name,args.baseline)
