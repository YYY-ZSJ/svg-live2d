"""Exercise surface-preserving splits and a measured concave-quad diagonal repair in the real editor."""
import argparse
import json
import math
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import browser_for,open_page,pack,screenshot
from test_skeleton_affine_editor import prepare
from verify_head import diff,picture,sheet


def panel(page):
    group=page.locator('details').filter(has=page.get_by_label('建模类别')).first
    group.locator('summary').first.click();group.get_by_label('建模类别').select_option('skin');group.get_by_label('建模条目').select_option('woven')
    group.get_by_text('编辑网格拓扑与诊断翻折',exact=True).click();return group


def save(p,path):
    with p.expect_download() as dl:p.locator('#save').click()
    dl.value.save_as(path)


def refine(browser,tmp,original,entry):
    p=open_page(browser,entry,(1230,870),capture=False);ui=panel(p)
    ui.get_by_label('要编辑的网格三角形').select_option('2');ui.get_by_role('button',name='在面中心细分').click()
    s=p.evaluate("studio.snapshot().rig.skins.find(s=>s.id==='woven')")
    assert len(s['mesh']['vertices'])==16 and len(s['mesh']['triangles'])==18
    ui.get_by_role('button',name='三角形绘制推后').click()
    p.locator('#undo').click();assert p.evaluate("studio.snapshot().rig.skins.find(s=>s.id==='woven').mesh.triangles")==s['mesh']['triangles']
    refined=tmp/'refined.json';save(p,refined);p.close()
    a_html=tmp/'old.html';b_html=tmp/'refined.html';pack(original,a_html);pack(refined,b_html)
    a=open_page(browser,a_html,(600,360));b=open_page(browser,b_html,(600,360));peak=rgb=changed=0
    for bend,turn,smile in [(0,0,0),(35,22,1),(-31,-19,.65),(19,-32,.8)]:
        pose={'bend':bend,'turn':turn,'smile':smile,'wardrobe':0}
        data=[q.evaluate("p=>studio.preview(p,{inspectGeometry:true}).modeling.meshes.sleeve.surfaceMap",pose) for q in [a,b]]
        old,new=data[0]['svg'],data[1]['svg'];expected=[sum(old[i][k]/3 for i in data[0]['triangles'][2]) for k in [0,1]]
        peak=max(peak,math.dist(new[-1],expected),max(math.dist(x,y) for x,y in zip(new[:-1],old)))
        d=diff(picture(screenshot(a)),picture(screenshot(b)));rgb=max(rgb,d['max_rgb']);changed=max(changed,d['pixels_gt2'])
    a.close();b.close();assert peak<.0001 and changed<30,(peak,rgb,changed)
    return {'maxSplitVertexError':peak,'splitRasterMaxRGB':rgb,'splitPixelsGT2':changed,'splitPoses':4}


def folded_project(tmp,source):
    m=json.loads(source.read_bytes());s=m['rig']['skins'][0];s.pop('vertexWeights');s['weights']={'upper':1}
    s['mesh']={'vertices':[[-4,-18],[103,-18],[103,18],[-4,18]],'triangles':[[0,1,2],[0,2,3]]}
    m['rig']['parameters']['fold']={'min':0,'max':1};m['pose']['fold']=0
    m['rig']['forms']=[f for f in m['rig']['forms'] if f['target']!='sleeve']
    m['rig']['forms'].append({'id':'crease','target':'sleeve','axes':[{'parameter':'fold','keys':[0,1]}],
        'keys':[{'at':[1],'value':{'offsets':[[0,0],[-83,20],[0,0],[0,0]]}}]})
    m['animation']['tracks']['fold']=[[0,0],[1.5,1],[3,0]]
    path=tmp/'fold-project.json';path.write_text(json.dumps(m),encoding='utf8');return path


def repair(browser,tmp,out,original):
    entry=tmp/'fold.html';pack(original,entry,'editor');p=open_page(browser,entry,(1250,900),capture=False);ui=panel(p)
    p.evaluate("studio.dispatch({op:'pose',values:{fold:1}})")
    status=ui.get_by_label('网格翻折诊断');assert '1 处翻折' in status.inner_text() and '有向面积比' in status.inner_text()
    before=p.evaluate('studio.observe().modeling.foldDetails.sleeve')
    ui.get_by_role('button',name='按当前姿态修复可翻边的折叠').click();assert '0 处翻折' in status.inner_text(),p.locator('#msg').inner_text()
    fixed=tmp/'fixed.svgrig.json';save(p,fixed);p.locator('#undo').click();assert '1 处翻折' in status.inner_text()
    p.locator('#redo').click();assert '0 处翻折' in status.inner_text();p.locator('#file').set_input_files(fixed)
    assert not p.evaluate('studio.observe().modeling.foldDetails');p.close()
    paths=[tmp/'before.html',tmp/'after.html',tmp/'reopen.html'];pack(original,paths[0]);pack(fixed,paths[1]);pack(fixed,paths[2],'editor')
    a,b,c=[open_page(browser,q,(600,360)) for q in paths]
    for page in [a,b]:page.evaluate("studio.preview({fold:1,turn:0,bend:0})")
    first=picture(screenshot(a));last=picture(screenshot(b));delta=diff(first,last);assert delta['pixels_gt2']>300
    assert b.evaluate('studio.snapshot().history') == {'cursor':0,'entries':[]}
    c.evaluate("studio.dispatch({op:'undo'})");c.evaluate("studio.preview({fold:1,turn:0,bend:0})")
    assert diff(first,picture(screenshot(c)))['max_rgb']==0
    c.evaluate("studio.dispatch({op:'redo'})")
    for t in [0,.5,.9,1.5,2.2,2.65,3]:
        for page in [b,c]:assert not page.evaluate('t=>studio.seek(t).modeling.foldDetails',t)
        assert diff(picture(screenshot(b)),picture(screenshot(c)))['max_rgb']==0
    sheet(out/'topology-repair.png',[('翻折姿态',first),('同姿态换对角线',last)],270)
    for page in [a,b,c]:page.close()
    return fixed,{'beforeFold':before,'fixedChangedPixels':delta['pixels_gt2'],'poseSamplesAfterRepair':7,'reopenedEditorPlayerAndUndoMaxRGB':0}


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);ap.add_argument('--project',type=Path)
    args=ap.parse_args();args.output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(folder);src,edit=prepare(tmp);report=refine(browser,tmp,src,edit)
        fixed,r=repair(browser,tmp,args.output,folded_project(tmp,src));report.update(r,browser=browser.version)
        if args.project:args.project.write_bytes(fixed.read_bytes())
    data=json.dumps(report,ensure_ascii=False,indent=2);(args.output/'topology-browser.json').write_text(data,encoding='utf8',newline='\n');print(data)


if __name__=='__main__':main()
