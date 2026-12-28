"""Exercise source-ink proposals, independent negative paints and two shared material maps in Chromium."""
import argparse
import json
import os
import tempfile
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for, open_page, pack
from test_creation_chain import dispatch
from verify_ink_companions import evidence, rgb
from verify_structure import command, write
from vision_anime_editor_check import live_server


ART='''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 175">
 <defs><linearGradient id="paint"><stop stop-color="#de8141"/><stop offset="1" stop-color="#f5ca78"/></linearGradient></defs>
 <g id="actor" transform="translate(8 2)">
  <path id="hair" d="M54 18Q44 64 52 137L62 139Q74 56 66 19Z" data-spine="60,18 59,66 57,138" fill="url(#paint)"/>
  <g transform="translate(2 -1)"><path id="perimeter" d="M52 19Q42 65 50 138" fill="none" stroke="#682643" stroke-width="1.05"/></g>
  <path id="compound" d="M66 19Q74 56 62 139 M145 35Q157 59 174 65" fill="none" stroke="#2f4863" stroke-width="1.05"/>
  <path id="sleeve" d="M69 60Q88 62 103 77L103 108Q84 87 68 79Z" fill="#5689bd"/>
  <path id="sleeve-seam" d="M68 55Q69 65 68 72Q83 86 99 100" stroke="#263852" stroke-width=".85" fill="none"/>
 </g></svg>'''


def setup(tmp,kind):
    source=tmp/'scene.svg';source.write_text(ART,'utf8')
    file=tmp/(kind+'.json');write(file,import_project(source))
    ops=[{'op':'param.set','id':'sway','value':{'min':-1,'max':1},'initial':0}]
    if kind=='curve':
        ops.append({'op':'curve.fromSpine','value':{'id':'paint','target':'hair','segments':7,'widths':[[0,20],[1,20]],
                    'caps':[5,5],'controls':[{'u':0,'drivers':[]},{'u':.5,'drivers':[{'parameter':'sway','gain':12}]},
                                            {'u':1,'drivers':[{'parameter':'sway','gain':34}]}]}})
    else:
        ops.extend([{'op':'skeleton.set','value':{'id':'root','x':68,'y':20,'length':54,'angle':90}},
                    {'op':'skeleton.set','value':{'id':'branch','parent':'root','x':54,'y':0,'length':62,'angle':0,
                                                 'drivers':{'angle':[{'parameter':'sway','gain':28}]}}},
                    {'op':'skin.set','value':{'id':'paint','target':'hair','mesh':{'vertices':[[36,12],[80,12],[36,70],[80,70],[36,144],[80,144]],
                     'triangles':[[0,1,2],[1,3,2],[2,3,4],[3,5,4]]},
                     'vertexWeights':[{'root':1},{'root':1},{'root':.6,'branch':.4},{'root':.6,'branch':.4},{'branch':1},{'branch':1}]}}])
    command(file,ops);return file


def binding(report):
    rows={r['target']:r['decision'] for r in report['candidates']}
    assert rows.get('perimeter')=='whole-candidate' and rows.get('compound')=='local-review',rows
    assert rows.get('sleeve-seam')=='local-review' and rows.get('sleeve')!='whole-candidate',rows
    return {'op':'structure.bindInk','evidence':report,'selections':[{'target':'perimeter','mode':'whole'},
            {'target':'compound','mode':'local'}],'note':'原作者独立笔触、共用线的局部、相邻袖口分别确认'}


def same_surface(page):
    out=[]
    for s in [-1,-.5,0,.5,1,0]:
        data=page.evaluate("""v=>{const m=studio.preview({sway:v},{inspectGeometry:true}).modeling;
          const p=studio.snapshot().rig.inkBindings.find(r=>r.mode==='local').piece;
          return [m.meshes.hair,m.meshes.perimeter,m.meshes[p]].map(z=>({points:z.surfaceMap.svg,affine:z.affine}));}""",s)
        a=np.array(data[0]['points']);err=max(float(abs(np.array(z['points'])-a).max()) for z in data[1:])
        assert err<1e-4 and (s==0 or not data[0]['affine']),(s,err,data[0]['affine'])
        out.append({'at':s,'sharedVertexMax':err,'affine':data[0]['affine']})
    return out


def negative(page,cmd,expected):
    try:dispatch(page,cmd)
    except Exception as exc:assert expected in str(exc),exc
    else:raise AssertionError(expected)


def validate(tmp,browser,kind):
    file=setup(tmp,kind);report=evidence(file,'hair',tmp/(kind+'-observed.json'));cmd=binding(report)
    entry=tmp/(kind+'-editor.html');pack(file,entry,'editor');page=open_page(browser,entry,(540,410))
    before=rgb(page);base=page.evaluate('studio.snapshot().revision')
    negative(page,{**cmd,'selections':[{'target':'compound','mode':'whole'}]},'局部圈选')
    assert page.evaluate('studio.snapshot().revision')==base
    page.evaluate('c=>studio.previewCommand(c)',cmd);page.evaluate('studio.discardPreview()')
    assert np.array_equal(rgb(page),before)
    original=page.evaluate('studio.snapshot().source.svg')
    dispatch(page,cmd);assert np.array_equal(rgb(page),before)
    bound=page.evaluate('studio.snapshot()')
    assert all(l['sourceKind']==('curve' if kind=='curve' else 'skin') and l['source']=='paint' for l in bound['rig']['meshLinks'])
    report=same_surface(page);page.evaluate("studio.preview({sway:1})");positive=rgb(page)
    dispatch(page,{'op':'undo'});assert not page.evaluate("studio.snapshot().rig.inkBindings?.length")
    dispatch(page,{'op':'redo'});page.evaluate("studio.preview({sway:1})");assert np.array_equal(rgb(page),positive)
    negative(page,cmd,'重新测量')
    for r in bound['rig']['inkBindings']:dispatch(page,{'op':'structure.unbindInk','id':r['id']})
    assert page.evaluate('studio.snapshot().source.svg')==original
    page.close()
    saved=tmp/(kind+'-saved.json');write(saved,bound);entry=tmp/(kind+'-reopened.html');pack(saved,entry,'player')
    page=open_page(browser,entry,(540,410));page.evaluate("studio.preview({sway:1})");assert np.array_equal(rgb(page),positive)
    roll=same_surface(page);assert roll==report
    # The second subpath far to the right must remain stationary at the extreme; its coordinates
    # are far from both the motion envelope and the local source-ink stencil.
    page.evaluate("studio.preview({sway:0})");rest=rgb(page)
    assert np.array_equal(rest[:,330:410],positive[:,330:410]);page.close()
    return {'samples':report,'restUndoRedoReopenMaxRGB':0,'unrelatedSubpathRGB':0}


