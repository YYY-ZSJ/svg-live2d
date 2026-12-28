"""Verify the author's flower, cuff and stationary anchors in the registered independent costume."""
import argparse
import math
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

from cloth_reference import EVIDENCE, write_report
from observe import browser_for
from test_cloth_exposure import player
from test_cloth_transfer import read
from test_creation_chain import capture


ROOT = EVIDENCE/'sobek-flower'


def observe(browser, directory, project):
    frozen = read(ROOT/'freeze.json')
    anchors, view, limits = frozen['sourceAnchors'], frozen['anchorCamera'], frozen['anchorConditions']
    raw = browser.new_page()
    raw.goto((ROOT/'source.svg').as_uri())
    coords = raw.evaluate('''a=>{const s=document.documentElement;return a.map(({id,point})=>{
      const m=s.getElementById(id).getScreenCTM().inverse().multiply(s.getScreenCTM());
      const p=new DOMPoint(...point).matrixTransform(m);return [id,p.x,p.y];});}''',anchors)
    raw.close()
    page = player(browser,directory,'flower-playback',read(project))
    times = limits['sampleTimes']
    _, images = capture(page,directory/'flower.zip',{'id':'full',**view},times)
    states = page.evaluate('''([times,coords])=>times.map(t=>{const state=studio.seek(t),s=document.querySelector('#drawing svg');
      return {slide:state.pose.slide,points:coords.map(([id,x,y])=>{const m=s.getScreenCTM().inverse().multiply(s.getElementById(id).getScreenCTM());
        const p=new DOMPoint(x,y).matrixTransform(m);return [p.x,p.y];})};})''',[times,coords])
    page.close()
    x,y,w,h=view['view']
    k=min(view['width']/w,view['height']/h)
    pad=[(view['width']-w*k)/2,(view['height']-h*k)/2]
    report=[]
    for time, image, state in zip(times,images,states,strict=True):
        phase=1-abs(1-time)
        slide=phase*phase*(3-2*phase)
        assert abs(slide-state['slide'])<1e-7
        coordinates=[];colors=[]
        for a, actual in zip(anchors,state['points'],strict=True):
            px,py=(v+slide*d for v,d in zip(a['point'],a['moves']))
            difference=math.dist(actual,(px,py))
            u,v=int(pad[0]+(px-x)*k),int(pad[1]+(py-y)*k)
            color_error=max(abs(int(old)-new) for old,new in zip(image[v,u,:3],a['rgb']))
            coordinates.append(difference);colors.append(color_error)
        report.append({'time':time,'maxSvgError':max(coordinates),'maxChannelError':max(colors),
                       'coordinates':coordinates,'colors':colors})
    return {'sourceSha256':frozen['cases']['left-sleeve']['sha256'],'order':[a['id'] for a in anchors],
            'camera':view,'passed':all(r['maxSvgError']<limits['maxSvgCoordinateError'] and
            r['maxChannelError']<=limits['maxPremultipliedColorChannelError'] for r in report),'frames':report}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project',type=Path);parser.add_argument('output',type=Path)
    args=parser.parse_args()
    with tempfile.TemporaryDirectory() as directory,sync_playwright() as api,browser_for(api) as browser:
        report=observe(browser,Path(directory),args.project)
    write_report(args.output,report)
    if not report['passed']:raise SystemExit('真实花袖的登记颜色或坐标超差，详见逐帧记录')
    print(len(report['frames']),len(report['order']),max(f['maxSvgError'] for f in report['frames']),max(f['maxChannelError'] for f in report['frames']))
