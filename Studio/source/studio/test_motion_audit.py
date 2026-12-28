"""Diagnose final painted anchors, a displaced IK target, folded material and a singular SVG control."""
import argparse
import json
import math
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from test_creation_chain import batch,capture,dispatch,read,write
from test_export_media import difference
from verify_head import sheet
from PIL import Image


def cli_audit(project,script,destination,expected):
    proc=subprocess.run(['node',str(HERE/'cli.mjs'),'audit-motion',project,script,destination],capture_output=True,encoding='utf8')
    assert proc.returncode==expected,(proc.returncode,proc.stderr[:900],proc.stdout[:700])
    return read(destination)


def shoe(browser,tmp,out):
    case=HERE/'examples/creation-evidence';project=case/'allorge.svgrig.json';data=read(project)
    frame=read(case/'checks.json')['cases']['allorge']['reviewedCoordSystem'];root=frame['localRoot'];bone=data['rig']['bones'][0]
    guide={**bone,'id':'ankle-guide'};late={**bone,'id':'reflected-guide','drivers':{'angle':[{'parameter':'sway','gain':-1}]}}
    ik={'id':'toe-goal','type':'ik','bones':[bone['id']],'targetBone':guide['id'],'target':[bone['length'],0]}
    back={'id':'late-copy','type':'copy','bone':guide['id'],'from':late['id'],'channels':['angle']}
    form=data['rig']['forms'][0];original=next(k['value'] for k in form['keys'] if k['at']==[1])
    place=lambda v:{'op':'form.key','id':form['id'],'at':[1],'value':v}
    construct=batch(*[{'op':'skeleton.set','value':b} for b in [guide,late]],{'op':'constraint.set','value':ik})
    bad=batch({'op':'constraint.set','value':back},place({**original,'move':[8,-6]}))
    repair=batch({'op':'constraint.remove','id':back['id']},place(original))
    spec={'schema':1,'commands':[construct,bad],'timeline':{'start':0,'end':2,'fps':8,'includeEnd':True},
          'audit':{'tolerance':.01,'contacts':[{'id':'ankle-painted-root','a':{'target':'left-shoe','point':root},'b':{'bone':bone['id'],'point':[0,0]}}]}}
    entry=tmp/'shoe.html';pack(project,entry,'editor');p=open_page(browser,entry,(1170,810),False)
    identity=p.evaluate('studio.replayIdentity()');p.get_by_text('命令重放与画面对照',exact=True).click()
    p.locator('[data-replay="script"]').fill(json.dumps(spec))
    with p.expect_download() as dl:p.locator('[data-replay="audit"]').click()
    ui=tmp/'ui.json';dl.value.save_as(ui);found=read(ui)
    assert not found['passed'] and p.evaluate('studio.replayIdentity()')==identity
    keys={(x['code'],x['id']):x for x in found['summary']}
    flags=[('ik-after-constraint','toe-goal'),('contact-gap','ankle-painted-root')]
    assert set(keys)==set(flags),keys
    check=next(row for row in found['frames'] if row['time']==.5)
    err=next(x for x in check['issues'] if x['code']=='ik-after-constraint')
    assert err['atSolve']['error']<1e-8 and err['changedBy'][0]['id']=='late-copy'
    assert math.isclose(err['error'],2*bone['length']*math.sin(math.radians(6)),abs_tol=1e-9)
    maximum=keys[flags[1]];source_scale=math.dist(frame['root'],frame['tip'])/math.dist(root,frame['localTip'])
    assert abs(maximum['peakError']-10*source_scale)<.001 and maximum['peakTime']==.375,maximum
    write(out/'shoe-broken-script.json',spec)
    # Running the same candidate with the file tool leaves the authored project and its history untouched.
    cli=cli_audit(project,out/'shoe-broken-script.json',tmp/'cli.json',2)
    assert found['frames']==cli['frames'] and found['summary']==cli['summary']
    view={'id':'ankle','view':[11,849,145,150],'width':232,'height':240};times=[0,.375,.5,1.5,2]
    _,unchanged=capture(p,tmp/'original.zip',view,times)
    for cmd in [construct,bad]:dispatch(p,cmd)
    _,before=capture(p,tmp/'broken.zip',view,times)
    active={**spec,'commands':[]};assert p.evaluate('s=>studio.auditMotion(s)',active)['frames']==found['frames']
    current=p.evaluate('studio.replayIdentity()')
    failure=p.evaluate("""()=>{try{studio.dispatch({op:'batch',commands:[
      {op:'form.key',id:'shape-correction',at:[1],value:{scale:[1,1]}},{op:'constraint.move',id:'toe-goal',index:999}]});}
      catch(e){return e.message}}""")
    assert failure and p.evaluate('studio.replayIdentity()')==current
    dispatch(p,repair);fixed=p.evaluate('s=>studio.auditMotion(s)',active);assert fixed['passed']
    _,after=capture(p,tmp/'fixed.zip',view,times)
    assert all(difference(a,b)['max']==0 for a,b in zip(after,unchanged))
    altered=difference(before[2],after[2]);assert altered['over8']>50,altered
    full_view={'id':'whole','view':data['view'],'width':450,'height':1000}
    crop_view={'id':'foot','view':view['view'],'width':145,'height':150}
    _,whole=capture(p,tmp/'full-contact.zip',full_view,times)
    _,cropped=capture(p,tmp/'cropped-contact.zip',crop_view,times)
    crop_differences=[difference(c,a[849:999,11:156]) for c,a in zip(cropped,whole)]
    assert all(q['over8']==0 for q in crop_differences),crop_differences
    paint=lambda a:Image.fromarray(a.astype('uint8'))
    sheet(out/'ankle-contact.png',[('Control conflict · +6°',paint(before[2])),('Corrected · +6°',paint(after[2]))],232)
    p.locator('#undo').click();assert p.evaluate('s=>studio.auditMotion(s)',active)['frames']==found['frames']
    p.locator('#redo').click();p.evaluate('studio.seek(.5)')
    saved=tmp/'fixed.json'
    with p.expect_download() as dl:p.locator('#save').click()
    dl.value.save_as(saved);p.close()
    h=tmp/'fixed.html';pack(saved,h);fresh=open_page(browser,h,(700,650),False)
    assert fresh.evaluate('s=>studio.auditMotion(s)',active)['frames']==fixed['frames'];fresh.close()
    repaired={**spec,'commands':[construct,bad,repair]};write(out/'shoe-repair-script.json',repaired)
    checked=cli_audit(project,out/'shoe-repair-script.json',tmp/'clean.json',0)
    assert checked['frames']==fixed['frames']
    return {'samples':len(found['frames']),'failures':found['summary'],'ikAtPeak':err,'contactAtPeak':maximum,
            'invalidTransactionMessage':failure,'repairedExtremePixelChanges':altered,'repairedMatchesOriginal':True,
            'offOriginCropAtSamePixelScale':crop_differences,'uiCliFramesEqual':True,'savedReopenedUndoRedo':True}


