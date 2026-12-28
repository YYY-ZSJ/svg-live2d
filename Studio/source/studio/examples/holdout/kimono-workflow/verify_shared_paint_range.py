"""Probe true small bone angles and edit the canonical black ink on both sides of the split."""
import base64
import json
import math
import tempfile
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

from repair_backing import BACK, CASE, DONOR, create, measure
from observe import browser_for, open_page
from test_creation_chain import TIMES, capture, write
from test_export_media import difference, pixels
from verify_registered_workflow import command, runtime, stage_edit


ANGLES=(-.25,-.05,-.01,-.0001,-.00001,0,.00001,.0001,.01,.05,.25)


def controls(page,work,view,neutral):
    scope={'x':'-1','y':'-1','width':'262','height':'684'};result={}
    for role in ('clipPath','mask'):
        parent='calibration';attrs={'clipPathUnits':'userSpaceOnUse'} if role=='clipPath' else {
            **scope,'maskUnits':'userSpaceOnUse','maskContentUnits':'userSpaceOnUse','mask-type':'alpha'}
        cmd=[create('defs',parent,'native-g-1'),create(role,'entire-paper',parent,attrs),
             create('rect','reference-paper','entire-paper',{**scope,'fill':'white'}),
             {'op':'attr','id':DONOR,'name':'clip-path' if role=='clipPath' else 'mask','value':'url(#entire-paper)'}]
        _,seen=capture(page,work/(role+'.zip'),view,[0],[{'op':'batch','commands':cmd}]);result[role]=difference(neutral,seen[0])
    return result


def fine_angles(page,view,design,check_back,angles=ANGLES):
    frame=page.evaluate_handle("async v=>(await import('studio/export-frame.mjs')).openExportFrame(studio.snapshot(),v)",view)
    samples={}
    try:
        for angle in angles:
            row=frame.evaluate('''async(f,[angle,target,back,tip])=>{
              const canvas=await f.pixels(null,{sway:angle,flex:0,response:0});
              function point(id){const m=f.svg.getScreenCTM().inverse().multiply(f.svg.getElementById(id).getScreenCTM()),p=new DOMPoint(...tip).matrixTransform(m);return [p.x,p.y];}
              return {png:canvas.toDataURL(),tip:point(target),back:back&&point(back)};
            }''',[angle,design['target'],BACK if check_back else None,design['tip']]);
            image=pixels(base64.b64decode(row.pop('png').split(',')[1]));samples[angle]=(row,image)
    finally:
        frame.evaluate('f=>f.close()')
    return samples


def compare_angles(before,after):
    rows=[];zero=after[0][0]['tip']
    for angle in ANGLES:
        prev,raw=before[angle];new,image=after[angle]
        rows.append({'degrees':angle,'tipDelta':[v-base for v,base in zip(new['tip'],zero)],
                     'materialToBone':math.dist(new['back'],new['tip']),'originalToCorrectedTip':math.dist(prev['tip'],new['tip']),
                     'changeVsSameAngle':difference(raw,image),'changeVsOriginalNeutral':difference(before[0][1],raw),
                     'changeVsCorrectedNeutral':difference(after[0][1],image)})
    return rows


def isolate_small_angle(page,view,design):
    result={};poses=(-.0001,0,.0001)
    cases={'painted-beads':[design['target'],design['target']+'-lights'],'blue-bead':['native-path-994'],'endpoint-ring':['native-path-995']}
    for name,ids in cases.items():
        batch={'op':'batch','commands':[{'op':'style','id':id,'name':'opacity','value':'0'} for id in ids]}
        page.evaluate('cmd=>studio.dispatch(cmd)',batch)
        try:
            seen=fine_angles(page,view,design,True,poses)
            result[name]=[{'degrees':a,**difference(seen[0][1],seen[a][1])} for a in poses if a]
        finally:
            page.evaluate("studio.dispatch({op:'undo'})")
    return result


def compare_saved(out):
    sheet=Image.new('RGB',(621,546),'white')
    for row,source in enumerate((CASE/'backing-repair',out)):
        for col,index in enumerate((0,6,18)):
            with Image.open(source/f'frame-{index:02}.png') as full:
                crop=full.crop((185,83,254,174)).resize((207,273),Image.Resampling.NEAREST)
                sheet.paste(crop,(207*col,273*row),crop.getchannel('A'))
    sheet.save(out/'previous-comparison.png')


