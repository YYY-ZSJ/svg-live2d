"""Real Chrome checks for local SVG paint attribution, editable decisions and rest-view fidelity."""
import argparse
import io
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack,screenshot
from test_capability_surfaces import call
from verify_structure import command,write
from vision_native_orders import measure


def fixture(result):
    rows=result['candidates'];pairs={(c['front'],c['behind']) for c in rows}
    assert pairs=={('sleeve','cloth'),('clipped-strip','behind-windows'),('ribbon-front-left','braid-back-left'),('braid-front-right','ribbon-back-right')}
    windows=[c for c in rows if c['front']=='clipped-strip']
    assert len(windows)==2 and all(c['supportPixels']==270 for c in windows)
    for c in windows:
        a,b,_,_=c['bounds'];assert a>=148 and b>=28
        for y,l,r in c['runs']:assert 0<=l<r<=488 and (r<=332 or l>=350)
    trials={(r['front'],r['behind']):r for r in result['trials']}
    assert trials['edge-a','edge-b']['maxGain']==trials['edge-b','edge-a']['maxGain']==0
    assert trials['gauze','covered']['status']=='weak-or-mixed' and 160<=trials['gauze','covered']['maxGain']<=170
    assert 'inner-hidden' in result['budget']['unobservedPaintObjects']


def live_measurement(project,work):
    cli=['node',str(HERE/'cli.mjs')];revision=json.loads(project.read_bytes())['revision']
    exported=work/'file-candidate.json'
    subprocess.run([*cli,'native-orders',str(project),str(exported)],check=True,stdout=subprocess.DEVNULL)
    original=project.read_bytes();server=subprocess.Popen([*cli,'serve',str(project),'0'],stdout=subprocess.PIPE,text=True)
    try:
        address=server.stdout.readline().strip();op={'op':'structure.nativeMeasure','expectRevision':revision}
        status,result=call(address,'/api/command',op)
        assert status==200 and result==json.loads(exported.read_bytes()) and project.read_bytes()==original
        assert call(address,'/api/command',{**op,'expectRevision':revision+1})[0]==409
    finally:
        server.terminate();server.wait(timeout=8)


def editor(t,project,cache,proof):
    original=t/'studio.html';pack(project,original,'editor')
    with sync_playwright() as api,browser_for(api) as browser:
        page=open_page(browser,original,(1180,880),capture=False);panel=page.locator('details').filter(has=page.locator('[data-n="measure"]'))
        panel.locator(':scope > summary').click();area=panel.locator('fieldset').filter(has=page.get_by_text('原图局部遮挡',exact=True))
        area.locator('input[type=file]').set_input_files(cache)
        pick=area.get_by_label('前件与后件');pick.select_option(label='sleeve → cloth · candidate')
        assert area.locator('[data-n=picture] svg path').count()==1
        area.get_by_label('原图复核依据').fill('同色袖口在静止原画处遮住衣片')
        area.get_by_role('button',name='确认此处前后关系').click()
        state='studio.snapshot().structure.nativeOrders.candidates.find(c=>c.front==="sleeve")'
        page.wait_for_function(state+'.status==="confirmed"')
        area.get_by_role('button',name='选中后件').click();assert page.evaluate('studio.getSelection()')==['cloth']
        page.locator('#undo').click();assert page.evaluate(state)['status']=='candidate'
        page.locator('#redo').click();assert page.evaluate(state)['status']=='confirmed'
        area.locator('[data-n=rejected]').click();assert page.evaluate(state)['status']=='rejected'
        page.locator('#undo').click()
        saved=t/'reviewed.svgrig.json'
        with page.expect_download() as download:page.locator('#save').click()
        download.value.save_as(saved)
        page.locator('#file').set_input_files(saved);page.wait_for_function(state+'.status==="confirmed"')
        assert page.evaluate(state)['review']['note']=='同色袖口在静止原画处遮住衣片'
        panel.evaluate('n=>n.open=true');pick.select_option(label='sleeve → cloth · confirmed')
        if proof:area.screenshot(path=str(proof/'editor.png'))
        page.evaluate("studio.dispatch({op:'style',id:'sleeve',name:'fill',value:'#0088aa'})")
        assert area.locator('[data-n=confirmed]').is_disabled()
        error=page.evaluate("""async id=>{try{await studio.dispatch({op:'structure.nativeReview',id,status:'confirmed'});return '';}catch(e){return e.message}}""",page.evaluate(state)['id'])
        assert '重新测量' in error
        page.close()
        frames=[]
        for name,path in [('original',project),('reviewed',saved)]:
            html=t/(name+'-player.html');pack(path,html);p=open_page(browser,html,(488,248));images=[]
            for i in range(17):
                p.evaluate('t=>studio.seek(t)',i/8)
                images.append(np.asarray(Image.open(io.BytesIO(screenshot(p))).convert('RGB')))
            frames.append(images);p.close()
        assert all(np.array_equal(a,b) for a,b in zip(*frames))
        motion=int(np.any(frames[0][4]!=frames[0][0],axis=2).sum())
        assert motion>100 and np.array_equal(frames[0][0],frames[0][-1])
    return {'knownSameColorAndClippedContacts':True,'originalAndReviewedMaxRgbDifference':0,'movingPixels':motion,
            'comparedMotionSamples':17,'loopIdentical':True,'confirmationUndoRedoReopenAndStaleRefusal':True}


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--proof',type=Path);a=ap.parse_args()
    if a.proof:a.proof.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory() as folder:
        t=Path(folder);source=t/'drawing.json';cache=t/'measure.json'
        m=import_project(HERE/'examples'/'native-order-contacts.svg');write(source,m)
        command(source,[{'op':'param.set','id':'swing','value':{'min':-18,'max':18,'label':'袖口','unit':'°'},'initial':0},
                        {'op':'skeleton.set','value':{'id':'cuff-pivot','parent':None,'x':53,'y':22,'angle':90,'length':35,'drivers':{'angle':[{'parameter':'swing','gain':1}]}}},
                        {'op':'skin.set','value':{'id':'cuff','target':'sleeve','weights':{'cuff-pivot':1}}},
                        {'op':'motion-settings','duration':2,'loop':True},
                        {'op':'track','name':'swing','keys':[[0,0],[.5,18],[1,0],[1.5,-18],[2,0]]}])
        r=measure(source,488);fixture(r);write(cache,r)
        live_measurement(source,t)
        blend=t/'blended.json';m['source']['svg'][1]['style']='mix-blend-mode:multiply';write(blend,m)
        mixed=measure(blend,244)
        assert not mixed['candidates'] and 'mix-blend-mode' in mixed['budget']['sceneAbstention']
        out={**editor(t,source,cache,a.proof),'candidates':len(r['candidates']),'directionalTests':len(r['trials']),
             'unsupportedTransparentGain':next(q['maxGain'] for q in r['trials'] if q['front']=='gauze'),
             'hiddenIsUnobserved':'inner-hidden' in r['budget']['unobservedPaintObjects'],'blendWholeSceneRefused':True,
             'fileAndReadOnlyHttpIdentical':True,'staleHttpRevision':409}
        if a.proof:write(a.proof/'fixture-measurement.json',r);write(a.proof/'fixture-check.json',out)
        print(json.dumps(out))


if __name__=='__main__':main()
