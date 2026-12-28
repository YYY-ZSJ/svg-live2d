"""Paint one real pointer stroke, preserve a locked material point, and verify the saved animated mesh."""
import argparse
import json
import math
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import browser_for,open_page,pack,screenshot
from test_skeleton_affine_editor import prepare
from verify_head import diff,picture,sheet

GET="studio.snapshot().rig.skins.find(s=>s.id==='woven')"


def save(page,path):
    with page.expect_download() as download:page.locator('#save').click()
    download.value.save_as(path)


def handles(group,indices):
    nodes=[group.locator(f'circle[data-handle="{i}"]') for i in indices];nodes[0].scroll_into_view_if_needed()
    return [node.evaluate("""e=>{const p=new DOMPoint(e.cx.baseVal.value,e.cy.baseVal.value).matrixTransform(e.getScreenCTM());
             return [p.x,p.y];}""") for node in nodes]


def paint(browser,tmp,out):
    _,entry=prepare(tmp);p=open_page(browser,entry,(1280,920),capture=False)
    p.evaluate("""()=>studio.dispatch({op:'batch',commands:[
      {op:'param.set',id:'lift',value:{min:-1,max:1},initial:0},
      {op:'skeleton.set',value:{id:'cloth-pull',x:49,y:48,angle:0,length:6,drivers:{x:[{parameter:'lift',gain:4}],y:[{parameter:'lift',gain:-14}]}}},
      {op:'track',name:'lift',keys:[[0,0],[1.5,1],[3,0]]}]})""")
    before=tmp/'before.json';save(p,before)
    group=p.locator('details').filter(has=p.get_by_label('建模类别')).first
    group.locator('summary').first.click();group.get_by_label('建模类别').select_option('skin');group.get_by_label('建模条目').select_option('woven')
    group.get_by_text('图上编辑骨点与网格',exact=True).click()
    group.get_by_label('权重骨骼').select_option('cloth-pull');group.get_by_label('画布工具').select_option('lock')
    group.get_by_label('笔刷半径（源坐标）').fill('7')
    x,y=handles(group,[7])[0];p.mouse.click(x,y)
    assert p.evaluate(GET+'.weightLocks')=={'cloth-pull':[7]}
    assert '1/15' in group.get_by_label('当前权重锁').inner_text()
    group.get_by_label('画布工具').select_option('set');group.get_by_label('笔刷衰减').select_option('constant')
    group.get_by_label('笔刷权重',exact=True).fill('.65');a,b=handles(group,[5,9]);previous=p.evaluate('studio.snapshot().revision')
    p.mouse.move(*a);p.mouse.down();p.mouse.move(*b,steps=9);p.mouse.up()
    after=p.evaluate(GET);assert p.evaluate('studio.snapshot().revision')==previous+1
    changed=[i for i,w in enumerate(after['vertexWeights']) if w.get('cloth-pull',0)>0]
    assert changed==[5,6,8,9],(changed,p.locator('#msg').inner_text())
    assert all(math.isclose(after['vertexWeights'][i]['cloth-pull'],.65) for i in changed)
    group.locator('circle[data-handle="7"]').evaluate("""e=>{const host=e.getRootNode().host;host.dataset.weightTestView='true';}""")
    p.locator('[data-weight-test-view]').screenshot(path=str(out/'weight-brush-view.png'))
    p.locator('#undo').click();assert all(w.get('cloth-pull',0)==0 for w in p.evaluate(GET+'.vertexWeights'))
    p.locator('#redo').click();assert p.evaluate(GET)==after
    group.get_by_text('自动权重的候选骨与范围',exact=True).click()
    group.get_by_label('自动权重候选骨（不选使用全部）').select_option(['cloth-pull'])
    group.get_by_label('每顶点最大骨数').fill('1');group.get_by_role('button',name='按骨距计算权重').click()
    automatic=p.evaluate(GET);assert automatic['vertexWeights'][0]=={'cloth-pull':1} and automatic['vertexWeights'][7]==after['vertexWeights'][7]
    p.locator('#undo').click();assert p.evaluate(GET)==after
    saved=tmp/'weights.svgrig.json';save(p,saved);p.locator('#file').set_input_files(saved);assert p.evaluate(GET)==after
    p.close();return before,saved,changed


def check_motion(browser,tmp,before,saved,changed,out):
    paths=[tmp/'before.html',tmp/'after.html',tmp/'editor.html']
    pack(before,paths[0]);pack(saved,paths[1]);pack(saved,paths[2],'editor')
    a,b,c=[open_page(browser,path,(600,360)) for path in paths];frames=[];max_error=locked_error=0
    for value in [-1,-.5,0,.5,1]:
        opts={'turn':0,'bend':0,'smile':0,'wardrobe':0,'lift':value}
        old,new=[page.evaluate('p=>studio.preview(p,{inspectGeometry:true}).modeling.meshes.sleeve.surfaceMap.svg',opts) for page in [a,b]]
        for i,(u,v) in enumerate(zip(old,new)):
            weight=.65 if i in changed else 0
            max_error=max(max_error,math.dist(v,[u[0]+value*4*weight,u[1]-value*14*weight]))
        locked_error=max(locked_error,math.dist(old[7],new[7]))
        if value in [-1,0,1]:frames.append(picture(screenshot(b)))
    assert max_error<.0001 and locked_error<.0001,(max_error,locked_error)
    changed_pixels=diff(picture(screenshot(a)),picture(screenshot(b)))['pixels_gt2'];assert changed_pixels>650
    for t in [0,.5,1,1.5,2.25,3]:
        b.evaluate('t=>studio.seek(t)',t);c.evaluate('t=>studio.seek(t)',t)
        assert diff(picture(screenshot(b)),picture(screenshot(c)))['max_rgb']==0
    assert diff(frames[1],picture(screenshot(b)))['max_rgb']==0
    sheet(out/'weight-brush-motion.png',list(zip(['反向拉动','原稿','正向拉动'],frames)),250)
    for page in [a,b,c]:page.close()
    return {'controlledVertexIds':changed,'lockedVertex':7,'maxIndependentPositionError':max_error,'maxLockedDisplacement':locked_error,
            'changedPixelsAtFullPose':changed_pixels,'sweepPoses':5,'editorPlayerFrames':6,'loopAndPlayerMaxRgb':0,
            'oneStrokeOneHistoryEntry':True,'candidateAutoPreservedLock':True,'lockAndWeightsReopened':True}


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);ap.add_argument('--project',type=Path)
    args=ap.parse_args();args.output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(folder);before,saved,changed=paint(browser,tmp,args.output);metrics=check_motion(browser,tmp,before,saved,changed,args.output)
        if args.project:args.project.write_bytes(saved.read_bytes())
        metrics['browser']=browser.version
    text=json.dumps(metrics,ensure_ascii=False,indent=2);(args.output/'weight-brush-browser.json').write_text(text,encoding='utf8',newline='\n');print(text)


if __name__=='__main__':main()
