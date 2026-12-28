"""按已冻结的鼠耳发纹协议，读取独立材料校样的实际 PNG 再找交点。"""
import argparse
import json
from pathlib import Path
import tempfile

import numpy as np
from PIL import Image
from ink_proof import proof_stage
from observe import browser_for,pack,sync_playwright
from test_ink_area import native_area
from test_ink_positions import score_positions
from test_visible_ink_motion import AREA,PAINT,group_with_id,original_reference,registration


def rgba_alpha(alpha):
    # The registered reader samples only alpha. Avoid a second full 4-channel allocation.
    return np.broadcast_to(alpha[:,:,None],(*alpha.shape,4))


def measure(browser,html,folder,spec,id_,reference,scale,contour=False):
    width,height=(v*scale for v in spec['pixelSize'])
    x,y,w,h=spec['view']
    step=spec['rowStepSvg']
    cfg={'view':spec['view'],'anchors':{PAINT:[[x,k] for k in range(y+step,y+h,step)]}}
    with proof_stage(browser,html,PAINT,id_,width,spec['truthSize'][0],contour=contour) as (settings,draw):
        assert settings['uncoveredSourcePixels']==0
        first,rest=draw(0)
        study=json.loads((AREA/'ink-area-protocol.json').read_bytes())
        area=native_area(browser,folder/'reference.svg',rest,
                         dict(spec,displaySide=width,pixelSize=(width,height)),study,1)
        checks=[]
        poses={}
        def frame(time):
            img,mapping=draw(time) if time else (first,rest)
            number=round(time*spec['fps'])
            if scale==1:poses[number]=mapping
            path=folder/f'{scale}x-{number:03d}.png'
            img.save(path,compress_level=1)
            with Image.open(path) as image:
                assert image.size==(width,height) and image.mode=='RGBA'
                alpha=np.asarray(image.getchannel('A'))
                if number in (0,12,36):
                    truth=area(mapping)
                    volume=truth.sum()
                    assert volume>0
                    checks.append(dict(frame=number,l1=float(abs(alpha-truth).sum()/volume),
                                       mass=float(alpha.sum()/volume-1),peak=int(alpha.max())))
            return {PAINT:mapping},rgba_alpha(alpha)
        report=score_positions(spec,cfg,id_,reference,{PAINT:rest},frame)
        if scale==1:
            # Hold the geometry and the original horizontal detector fixed, replace
            # rendering and filtering entirely with the independent area integral.
            def integral(time):
                mapping=poses[round(time*spec['fps'])]
                return {PAINT:mapping},rgba_alpha(area(mapping))
            comparison=score_positions(spec,cfg,id_,reference,{PAINT:rest},integral)
            report['independentCoverage']={k:v for k,v in comparison.items() if k!='anchors'}
        return dict(**report,coverageExtremes=checks,uncoveredSourcePixels=settings['uncoveredSourcePixels'])


def run(output,scales,*,contour=False):
    spec=registration()
    src=AREA/spec['sourceProject']
    ids=[n[1]['id'] for n in group_with_id(json.loads(src.read_bytes())['source']['svg'],PAINT)[2:] if isinstance(n,list)]
    rows=[]
    output=output.resolve()
    output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as temp,sync_playwright() as api,browser_for(api) as browser:
        html=Path(temp)/'view.html'
        pack(src,html)
        for id_ in spec['testedPaths']:
            folder=output/id_
            folder.mkdir(exist_ok=True)
            ref=original_reference(browser,AREA/spec['art'],ids.index(id_),spec['truthSize'],folder)
            for k in scales:
                result=measure(browser,html,folder,spec,id_,ref,k,contour)
                print(id_,k,result['located'],result['maxPx'],result['passedTwoPx'],flush=True)
                rows.append(dict(scale=k,**result))
                report=dict(browser=browser.version,source=spec['projectSha256LF'],material=spec['truthSize'],contour=contour,strokes=rows)
                (output/'proof.json').write_text(json.dumps(report,separators=(',',':'))+'\n',encoding='utf8',newline='\n')
    return all(r['passedTwoPx'] is True and r['shiftedControl']['rejected'] for r in rows)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('output',type=Path)
    p.add_argument('--scales',type=int,nargs='+',choices=[1,2,3,4],default=[1,2,3,4])
    p.add_argument('--contour',action='store_true')
    args=p.parse_args()
    if args.contour and args.scales!=[1]:p.error('本登记的材料宽度固定，轮廓复测需 --scales 1')
    raise SystemExit(0 if run(args.output,args.scales,contour=args.contour) else 1)
