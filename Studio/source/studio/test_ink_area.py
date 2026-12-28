"""保留水平交点原判，补充逐帧原笔闭合轮廓的面积积分。"""
import argparse
import json
import tempfile
from pathlib import Path

import numpy as np
from hair_fork_metrics import bound
from observe import browser_for, sync_playwright
from test_visible_ink_motion import AREA, PAINT, observe_ink, registration


def outline(browser,source,step):
    page=browser.new_page()
    try:
        page.goto(source.as_uri())
        return page.evaluate("""([id,step])=>{
          const nodes=[...document.getElementById(id).children].filter(n=>n.getAttribute('display')!=='none');
          const p=nodes[0],d=p.getAttribute('d');
          if(nodes.length!==1||d.match(/m/ig).length!==1||!/z$/i.test(d)||p.getAttribute('stroke'))
            throw Error('预期为已登记的一条闭合填色');
          const mat=document.documentElement.getScreenCTM().inverse().multiply(p.getScreenCTM());
          const length=p.getTotalLength(),n=Math.ceil(length/step);
          const path=Array.from({length:n},(_,i)=>{
            const q=p.getPointAtLength(length*i/n).matrixTransform(mat);
            return [q.x,q.y];
          });
          return [path,Number(getComputedStyle(p).opacity)];
        }""",[PAINT,step])
    finally:page.close()


def coverage(points,size,lines):
    """Integral of nonzero winding spans. Horizontal lengths are fractional."""
    width,height=size
    end=np.roll(points,-1,axis=0)
    lo,hi=np.minimum(points[:,1],end[:,1]),np.maximum(points[:,1],end[:,1])
    start,stop=np.ceil(np.array([lo,hi])*lines-.5).astype(int)
    counts=stop-start
    seg=np.repeat(np.arange(len(points)),counts)
    y=np.arange(len(seg))+np.repeat(start-np.cumsum(counts)+counts,counts)
    dx,dy=(end[seg]-points[seg]).T
    x=points[seg,0]+dx*((y+.5)/lines-points[seg,1])/dy
    assert y.min()>=0 and y.max()<height*lines and x.min()>=0 and x.max()<width
    order=np.lexsort((x,y))
    winding=np.cumsum(np.sign(dy[order]))
    enter=(winding!=0).astype(int)
    change=np.diff(enter,prepend=0)
    assert np.array_equal(y[order[change>0]],y[order[change<0]])
    delta=np.zeros((height,width+1))
    use=change!=0
    j=y[order[use]]//lines
    u=x[order[use]]
    i=u.astype(int)
    np.add.at(delta,(j,i),change[use]*(1-(u-i)))
    np.add.at(delta,(j,i+1),change[use]*(u-i))
    return delta[:,:-1].cumsum(axis=1)/lines


def native_area(browser,file,rest,spec,study,quality):
    x,y,w,_=spec['view']
    ratio=spec['displaySide']/w
    path,opacity=outline(browser,file,1/(ratio*study['outlineStepsPerPixel']*quality))
    faces,weights=map(np.asarray,zip(*bound(rest,np.array(path))))
    def at(mesh):
        points=np.einsum('ij,ijk->ik',weights,np.asarray(mesh['svg'])[faces])
        screen=(points-[x,y])*ratio
        return opacity*255*coverage(screen,spec['pixelSize'],study['verticalSamples']*quality)
    return at


def measure(browser,path,spec,study):
    controls=(0,12,36)
    def compare(spec,cfg,id_,ref,rest,frame):
        def native(scale):return native_area(browser,path/'reference.svg',rest[PAINT],spec,study,scale)
        area,finer=native(1),native(2)
        rows=[]
        for i in range(spec['frames']):
            row={'frame':i,'png':{}}
            for k in study['scales']:
                maps,rgba=frame(i/spec['fps'],k)
                if not row['png']:
                    truth=area(maps[PAINT])
                    total=float(truth.sum())
                    assert total>0
                    if i in controls:row['refinement']=float(abs(finer(maps[PAINT])-truth).sum()/total)
                alpha=rgba[:,:,3]
                d=abs(alpha-truth)
                m={'l1':float(d.sum()/total),'peak':float(d.max()),'mass':float(alpha.sum()/total-1)}
                if i in controls:
                    m['shifted']=float(abs(np.roll(alpha,5,axis=1)-truth).sum()/total)
                    assert m['shifted']>m['l1']
                row['png'][k]=m
            rows.append(row)
        average={k:float(np.mean([r['png'][k]['l1'] for r in rows])) for k in study['scales']}
        print(id_,average,'refinement',max(r.get('refinement',0) for r in rows),flush=True)
        return {'id':id_,'average':average,'frames':rows}
    return compare


def run(out):
    spec=registration()
    study=json.loads((AREA/'ink-area-protocol.json').read_bytes())
    rows=[]
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        for id_ in spec['testedPaths']:
            folder=Path(tmp)/id_
            folder.mkdir()
            score=measure(browser,folder,spec,study)
            rows.append(observe_ink(browser,folder,spec,id_,score))
    out.write_text(json.dumps(rows,separators=(',',':'))+'\n',encoding='utf8',newline='\n')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    run(parser.parse_args().output)
