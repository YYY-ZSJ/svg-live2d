"""Replay a registered face and neck on one source path, with whole and regional skinning."""
import argparse
import hashlib
import tempfile
import zipfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from import_svg import import_project
from observe import HERE, browser_for, open_page, pack
from test_export_media import difference, pixels, run_export, screenshot_surface, truth_page
from verify_ankle_binding import native_rotation
from verify_head import sheet
from verify_ink_companions import rgb
from verify_skin_regions import contrast, crop, raw_page, read
from verify_structure import command, write
from vision_capture import grab


CASE = HERE / 'examples/holdout/material-seed-transfer/mixed-surface/salvor-motion/protocol.json'


def build(work, case, source):
    model = import_project(source)
    base, rigid, local = (work / (n + '.svgrig.json') for n in ('base', 'whole', 'cli'))
    write(base, model)
    view = np.array(model['view'])
    scale = view[2:] / case['raster']
    def point(xy):
        return (view[:2] + np.array(xy) * scale).round(8).tolist()
    pivot = point(case['pivotPx'])
    ops = [
        {'op':'project.set', 'title':'Ballerina · 脸颈共用绘片'},
        {'op':'motion-settings', 'duration':2, 'loop':True},
        {'op':'param.set', 'id':'head-roll', 'initial':0, 'value':{'min':-8,'max':8,'label':'头部侧倾','unit':'°'}},
        {'op':'skeleton.set', 'value':{'id':'torso','x':0,'y':0,'length':1,'angle':0}},
        {'op':'skeleton.set', 'value':{'id':'head','parent':'torso','x':pivot[0],'y':pivot[1],'length':70,'angle':-90,
                                      'drivers':{'angle':[{'parameter':'head-roll','gain':1}]}}},
        {'op':'track', 'name':'head-roll', 'keys':[[t,a,'linear'] for t,a in case['swingKeys']]},
    ]
    def bind(target):
        return {'op':'skin.set','value':{'id':'rigid-'+target,'target':target,'weights':{'head':1}}}
    command(base, ops + [bind(t) for t in case['headDetails']])
    target = case['sharedPaint']
    rect = case['faceRigidRectPx']
    region = {'op':'skin.bindRegions','id':'regions-'+target,'target':target,'fixedBone':'torso','note':case['registrationOrigin'],
              'regions':[{'bone':'head','box':point(rect[:2])+point(rect[2:]),'margin':round(case['transitionPx']*scale[1],8)}]}
    for path,op in [(rigid,bind(target)),(local,region)]:
        write(path,read(base))
        command(path,[op])
    return base, rigid, local, region


def author(browser, work, base, expected, op):
    editor=work/'editor.html'; pack(base,editor,'editor')
    p=open_page(browser,editor,(1260,920),False)
    p.get_by_text('结构分析与局部确认',exact=True).click()
    panel=p.locator('details').filter(has=p.locator('[data-rs=target]')).last
    panel.locator(':scope > summary').click()
    def field(name):
        return panel.locator('[data-rs="'+name+'"]')
    r=op['regions'][0]
    field('target').fill(op['target']); field('target').press('Tab')
    field('fixed').select_option(op['fixedBone']); field('bone').select_option(r['bone'])
    field('box').fill(' '.join(map(str,r['box']))); field('margin').fill(str(r['margin']))
    field('add').click(); field('note').fill(op['note']); field('preview').click()
    initial=read(base)['rig']['skins']; bound=read(expected)['rig']['skins']
    read_skins='studio.snapshot().rig.skins'
    assert p.evaluate(read_skins)==initial
    field('apply').click(); p.wait_for_function('n=>studio.snapshot().rig.skins.length===n',arg=len(bound))
    assert p.evaluate(read_skins)==bound
    for button,wanted in [('undo',initial),('redo',bound)]:
        p.locator('#'+button).click()
        p.wait_for_function('n=>studio.snapshot().rig.skins.length===n',arg=len(wanted))
        assert p.evaluate(read_skins)==wanted
    saved=work/'local.svgrig.json'
    with p.expect_download() as d:
        p.locator('#save').evaluate('b=>b.click()')
    d.value.save_as(saved); p.close()
    pack(saved,editor,'editor'); reopened=open_page(browser,editor,(1260,920),False)
    restored=reopened.evaluate('studio.snapshot()'); reopened.close()
    for key in ('source','rig','animation','history'):
        assert restored[key]==read(saved)[key]
    assert restored['source']==read(base)['source']
    return saved


