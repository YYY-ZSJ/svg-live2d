"""Check the registered worst in-triangle alpha point against a full-size native path in the actual viewport."""
import argparse
import json
from pathlib import Path
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright

from hair_fork_metrics import premul
from ink_affine_observation import INSTALL,corners_clear,metrics
from observe import browser_for
from test_hair_fork_authored import capture
from test_ink_positions import anchors
from test_visible_ink_motion import AREA,PAINT,observe_ink

FULL="""([size,id,m])=>{
  const root=document.documentElement;
  root.setAttribute('width',size[0]);root.setAttribute('height',size[1]);
  const group=document.createElementNS(root.namespaceURI,'g');
  const source=document.getElementById(id).querySelector('path:not([display="none"])');
  source.before(group);group.append(source);
  group.setAttribute('transform','matrix('+m.join(' ')+')');
}"""


def local_audit(browser,work,worst,spec,cfg,path,ref,rest,frame):
    name,(tri,weights),_,_,_=anchors(spec,cfg,ref,rest)[worst['anchor']]
    maps,paint=frame(worst['frame']/spec['fps']);mesh=maps[name]
    src=np.asarray(mesh['source'])[tri];dst=np.asarray(mesh['svg'])[tri]
    affine=np.linalg.solve(np.column_stack([src,np.ones(3)]),dst).ravel().tolist()
    view=np.array(cfg['view']);scale=spec['displaySide']/view[2]
    center=(weights@dst-view[:2])*scale;side=24;origin=np.floor(center-side/2).astype(int)
    x,y=origin
    full=browser.new_page(viewport=dict(zip(('width','height'),spec['pixelSize'])))
    tile=browser.new_page(viewport={'width':side,'height':side})
    try:
        for p in [full,tile]:p.goto((work/'reference.svg').as_uri())
        # The authored path's parent is an untransformed original group in this registered source.
        matrix=full.evaluate("""id=>{const e=document.getElementById(id);
          const m=document.documentElement.getScreenCTM().inverse().multiply(e.getScreenCTM());return [m.a,m.b,m.c,m.d,m.e,m.f]}""",PAINT)
        assert np.allclose(matrix,[1,0,0,1,0,0])
        full.evaluate(FULL,[spec['pixelSize'],PAINT,affine])
        native=premul(capture(full))[y:y+side,x:x+side,3]
        tile.evaluate(INSTALL,[1,1,side])
        box=[*(view[:2]+origin/scale),side/scale,side/scale]
        tile.evaluate('rows=>referenceTiles(rows)',[[box,affine]])
        tile_alpha=premul(capture(tile))[:,:,3]
    finally:
        tile.close();full.close()
    yy,xx=np.mgrid[:side,:side]
    grid=np.column_stack([xx.ravel()+x+.5,yy.ravel()+y+.5])
    interior=(np.linalg.norm(grid-center,axis=1)<=2)&corners_clear(grid,(dst-view[:2])*scale,1)
    actual=paint[y:y+side,x:x+side,3]
    def difference(a,b):return metrics(abs(a-b).ravel()[interior].tolist())
    return {'path':path,'frame':worst['frame'],'anchor':worst['anchor'],'studioVsFull':difference(actual,native),
            'studioVsTile':difference(actual,tile_alpha),'tileVsFull':difference(tile_alpha,native)}


def run(output):
    spec=json.loads((AREA/'ink-position-protocol.json').read_bytes())
    peaks=json.loads((AREA/'ink-density.json').read_bytes())['results']
    results=[]
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        for row in peaks:
            for render in [None,'path']:
                path=row['path'];work=Path(tmp)/(path+'-'+str(render));work.mkdir()
                def score(*args):return local_audit(browser,work,row['maxInteriorAlpha'],*args)
                result=observe_ink(browser,work,spec,path,score,render)
                results.append({**result,'mode':render or 'sample'})
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps({'registration':'05d95f0','observations':results},indent=2)+'\n',encoding='utf8',newline='\n')
    for row in results:print(row['path'],row['mode'],row['studioVsFull'],row['tileVsFull'])


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);run(parser.parse_args().output)
