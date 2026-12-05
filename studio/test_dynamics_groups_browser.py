"""Author a two-input physics group, verify SVG attachments, output mixing and a reopened project."""
import argparse
import json
import math
import shutil
import tempfile
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,open_page,pack
from test_export_media import difference,screenshot_surface,truth_page
from test_motion_events_browser import cli

SIZE=(435,564)
VIEW=[95,140,650,842.76]
POINTS={'hair_front_B1':[[410,229],[289,412]],'cape':[[271,581],[501,632],[335,836.5]],'pendant_gem':[[164,855],[61,908]]}


def author(tmp,browser):
    src=tmp/'mouse.svgrig.json';shutil.copyfile(HERE/'examples/mouse-head.svgrig.json',src)
    cli('apply',src,HERE/'motion-mouse.json')
    amplitude={'op':'batch','commands':[
        {'op':'param.set','id':'inertiaWeight','value':{'min':0,'max':1,'default':1}},
        {'op':'track','name':'inertiaWeight','keys':[[0,.4,'linear'],[1.5,1,'linear'],[3,.35,'linear'],[5,.4]]}]}
    cli('apply',src,'-',command=amplitude)
    html=tmp/'editor.html';pack(src,html,'editor');p=open_page(browser,html,(1200,850),False)
    p.get_by_text('物理组与输入混合',exact=True).click();g=lambda k:p.locator(f'[data-pg="{k}"]')
    g('id').fill('upper');g('label').fill('发梢与披肩');g('strength').fill('.8');g('strengthParameter').select_option('inertiaWeight')
    g('add').click()
    for row,(param,gain,norm) in zip(g('rows').locator('fieldset').all(),[('yaw',22,True),('pitch',-.65,False)]):
        row.locator('[data-pi="parameter"]').select_option(param);row.locator('[data-pi="gain"]').fill(str(gain))
        row.locator('[data-pi="normalized"]').set_checked(norm)
    g('save').click();p.wait_for_function("studio.snapshot().rig.physicsGroups?.[0]?.inputs.length===2")
    p.get_by_text('跟随惯性',exact=True).click();s=lambda k:p.locator(f'[data-m="{k}"]')
    for id,weight in [('fringe_inertia',1),('cape_inertia',.55)]:
        s('spring').select_option(id);s('physicsGroup').select_option('upper');s('driver').select_option('');s('outputWeight').fill(str(weight));s('writeSpring').click()
        p.wait_for_function("id=>studio.snapshot().rig.physics.find(s=>s.id===id).group==='upper'",arg=id)
    assert 'cape' in g('outputs').inner_text() and 'hair_front_B1' in g('outputs').inner_text()
    old=p.evaluate('studio.physicsAt(.75)');g('strength').fill('.3');g('save').click()
    now=p.evaluate('studio.physicsAt(.75)')
    for i in [0,1]:assert abs(now[i]['offset']-old[i]['offset']*.3/.8)<1e-10
    p.locator('#undo').click();assert old==p.evaluate('studio.physicsAt(.75)')
    p.locator('#redo').click();assert now==p.evaluate('studio.physicsAt(.75)')
    p.locator('#undo').click()
    state=p.evaluate('studio.seek(1.375).physics')
    with p.expect_download() as dl:p.locator('#save').click()
    saved=tmp/'grouped.svgrig.json';dl.value.save_as(saved)
    source_model=json.loads(src.read_text(encoding='utf8'));m=json.loads(saved.read_text(encoding='utf8'))
    assert m['source']['svg']==source_model['source']['svg']
    commands=[*amplitude['commands'],{'op':'physics-group',**m['rig']['physicsGroups'][0]}]
    for spring in m['rig']['physics'][:2]:
        commands.append({'op':'physics-set','id':spring['id'],'group':spring['group'],'weight':spring['weight'],'driver':spring['driver']})
    p.close()
    return saved,{'op':'batch','commands':commands},state


