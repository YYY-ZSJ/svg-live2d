"""读取同一工程的两段透明 PNG，复核轮廓校样与双倍投影的覆盖和预乘颜色。"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image


def _inputs(proof,reference):
    a,b=[json.loads((folder/'ink-proof.json').read_bytes()) for folder in (proof,reference)]
    if not a.get('contour') or b.get('contour') is not False:
        raise ValueError('先给轮廓校样目录，再给未开轮廓的双倍投影目录')
    if not a.get('identity') or not b.get('identity'):
        raise ValueError('旧校样缺少工程依据，请用同一工程重新导出')
    for field in ('identity','surface','stroke','grid','materialWidth','sourceAlphaPeak','fps','duration','frames'):
        if a[field]!=b[field]:raise ValueError('两组校样不一致 '+field)
    if not a['frames']:raise ValueError('未找到可复核的帧')
    if b['width']!=a['materialWidth'] or any(b[k]!=a[k]*2 for k in ('width','height')):
        raise ValueError('参考画幅的宽高必须正好翻倍，并与材料采样一致')
    return a


def _frame(proof,reference,name,size,peak):
    width,height=size
    delta=mass=alpha_error=colour_error=new=lost=subunit=solid=hidden=over=0
    with Image.open(proof/name) as out,Image.open(reference/name) as ref:
        if out.mode!='RGBA' or ref.mode!='RGBA' or out.size!=size or ref.size!=(width*2,height*2):
            raise ValueError('PNG 的模式或画幅不符 '+name)
        # Compare in bands. Integer sums avoid adding per-pixel rounding to the mass check.
        for top in range(0,height,128):
            rows=min(128,height-top)
            low=np.asarray(out.crop((0,top,width,top+rows)),np.int32)
            high=np.asarray(ref.crop((0,2*top,width*2,2*(top+rows))),np.int32)
            a=low[:,:,3]
            b=high[:,:,3].reshape(rows,2,width,2).sum((1,3),dtype=np.int32)
            delta+=int(a.sum())
            mass+=int(b.sum())
            alpha_error+=int(abs(4*a-b).sum())
            new+=int(((a>0)&(b==0)).sum())
            lost+=int(((a==0)&(b>=4)).sum())
            subunit+=int(((a==0)&(b>0)&(b<4)).sum())
            solid+=int(((b==4*peak)&(a!=peak)).sum())
            hidden+=int(((a==0)&low[:,:,:3].any(axis=2)).sum())
            over+=int((a>peak).sum())
            for channel in range(3):
                reference_ink=(high[:,:,channel]*high[:,:,3]).reshape(rows,2,width,2).sum((1,3),dtype=np.int32)
                colour_error+=int(abs(4*low[:,:,channel]*a-reference_ink).sum())
    return dict(mass=mass,alphaError=alpha_error,colourError=colour_error,alphaUnits=abs(delta-round(mass/4)),
                added=new,lost=lost,subunit=subunit,changedSolid=solid,transparentRGB=hidden,abovePeak=over)


def check(proof,reference):
    info=_inputs(proof,reference)
    size=(info['width'],info['height'])
    stats=[]
    for i,row in enumerate(info['frames']):
        name=f'ink-{i:06d}.png'
        if row['file']!=name:raise ValueError('帧编号与校样清单不符')
        stats.append(_frame(proof,reference,name,size,info['sourceAlphaPeak']))
    def total(key):return sum(s[key] for s in stats)
    mass=total('mass')
    if not mass:raise ValueError('参考序列中没有可见画色')
    guards={k:total(k) for k in ('added','lost','changedSolid','transparentRGB','abovePeak')}
    guards['maxAlphaUnits']=max(s['alphaUnits'] for s in stats)
    worst=max(range(len(stats)),key=lambda i:stats[i]['alphaError']/max(1,stats[i]['mass']))
    return dict(coverageChecks=not any(guards.values()),frames=len(stats),**guards,subunitRoundedAway=total('subunit'),
                alphaL1=round(total('alphaError')/mass,6),premultipliedRGBL1=round(total('colourError')/(mass*3*255),6),
                worstAlphaFrame=worst,worstTime=info['frames'][worst]['time'])


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('proof',type=Path)
    parser.add_argument('reference',type=Path)
    args=parser.parse_args()
    try:
        result=check(args.proof,args.reference)
    except (OSError,ValueError,KeyError,TypeError) as error:
        result={'coverageChecks':False,'error':str(error)}
    print(json.dumps(result,ensure_ascii=False,separators=(',',':')))
    raise SystemExit(0 if result['coverageChecks'] else 1)