def source_checks(base, case):
    model=read(base)
    raw, labels, table=grab(base,model['view'],max(case['raster']),offline=True)
    assert hashlib.sha256(raw.tobytes()).hexdigest()==case['rgbSha256']
    tag=next(k for k,v in table.items() if v==case['sharedPaint'])
    _,cc,stats,_=cv2.connectedComponentsWithStats((labels==tag).astype(np.uint8),connectivity=8)
    marks=case['faceInside']+case['protectedOnSharedPaint']+case['neckTransition']
    components={int(cc[y,x]) for x,y in marks}
    assert len(components)==1 and 0 not in components
    return int(stats[components.pop(),cv2.CC_STAT_AREA])


def barycentric(rest, faces, points):
    result=[]
    for p in points:
        for tri in faces:
            a,b,c=rest[tri]
            uv=np.linalg.solve(np.column_stack((b-a,c-a)),p-a)
            weights=np.array([1-uv.sum(),*uv])
            if weights.min()>=-1e-7:
                result.append((tri,weights))
                break
        else:
            raise ValueError(f'参考点未落在静止网格内 {p}')
    return result


def source_matrix(page,target):
    a,b,c,d,x,y=page.evaluate("""id=>{const s=document.querySelector('#drawing svg'),el=s.getElementById(id);
      const m=s.getScreenCTM().inverse().multiply(el.getScreenCTM());return [m.a,m.b,m.c,m.d,m.e,m.f]}""", target)
    return np.array([[a,c,x],[b,d,y],[0,0,1.]])


def replay(browser, case, source, whole, saved, work, out):
    size=tuple(case['raster']); target=case['sharedPaint']; model=read(saved); view=np.asarray(model['view'])
    scale=view[2:]/size; pivot=view[:2]+case['pivotPx']*scale
    xy=np.array(case['faceInside']+case['protectedOnSharedPaint']+case['neckTransition'])
    points=view[:2]+xy*scale; nf=len(case['faceInside']); npin=len(case['protectedOnSharedPaint'])
    pages=[]
    for project in (whole,saved):
        html=project.with_suffix('.html'); pack(project,html)
        p=open_page(browser,html,size); p.evaluate('studio.seek(0)'); pages.append(p)
    pg_a,pg_b=pages; raw=raw_page(browser,source,view.tolist(),size); original=rgb(raw)
    native_rotation(raw,[*case['headDetails'],target],pivot.tolist())
    local_source=np.linalg.inv(source_matrix(pg_a,target)) @ np.column_stack((points,np.ones(len(xy)))).T
    mesh_at="""([t,id])=>{const {pose}=studio.seek(t),m=studio.preview(pose,{inspectGeometry:true}).modeling;
      return {vertices:m.meshes[id].surfaceMap.svg,folds:m.folded[id]??[],angle:pose['head-roll']}}"""
    rest=np.asarray(pg_b.evaluate(mesh_at,[0,target])['vertices'])
    skin=next(s for s in model['rig']['skins'] if s['target']==target)
    binding=barycentric(rest,np.asarray(skin['mesh']['triangles']),points)
    rows=[]; stills=[]; loop={}; neutral={}
    lower=[0,case['staticFromRow'],size[0],size[1]]; full=[0,0,*size]
    for i,t in enumerate(np.linspace(0,2,case['samples'])):
        state=pg_b.evaluate(mesh_at,[t,target]); angle=state['angle']
        pg_a.evaluate('t=>studio.seek(t)',t)
        raw.evaluate('a=>rotateFoot(a)',angle); ref=rgb(raw)
        radians=np.radians(angle); cs,sn=np.cos(radians),np.sin(radians)
        expected=(points-pivot)@np.array([[cs,sn],[-sn,cs]])+pivot
        vertices=np.asarray(state['vertices']); pts_b=np.array([weights @ vertices[tri] for tri,weights in binding])
        pts_a=(source_matrix(pg_a,target) @ local_source)[:2].T
        row={'t':round(float(t),6),'deg':angle,'localFoldedTriangles':state['folds']}
        face_render={}
        for name,pts,page in [('whole',pts_a,pg_a),('local',pts_b,pg_b)]:
            im=rgb(page); face_render[name]=crop(im,case['faceROI'])
            disp=np.linalg.norm((pts-points)/scale,axis=1)
            error=np.linalg.norm((pts[:nf]-expected[:nf])/scale,axis=1)
            row[name]={'faceErrorPx':error.round(5).tolist(),'faceMotionPx':disp[:nf].round(5).tolist(),
                       'protectedMotionPx':disp[nf:nf+npin].round(5).tolist(),'upperNeckMotionPx':round(disp[-1],5),
                       'faceVsNative':contrast(im,ref,case['faceROI']),'chestVsRest':contrast(im,original,case['torsoROI']),
                       'lowerFrameVsRest':contrast(im,original,lower)}
            if i==0:
                neutral[name]=im
                row[name]['neutralVsOriginal']=contrast(im,original,full)
            if i==case['samples']-1:
                loop[name]=contrast(im,neutral[name],full)
            if t in (.5,1.5):
                stills.append((('整片' if name=='whole' else '局部')+f'  {angle:+g}°',Image.fromarray(crop(im,[206,32,362,266]))))
        height,width=face_render['local'].shape[:2]
        row['localVsWholeFace']=contrast(face_render['local'],face_render['whole'],[0,0,width,height])
        rows.append(row)
    sheet(out/'face-neck.png',stills,width=236)
    for p in (*pages,raw):
        p.close()
    extreme=work/'local-peak.svg'
    run_export(saved,extreme,'--time','.5','--width',str(size[0]),'--height',str(size[1]))
    runtime=truth_page(browser,saved.with_suffix('.html'),size); im=screenshot_surface(runtime,.5); runtime.close()
    standalone=browser.new_page(viewport=dict(zip(('width','height'),size))); standalone.goto(extreme.as_uri())
    external=pixels(standalone.screenshot(omit_background=True)); standalone.close()
    return rows, loop, difference(im,external), extreme