def anchors(p,t):
    return p.evaluate("""([t,points])=>{renderTruth(t);const svg=document.querySelector('body>div>svg');
      return Object.fromEntries(Object.entries(points).map(([id,positions])=>[id,positions.map(([x,y])=>{
        const p=new DOMPoint(x,y).matrixTransform(svg.getElementById(id).getScreenCTM());return [p.x,p.y];})]));}""",[t,POINTS])


def check(root,tmp,browser):
    saved,cmd,persisted=author(tmp,browser);html=tmp/'on.html';pack(saved,html)
    resume=open_page(browser,html,(850,730),False);assert resume.evaluate('studio.observe().physics')==persisted;resume.close()
    muted=tmp/'muted.json';shutil.copyfile(saved,muted)
    cli('apply',muted,'-',command={'op':'physics-group','id':'upper','enabled':False})
    mh=tmp/'off.html';pack(muted,mh)
    a=truth_page(browser,html,SIZE,VIEW);b=truth_page(browser,mh,SIZE,VIEW)
    frames=a.evaluate("""()=>Array.from({length:121},(_,i)=>{const t=i/24,frame=renderTruth(t);
        return {t,pose:frame.pose,physics:frame.physics};})""")
    for row in frames:
        p=row['pose'];expected=22*p['yaw']/16-.65*p['pitch']
        for i,(sg,w) in enumerate([(1.25,1),(1.8,.55)]):
            d=row['physics'][i];assert abs(d['input']-sg*expected)<1e-10 and abs(d['weight']-.8*w*p['inertiaWeight'])<1e-11
    seam=max(abs(a[n]-b[n]) for a,b in zip(frames[0]['physics'],frames[-1]['physics']) for n in ('position','velocity','offset'))
    assert seam<1e-8,seam
    for i in [69,1,120,12,72,0,117,43]:
        assert a.evaluate('t=>renderTruth(t).physics',frames[i]['t'])==frames[i]['physics']
    picked=max(frames,key=lambda f:min(abs(f['physics'][0]['offset']),abs(f['physics'][1]['offset'])));t=picked['t']
    outside=cli('physics',saved,t)
    for p,q in zip(outside,picked['physics']):
        assert p.keys()==q.keys()
        for k,value in p.items():
            if isinstance(value,(float,int)):assert abs(value-q[k])<1e-10,(k,value,q[k],t)
            else:assert value==q[k]
    cli_error=max(abs(p[k]-q[k]) for p,q in zip(outside,picked['physics']) for k in ('input','weight','position','velocity','offset') if k in p)
    active_img=screenshot_surface(a,t);muted_img=screenshot_surface(b,t);diff=difference(active_img,muted_img)
    pts,baseline=anchors(a,t),anchors(b,t)
    movement={k:[math.dist(v,p) for v,p in zip(pts[k],baseline[k])] for k in pts}
    root_error=max(movement['hair_front_B1'][0],*movement['cape'][:2])
    assert root_error<1e-4 and min(movement['hair_front_B1'][-1],movement['cape'][-1])>1 and max(movement['pendant_gem'])<1e-9,movement
    assert diff['over8']>500,diff
    sheet=Image.new('RGBA',(SIZE[0]*2,SIZE[1]))
    for j,img in enumerate([muted_img,active_img]):sheet.paste(Image.fromarray(img.astype('uint8')),(SIZE[0]*j,0))
    sheet.save(root/'mouse-groups.png');(root/'mouse-group-commands.json').write_text(json.dumps(cmd,indent=2,ensure_ascii=False),encoding='utf8')
    a.close();b.close()
    return {'samples':len(frames),'t':t,'cyclicError':seam,'maxRootShiftPx':root_error,'displacementsPx':movement,
        'sameTimeDifference':diff,'physics':picked['physics'],'reverseSeekCount':8,'restoredAt':1.375,'nodeChromeMaxError':cli_error}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);out=parser.parse_args().output.resolve();out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as temp,sync_playwright() as api,browser_for(api) as browser:
        result=check(out,Path(temp),browser)
    (out/'checks.json').write_text(json.dumps(result,indent=2),encoding='utf8');print(json.dumps(result,ensure_ascii=False))