def edit_sources(old,new,work,out,reg):
    v=reg['view'];c=reg['design'];before_source=new.evaluate('studio.source()');_,base=capture(new,work/'base.zip',v,TIMES)
    # First use the real posed stage. Apply the coordinates reported by the editor to the native control.
    drag=stage_edit(new,c);old.evaluate('c=>studio.dispatch(c)',drag);dragged_source=new.evaluate('studio.source()')
    _,dragged=capture(new,work/'dragged.zip',v,[.5]);ink={'op':'style','id':DONOR,'name':'fill','value':'#234f54'}
    control=old.evaluate('''async()=>{const {pathSegments}=await import('studio/path-data.mjs');
      return pathSegments(studio.inspect('native-path-25').attrs.d)[107].c2;}''')
    original={'op':'point','id':DONOR,'segment':107,'role':'c2','x':control[0]+2.25,'y':control[1]-.75}
    migrated={**original,'id':BACK,'segment':107-101}
    for page,node in ((old,original),(new,migrated)):
        page.evaluate('commands=>studio.dispatch({op:"batch",commands})',[ink,node])
    final_source=new.evaluate('studio.source()');_,ref=capture(old,work/'edited-original.zip',v,TIMES)
    _,after=capture(new,work/'edited-active.zip',v,TIMES)
    hidden=[{'op':'style','id':t,'name':'opacity','value':'0'} for t in [c['target'],c['target']+'-lights',DONOR]]
    _,stationary=capture(old,work/'diagnostic-stationary.zip',v,[0],hidden)
    matrices=new.evaluate('''([id,ts])=>ts.map(t=>{studio.seek(t);const s=document.querySelector('#drawing svg'),
      m=s.getScreenCTM().inverse().multiply(s.getElementById(id).getScreenCTM());return [m.a,m.b,m.c,m.d,m.e,m.f]})''',[c['target'],TIMES])
    saved=work/'edited-project.json'
    with new.expect_download() as event:new.locator('#save').click()
    event.value.save_as(saved)
    states=[]
    for action,source,peak in [('undo',dragged_source,dragged[0]),('undo',before_source,base[6]),
                               ('redo',dragged_source,dragged[0]),('redo',final_source,after[6])]:
        new.locator('#'+action).click();_,seen=capture(new,work/f'history-{len(states)}.zip',v,[.5]);
        states.append({'action':action,'source':source==new.evaluate('studio.source()'),'peak':difference(peak,seen[0])})
    Image.fromarray(after[6].astype('uint8')).save(out/'edited-peak.png')
    return saved,after,{'commands':{'drag':drag,'surfaceColor':ink,'sourceBezier':original,'editableBezier':migrated},
        'neutralVsEditedOriginal':difference(ref[0],after[0]),'dragPeak':difference(base[6],dragged[0]),
        'changedPaintAndEdgePeak':difference(dragged[0],after[6]),'history':states,
        'frames':[{'t':t,**measure(ref[0],stationary[0],matrix,actual)} for t,matrix,actual in zip(TIMES,matrices,after,strict=True)]}


def sampled_edit(page,work,view,design):
    before=page.evaluate('studio.source()')
    _,prior=capture(page,work/'sample-before.zip',view,[.5])
    command=stage_edit(page,{**design,'editPath':'native-path-995','editPoint':3,'editDeltaLocal':[1.3,-1.2]})
    _,changed=capture(page,work/'sample-after.zip',view,[.5]);after=page.evaluate('studio.source()')
    page.locator('#undo').click();undo=page.evaluate('studio.source()')==before
    page.locator('#redo').click();redo=page.evaluate('studio.source()')==after
    page.locator('#undo').click();page.locator('#editMode').click()
    return {'command':command,'peakChange':difference(prior[0],changed[0]),'undoSource':undo,'redoSource':redo}


def verify(out,test_sampled_rim=False):
    reg=json.loads((CASE/'registration.json').read_bytes());v=reg['view'];c=reg['design']
    compare_saved(out)
    with tempfile.TemporaryDirectory() as temp,sync_playwright() as api,browser_for(api) as browser:
        work=Path(temp);cli=runtime(work,reg['baseline'])/'cli.mjs';tabs=[]
        for name,source in [('old',CASE/'assisted/character.svgrig.json'),('new',out/'character.svgrig.json')]:
            html=work/(name+'.html');command(cli,'pack',source,html,'editor');tabs.append(open_page(browser,html,(1480,900),False))
        old,new=tabs;_,neutral=capture(old,work/'neutral.zip',v,[0]);reference=controls(old,work,v,neutral[0]);
        angles=compare_angles(fine_angles(old,v,c,False),fine_angles(new,v,c,True));isolated=isolate_small_angle(new,v,c)
        interaction=sampled_edit(new,work,v,c) if test_sampled_rim else None
        saved,images,edits=edit_sources(old,new,work,out,reg)
        old.close();new.close();player=work/'edited-player.html';command(cli,'pack',saved,player,'player');tab=open_page(browser,player,(900,700),False)
        _,reopened=capture(tab,work/'reloaded.zip',v,TIMES);tab.close();edits['savedPlayerMax']=max(difference(a,b)['max'] for a,b in zip(images,reopened,strict=True))
    gates={'nativeClipControl':reference['clipPath']['max']==0,'tinyAngles':all(r['changeVsCorrectedNeutral']['max']<=2 for r in angles if abs(r['degrees'])<=.0001),
           'sameDrivingTransform':all(max(r['originalToCorrectedTip'],r['materialToBone'])<.0001 for r in angles),
           'bothSignsActuallyMove':angles[0]['tipDelta'][0]*angles[-1]['tipDelta'][0]<0 and min(abs(r['tipDelta'][0]) for r in (angles[0],angles[-1]))>.1,
           'editedNeutral':edits['neutralVsEditedOriginal']['max']<=2,'editedStage':edits['dragPeak']['over2']>0 and edits['changedPaintAndEdgePeak']['over8']>0,
           'editedVacanciesAndInteriors':all(f['opaqueAtVacated']==f['holesInMovingInterior']==0 for f in edits['frames']),
           'editedHistoryAndReopen':all(s['source'] and s['peak']['max']==0 for s in edits['history']) and edits['savedPlayerMax']==0}
    if interaction:gates['sampledPathRemainsEditable']=interaction['undoSource'] and interaction['redoSource'] and interaction['peakChange']['over8']>0
    write(out/'range-and-edits.json',{'originalControls':reference,'smallAngleProbes':angles,'smallAngleAblations':isolated,'sampledPathEdit':interaction,'sourceEdits':edits,'gates':gates})
    return gates