def editor(tmp,browser,out):
    file=setup(tmp,'curve')
    with live_server(file,os.environ.copy()) as url:
        page=browser.new_page(viewport={'width':1280,'height':900});page.goto(url);page.wait_for_function('!!window.studio')
        outer=page.locator('details').filter(has=page.locator('[data-scan]')).first;outer.locator(':scope > summary').click()
        box=outer.locator('details').filter(has=page.locator('[data-ink-owner]'));box.locator(':scope > summary').click()
        box.locator('[data-ink-owner]').fill('hair');box.locator('[data-ink-owner]').press('Tab')
        board=box.locator('svg');board.scroll_into_view_if_needed()
        # The selected polygon encloses both sides of the strand but excludes the writing at right.
        for x,y in [(42,14),(85,14),(83,147),(44,147)]:
            xy=board.evaluate('(n,p)=>{const q=new DOMPoint(...p).matrixTransform(n.getScreenCTM());return [q.x,q.y]}',[x,y])
            page.mouse.click(*xy)
        box.locator('[data-ink-full]').check()
        box.locator('[data-ink-measure]').click();box.locator('[data-ink-rows] input[name=perimeter]').wait_for(timeout=90000)
        box.locator('input[name=perimeter]').check();box.locator('input[name=compound]').check()
        box.locator('[data-ink-note]').fill('原画圈内发线，共用笔触的右侧远段固定')
        box.locator('[data-ink-preview]').click();assert not page.evaluate('studio.snapshot().rig.inkBindings?.length')
        box.locator('[data-ink-apply]').click();page.wait_for_function('studio.snapshot().rig.inkBindings?.length===2')
        box.screenshot(path=out/'editor.png');saved=page.evaluate('studio.snapshot().rig.inkBindings');page.close()
    assert len(json.loads(file.read_bytes())['rig']['inkBindings'])==2
    return {'savedModes':{r['target']:r['mode'] for r in saved},'actualMousePolygonPoints':4}


def reweight(tmp,browser):
    source=tmp/'shared.svg';source.write_text(ART,'utf8');file=tmp/'shared.json';write(file,import_project(source))
    command(file,[{'op':'param.set','id':'sway','value':{'min':-1,'max':1},'initial':0},
                  {'op':'skeleton.set','value':{'id':'fixed','x':68,'y':26,'length':48,'angle':90}},
                  {'op':'skeleton.set','value':{'id':'turn','x':68,'y':26,'length':48,'angle':90,'drivers':{'angle':[{'parameter':'sway','gain':30}]}}},
                  {'op':'skin.set','value':{'id':'paint','target':'hair','weights':{'fixed':1}}}])
    measured=evidence(file,'hair',tmp/'shared-observed.json');cmd=binding(measured);command(file,[cmd])
    html=tmp/'shared.html';pack(file,html,'editor');page=open_page(browser,html,(540,410))
    inspect="""v=>{studio.preview({sway:v});const svg=document.querySelector('#drawing svg'),r=studio.snapshot().rig.inkBindings.find(s=>s.piece);
      return ['hair','perimeter',r.piece,'sleeve-seam'].map(id=>{let m=svg.getElementById(id).getScreenCTM();return [m.a,m.c,m.e,m.b,m.d,m.f,0,0,1];});}"""
    def deltas():
        rest=np.array(page.evaluate(inspect,0)).reshape(-1,3,3);peak=np.array(page.evaluate(inspect,1)).reshape(-1,3,3)
        return peak@np.linalg.inv(rest)
    old=deltas();assert np.allclose(old,np.eye(3))
    dispatch(page,{'op':'skin.set','value':{'id':'paint','target':'hair','weights':{'fixed':.25,'turn':.75}}})
    new=deltas();assert np.allclose(new[0],new[1],atol=2e-5) and np.allclose(new[0],new[2],atol=2e-5)
    assert not np.allclose(new[0],np.eye(3)) and np.allclose(new[3],np.eye(3))
    assert len(page.evaluate('studio.snapshot().rig.skins'))==1
    page.close();return {'liveOwnerWeightEdit':True,'copiedSkins':0,'touchingSleeveDelta':0}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);out=p.parse_args().output.resolve();out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(folder);result={k:validate(tmp,browser,k) for k in ['curve','mesh']}
        result['editor']=editor(tmp,browser,out);result['rigid']=reweight(tmp,browser)
    write(out/'binding-check.json',result);print(result)
