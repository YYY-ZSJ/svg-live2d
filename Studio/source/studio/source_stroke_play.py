"""Exercise the measured intact stroke as editable material and its occluder as a separate moving object."""
import json
import subprocess
import numpy as np
from PIL import Image,ImageDraw

from import_svg import import_project
from observe import HERE,open_page,pack
from prepare_continuation_cases import DIR,write
from test_creation_chain import batch,capture,dispatch,native_frame
from test_export_media import difference
from verify_head import sheet

TIMES=[i/24 for i in range(49)]
PEAKS=[0,.5,1,1.5,2]

def hand_commands():
    return [{'op':'param.set','id':'handMove','value':{'min':-1,'max':1,'default':0}},
        {'op':'skeleton.set','value':{'id':'hand-control','x':0,'y':0,'angle':0,'length':1,'drivers':{'x':[{'parameter':'handMove','gain':58}]}}},
        {'op':'skin.set','value':{'id':'hand-attachment','target':'screen','weights':{'hand-control':1}}},
        {'op':'motion-settings','duration':2,'loop':True},
        {'op':'track','name':'handMove','keys':[[0,0,'linear'],[.5,1,'linear'],[1,0,'linear'],[1.5,-1,'linear'],[2,0]]}]

def plate(raw,label):
    src=Image.fromarray(raw.astype('uint8'));bg=Image.new('RGB',src.size,'#f6f3e9');bg.paste(src,mask=src.getchannel('A'))
    return label,bg

def reveal(browser,tmp,full,protocol,out):
    selected='hand-left';cut=DIR/'prepared'/selected/'visible.svg';coords=protocol['view'];w,h=protocol['pixels']
    view={'id':'hair','view':coords,'width':w,'height':h};takes={}
    for key,src in [('full',full),('cut',cut)]:
        model=tmp/(key+'-moving.json');write(model,import_project(src));entry=tmp/(key+'-moving.html');pack(model,entry)
        p=open_page(browser,entry,(650,480),False);dispatch(p,batch(*hand_commands()))
        _,takes[key]=capture(p,tmp/(key+'-frames.zip'),view,TIMES);p.close()
    truth=json.loads((DIR/'prepared'/selected/'hidden-reference.json').read_bytes())
    mask=Image.new('1',(w,h));draw=ImageDraw.Draw(mask)
    for r in truth:draw.line([tuple(p) for p in r['hiddenPx']],fill=1,width=3)
    inside=np.asarray(mask).astype(bool);stats=[]
    for a,b in zip(takes['full'],takes['cut']):
        aa=a.copy();bb=b.copy();aa[~inside]=0;bb[~inside]=0;stats.append(difference(aa,bb)['over8'])
    assert stats[0]==stats[-1] and max(stats)>stats[0],stats
    assert all(difference(frames[0],frames[-1])['max']==0 for frames in takes.values())
    peak=int(np.argmax(stats));box=mask.getbbox();x,y,xx,yy=box;pad=18
    src=lambda key,index:takes[key][index][max(y-pad,0):yy+pad,max(x-pad,0):xx+pad]
    sheet(out/'reveal.png',[plate(src('full',0),'原手位'),plate(src('cut',peak),'手移开 · 已剪断'),plate(src('full',peak),'同一帧 · 原作者笔触')],210)
    return {'sampleCount':len(stats),'revealView':view,'registeredStrokePixels':int(inside.sum()),'changedOver8ByFrame':stats,'peakTime':TIMES[peak]}