def mesh(browser,tmp):
    src=tmp/'mesh.svg';src.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g id="cloth" transform="translate(5 7)"><g transform="translate(2 3)"><rect id="ink" x="-2" y="-3" width="70" height="70" fill="#cb534f"/></g></g><circle id="ring" cx="85" cy="40" r="5"/></svg>',encoding='utf8')
    m=import_project(src);m['rig']['parameters']={'u':{'min':0,'max':1}};m['pose']={'u':0}
    m['rig']['skins']=[{'id':'skin','target':'cloth','mesh':{'vertices':[[0,0],[60,0],[60,60],[0,60]],'triangles':[[0,1,2],[0,2,3]]}}]
    def form(id,target,value):return {'id':id,'target':target,'axes':[{'parameter':'u','keys':[0,1]}],'keys':[{'at':[1],'value':value}]}
    m['rig']['forms']=[form('bend','cloth',{'offsets':[[0,0],[-50,70],[0,0],[0,0]]}),form('pinch','ring',{'scale':[0,1]})]
    m['animation']={'duration':2,'tracks':{'u':[[0,0,'linear'],[1,1,'linear'],[2,0]]}}
    proj=tmp/'mesh.json';write(proj,m);entry=tmp/'mesh.html';pack(proj,entry);p=open_page(browser,entry,(600,500),False)
    spec={'schema':1,'commands':[],'times':[0,.25,.5,.75,1,1.5,2,.25],'audit':{'tolerance':.001,'contacts':[
        {'id':'painted-child','a':{'target':'ink','point':[38,17]},'b':{'target':'cloth','point':[40,20]}}]}}
    report=p.evaluate('s=>studio.auditMotion(s)',spec);assert set(q['code'] for q in report['summary'])=={'mesh-fold','singular-surface'},report['summary']
    for row in report['frames']:
        t=row['time'];u=1-abs(1-t);contact=row['contacts'][0]
        # (40,20) = mean of the three vertices of the first source triangle.
        assert math.dist(contact['a'],[45-u*50/3,27+u*70/3])<.001,(row,contact)
        assert contact['error']<.0001
        if t==1:
            fold=next(v for v in row['issues'] if v['code']=='mesh-fold')['faces'][0]
            assert fold['index']==0 and abs(fold['areaRatio']+1)<1e-8
    assert report['frames'][1]==report['frames'][-1]
    drawing_point = [45, 27]
    source = {'id':'painted-child', 'a':{'target':'ink','space':'svg','point':drawing_point},
              'b':{'target':'cloth','space':'svg','point':drawing_point}}
    same = {**spec, 'audit':{**spec['audit'], 'contacts':[source]}}
    assert p.evaluate('s=>studio.auditMotion(s)',same)==report
    assert 'rendering' not in report
    spec['audit']['rendering']=True
    extra=p.evaluate('s=>studio.auditMotion(s)',spec)
    runs=extra.pop('rendering')['cloth']
    assert extra==report
    assert runs[0]['draw']=={'method':'source-affine','triangles':2},runs
    assert runs[1]['draw']=={'method':'svg-sampling','triangles':2,'sampledFaces':2},runs
    assert runs[-1]['draw']==runs[1]['draw'] and runs[-1]['from']==7
    p.close();return {'summary':report['summary'],'times':spec['times'],'maxMeshContactError':max(r['contacts'][0]['error'] for r in report['frames'])}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);out=parser.parse_args().output.resolve();out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as d,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(d);results={'shoe':shoe(browser,tmp,out),'mesh':mesh(browser,tmp),'browser':browser.version}
    write(out/'audit.json',results);print(json.dumps(results,ensure_ascii=False))
