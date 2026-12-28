"""Compare six connected SVG waist segments, two driven fabric panels and a free hem in Chromium."""
import argparse
import json
import math
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,open_page,pack,screenshot
from verify_head import diff,picture,sheet


def build(tmp):
    src=tmp/'raw.json';cmd="import {seamFixture} from './test_modeling_seam_fixture.mjs';console.log(JSON.stringify(seamFixture()));"
    src.write_bytes(subprocess.check_output(['node','--input-type=module','-e',cmd],cwd=HERE));entry=tmp/'setup.html';pack(src,entry,'editor');return src,entry


def bind(browser,entry,tmp):
    p=open_page(browser,entry,(1200,880),capture=False);ui=p.locator('details').filter(has=p.get_by_label('建模类别')).first
    ui.locator('summary').first.click();ui.get_by_label('建模类别').select_option('seam');ui.get_by_text('绑定两片表面的共享边',exact=True).click()
    ui.get_by_label('接缝 ID').fill('waist');ui.get_by_label('来源表面').select_option('cut-bodice');ui.get_by_label('跟随表面').select_option('cut-skirt')
    for side,ids in [('来源',range(14,21)),('跟随',range(7))]:
        grid=ui.get_by_label(side+'静止网格')
        for i in ids:grid.locator('[data-edge-vertex="'+str(i)+'"]').click()
        assert json.loads(ui.get_by_label(side+'边点序号').input_value())==list(ids)
    ui.get_by_label('邻近材料影响半径').fill('34');ui.get_by_role('button',name='保存共享边').click()
    assert p.evaluate("studio.snapshot().rig.sharedEdges[0].targetEdge")==list(range(7))
    p.evaluate("studio.dispatch({op:'pose',values:{swing:1}})");assert '6 段' in ui.get_by_label('当前接缝误差').inner_text()
    path=tmp/'waist.json'
    with p.expect_download() as download:p.locator('#save').click()
    download.value.save_as(path);p.locator('#undo').click();p.locator('#undo').click()
    assert not p.evaluate("studio.snapshot().rig.sharedEdges?.length")
    p.locator('#redo').click();assert p.evaluate("studio.snapshot().rig.sharedEdges.length")==1
    p.locator('#file').set_input_files(path);assert p.evaluate("studio.snapshot().rig.sharedEdges[0].sourceEdge")==list(range(14,21))
    p.close();return path


def colour_gaps(image,source,scale):
    # The board fills the viewport at exactly this scale. Count background-colour samples along the *visible* seam.
    gaps=0;im=image.convert('RGB')
    for j in range(6):
        a,b=source[14+j:16+j];length=math.dist(a,b);normal=[(a[1]-b[1])/length,(b[0]-a[0])/length]
        for i in range(1,13):
            u=i/13;x,y=[round(((1-u)*a[k]+u*b[k])*scale+2*normal[k]) for k in [0,1]]
            collar=(240,220,234);rgb=im.getpixel((x,y));gaps+=max(abs(c-r) for c,r in zip(collar,rgb))<13
    return gaps


def run(browser,tmp,src,bound,out):
    files=[tmp/'before.html',tmp/'after.html',tmp/'reopen.html'];pack(src,files[0]);pack(bound,files[1]);pack(bound,files[2],'editor')
    width=1024;scale=width/160
    a,b,c=[open_page(browser,file,(width,round(128*scale))) for file in files];samples=0;peak=free=source_error=0;images=[];before_gaps=[];after_gaps=[]
    moving=0;rest=None
    times=sorted(set([i/24 for i in range(73)]+[.8,2.1]))
    for t in times:
        poses=[]
        for page in [a,b,c]:
            # Seek and reinspect the same dynamic pose with material-coordinate observation enabled.
            pose=page.evaluate('t=>studio.seek(t).pose',t)
            poses.append(page.evaluate("p=>studio.preview(p,{inspectGeometry:true}).modeling",pose))
        raw,fixed,reopened=poses;one,two,three=[picture(screenshot(page)) for page in [a,b,c]]
        assert not fixed['folded'],fixed['folded']
        ui_diff=diff(two,three);assert ui_diff['max_rgb']==0,(t,ui_diff)
        for metric in ['initialGapPx','finalGapPx']:
            a_gap,b_gap=[r['sharedEdges']['waist'][metric] for r in [fixed,reopened]]
            assert abs(a_gap-b_gap)<1e-5,(t,metric,a_gap,b_gap)
        s,d=[fixed['meshes'][k]['surfaceMap']['svg'] for k in ['bodice','skirt']]
        x,y=[raw['meshes'][k]['surfaceMap']['svg'] for k in ['bodice','skirt']]
        source_error=max(source_error,max(math.dist(v,w) for v,w in zip(x,s)));free=max(free,max(math.dist(v,w) for v,w in zip(y[21:],d[21:])))
        for j in range(6):
            for k in range(15):
                u=k/14;p=[(1-u)*s[14+j][i]+u*s[15+j][i] for i in [0,1]];q=[(1-u)*d[j][i]+u*d[j+1][i] for i in [0,1]]
                peak=max(peak,math.dist(p,q));samples+=1
        if t==0:
            rest=two;assert diff(one,two)['max_rgb']==0;images.append(('中性姿态',two))
        if t in [.8,2.1]:
            gap=colour_gaps(one,s,scale);correct=colour_gaps(two,s,scale);before_gaps.append(gap);after_gaps.append(correct)
            images.extend([('原独立绑定',one),('同姿态六段接缝',two)])
        if t==3:assert diff(rest,two)['max_rgb']==0
        moving=max(moving,max(math.dist(y[21+i],y0) for i,y0 in enumerate([[39+12*j,99] for j in range(7)])))
    assert max(peak,source_error,free)<5e-5,(peak,source_error,free)
    assert max(after_gaps)==0 and sum(before_gaps)>0,(before_gaps,after_gaps)
    assert moving>5,moving
    sheet(out/'shared-waist.png',images,180)
    for p in [a,b,c]:p.close()
    return {'times':len(times),'rasterWidth':width,'fps':24,'edgeSegmentSamples':samples,'maximumGapSvg':peak,'sourceChangeSvg':source_error,'freeHemDifferenceSvg':free,
            'freeHemTravelSvg':moving,'extremeBackgroundSamplesAlongSeamBefore':before_gaps,'extremeBackgroundSamplesAlongSeamAfter':after_gaps,
            'restLoopAndReopenedPlayerMaxRGB':0,'undoRedoAndPanelPointPicking':True}


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);ap.add_argument('--project',type=Path)
    args=ap.parse_args();args.output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(folder);src,entry=build(tmp);bound=bind(browser,entry,tmp);report=run(browser,tmp,src,bound,args.output);report['browser']=browser.version
        if args.project:args.project.write_bytes(bound.read_bytes())
    text=json.dumps(report,indent=2,ensure_ascii=False);(args.output/'shared-edge-browser.json').write_text(text,encoding='utf8',newline='\n');print(text)


if __name__=='__main__':main()