def exercise(browser,tmp,out,path,protocol):
    project=tmp/'full.json';write(project,import_project(path));html=tmp/'editor.html';pack(project,html,'editor')
    page=open_page(browser,html,(1150,820),False)
    before=page.evaluate('studio.source()');target='path4715'
    page.get_by_text('检查遮挡下的原生笔触',exact=True).click();field=lambda k:page.locator('[data-ss="'+k+'"]')
    field('back').fill(target);field('front').fill('screen');field('size').fill('500');field('measure').click()
    page.wait_for_function('studio.snapshot().structure?.sourceStrokes?.length===1')
    record=page.evaluate('studio.snapshot().structure.sourceStrokes[0]');assert len(record['strokes'][0]['subpaths'][0]['spans'])==1
    assert field('view').locator('polyline').count()==1
    field('parameter').fill('swing');start=page.evaluate('studio.snapshot().revision')
    field('preview').click();assert page.evaluate('studio.replayIdentity().revision')==start+1 and page.evaluate('studio.snapshot().revision')==start
    field('cancel').click();field('bind').click();assert page.evaluate('studio.snapshot().rig.curves[0].target')==target
    cmd={'op':'structure.bindSourceStroke','id':record['id'],'target':target,'root':'start','parameter':'swing'}
    page.locator('#undo').click();assert not page.evaluate('studio.snapshot().rig.curves?.length')
    page.locator('#redo').click();dispatch(page,{'op':'style','id':target,'name':'stroke-width','value':'1'})
    failure=page.evaluate('c=>{try{studio.dispatch(c);return null}catch(e){return e.message}}',cmd);assert '当前源稿' in failure
    dispatch(page,{'op':'undo'});dispatch(page,{'op':'structure.analyze'});assert page.evaluate('studio.snapshot().structure.sourceStrokes[0].id')==record['id']
    dispatch(page,batch(*hand_commands(),{'op':'track','name':'swing','keys':[[0,0,'linear'],[.5,14,'linear'],[1,0,'linear'],[1.5,-14,'linear'],[2,0]]}))
    page.evaluate('studio.seek(0)');save=out/'intact-hand.svgrig.json'
    with page.expect_download() as dl:page.locator('#save').click()
    dl.value.save_as(save);assert page.evaluate('studio.source()')==before
    geom=page.evaluate("""id=>{const e=document.querySelector('#drawing svg').getElementById(id),end=e.getTotalLength();
      return [0,end].map(s=>{const p=e.getPointAtLength(s);return [p.x,p.y]});}""",target)
    page.close();player=tmp/'check-player.html';pack(save,player);page=open_page(browser,player,(800,570),False)
    assert page.evaluate('studio.source()')==before
    probes=[{'id':role,'a':{'target':target,'point':point},'b':{'world':point}} for role,point in zip(['root','tip'],geom)]
    spec={'schema':1,'commands':[],'times':TIMES+[1.5,.5,0],'audit':{'tolerance':.5,'contacts':probes}}
    motion=page.evaluate('s=>studio.auditMotion(s)',spec);assert [c['code']+'/'+c['id'] for c in motion['summary']]==['contact-gap/tip'],motion['summary']
    err=max(row['contacts'][0]['error'] for row in motion['frames']);tip=max(row['contacts'][1]['error'] for row in motion['frames'])
    assert err<.5 and tip>2 and all(motion['frames'][TIMES.index(t)]==s for t,s in zip([1.5,.5,0],motion['frames'][-3:]))
    view={'id':'proof','view':protocol['view'],'width':protocol['pixels'][0],'height':protocol['pixels'][1]}
    _,images=capture(page,tmp/'poses.zip',view,PEAKS);rest=native_frame(browser,path,view)
    neutral=difference(rest,images[0]);assert neutral['over8']==0 and difference(images[0],images[-1])['max']==0,neutral
    assert all(difference(images[0],images[i])['over8']>100 for i in [1,3])
    sheet(out/'motion.png',[plate(images[i],name) for i,name in [(3,'−14° / 手向左'),(0,'默认姿态'),(1,'+14° / 手向右')]],280)
    query={'target':target,'foreground':'screen','pixelSize':500};write(out/'query.json',query);cli=tmp/'cli-proof.json'
    subprocess.run(['node',str(HERE/'cli.mjs'),'source-stroke',str(save),str(out/'query.json'),str(cli)],check=True,capture_output=True)
    loaded=json.loads(cli.read_bytes());assert loaded['strokes']==record['strokes'] and loaded['id']==record['id']
    # Edit one original Bézier control point, then explicitly refresh both the observation and the derived binding.
    control=page.evaluate("""async id=>{const {pathSegments}=await import('studio/path-data.mjs');
      return pathSegments(studio.inspect(id).attrs.d)[1].c1;}""",target)
    dispatch(page,{'op':'point','id':target,'segment':1,'role':'c1','x':control[0]+4,'y':control[1]})
    assert page.evaluate('c=>{try{studio.dispatch(c);return false}catch(e){return e.message.includes("当前源稿")}}',cmd)
    old_curve=page.evaluate('studio.snapshot().rig.curves[0]');updated=page.evaluate('q=>studio.sourceStroke(q)',query)
    dispatch(page,{'op':'structure.strokeImport','value':updated});dispatch(page,cmd)
    new_curve=page.evaluate('studio.snapshot().rig.curves[0]')
    assert old_curve['spine']!=new_curve['spine'] and old_curve['evidence']['pathHash']!=new_curve['evidence']['pathHash']
    stale_import=page.evaluate('v=>{try{studio.dispatch({op:"structure.strokeImport",value:v});return false}catch(e){return e.message.includes("工程已变化")}}',record);assert stale_import
    page.close();return {'target':target,'reference':record['id'],'savedAndReopened':True,'sourceXmlPreserved':True,'undoRedo':True,
        'cliMatchesBrowser':True,'oldMeasurementRefused':True,'remeasuredAfterEditableBezierControl':True,
        'staleAfterEdit':failure,'survivedReanalysis':True,'samples':len(TIMES),'repeatedSeeks':3,'maxRootDrift':err,'tipTravel':tip,
        'originalRestDifference':neutral,'closedLoopPixels':0}