def score(rows, condition, loop, export):
    data=[r[condition] for r in rows]
    face_error=max(max(r['faceErrorPx']) for r in data)
    chest_motion=max(max(r['protectedMotionPx']) for r in data)
    face_range=max(max(r['faceMotionPx']) for r in data)
    frame_counts={k:sum(r[k]['pixelsGt8']==0 for r in data)
                  for k in ('chestVsRest','lowerFrameVsRest','faceVsNative')}
    return {'maxFaceErrorPx':face_error,'maxProtectedMotionPx':chest_motion,'maxFaceMotionPx':face_range,
            'maxUpperNeckMotionPx':max(r['upperNeckMotionPx'] for r in data),'strictPassingFrames':frame_counts,
            'geometryPass':face_error<=.05 and chest_motion<=.05 and face_range>=8,
            'pixelsPass':min(frame_counts.values())==len(rows) and loop[condition]['maxRGB']==0,
            'neutralExact':data[0]['neutralVsOriginal']['maxRGB']==0,
            'sourceSvgExportExact':export['max']==0 if condition=='local' else None}


def run(out):
    out.mkdir(parents=True,exist_ok=True); case=read(CASE); source=(CASE.parent/case['source']).resolve()
    for path,key in [(source,'sourceSha256'),(CASE.parent/case['firstRegistration'],'firstReferenceSha256')]:
        assert hashlib.sha256(path.read_bytes()).hexdigest()==case[key]
    with tempfile.TemporaryDirectory() as folder:
        work=Path(folder)
        base,whole,expected,op=build(work,case,source); area=source_checks(base,case)
        with sync_playwright() as api, browser_for(api) as browser:
            version=browser.version
            saved=author(browser,work,base,expected,op)
            rows,loop,export,extreme=replay(browser,case,source,whole,saved,work,out)
        with zipfile.ZipFile(out/'editable.zip','w',zipfile.ZIP_DEFLATED) as z:
            for path in (whole,saved,extreme):
                z.write(path,path.name)
            z.writestr('CREDITS.txt','Ballerina, salvor / Openclipart, CC0-1.0\n'+case['sourceUrl']+'\n')
        report={'sourceSha256':case['sourceSha256'],'connectedPixels':area,'browser':version,
                'uiPreviewApplyUndoRedoSaveReopenEqualsCli':True,'loop':loop,'peakSvgVsPlayer':export,
                'score':{n:score(rows,n,loop,export) for n in ('whole','local')},
                'humanOperationSeconds':None,'frames':rows}
        write(out/'results.json',report)
        print({k:v for k,v in report.items() if k!='frames'})


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path,nargs='?',default=CASE.parent)
    run(parser.parse_args().output.resolve())
