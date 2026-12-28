"""在只读原画页比较指定绘片的独显和实际可见覆盖，不保存临时隐藏状态。"""
import argparse
import io
import json
import math
from pathlib import Path

from PIL import Image
from vision_capture import PROBE, source_page, pixels, dominant_ids


def masked_passes(page,items,target,points,w,h,original):
    # 整批共享渲染，隐藏目标后的颜色仍可能是前景。
    page.evaluate("""([id,css])=>{
      nativePaint.hide(id);
      document.documentElement.style.cssText=css;
    }""",[target,original])
    without=Image.open(io.BytesIO(page.screenshot(omit_background=True))).convert('RGBA')
    page.evaluate("document.documentElement.style.setProperty('background','black','important')")
    ids={row['code']:row['id'] for row in items}
    codes=dominant_ids(page,h,w,ids) if any(without.getpixel(p)[3] for p in points) else None
    channel="([id,hide])=>{ nativePaint.hide(hide); nativePaint.contributors([id]); }"
    page.evaluate(channel,[target,[]])
    visible=pixels(page)[:,:,0]
    page.evaluate(channel,[target,[id_ for id_ in ids.values() if id_!=target]])
    alone=pixels(page)[:,:,0]
    for x,y in points:
        owner=ids.get(int(codes[y,x])) if codes is not None else None
        yield observe(int(alone[y,x]),int(visible[y,x]),without.getpixel((x,y)),owner)


def observe(own,visible,color,owner):
    row={'self':own,'visible':visible}
    alpha=color[3]
    # 只有未被前层遮挡时才报告下衬。
    if own==0:
        return dict(row,state='miss' if not visible else 'unresolved')
    if visible!=own:
        if not visible and own==255 and alpha==255 and owner:
            return dict(row,state='covered',front=owner)
        return dict(row,state='mixed-cover' if 0<visible<own else 'unresolved')
    row['alpha']=alpha
    if alpha:row['rgb']=color[:3]
    if owner and alpha==255:row['below']=owner
    if own!=255:return dict(row,state='partial-ink')
    if not alpha:return dict(row,state='clear')
    return dict(row,state='backed' if row.get('below') else 'mixed-backing')


def unsupported(page):
    return page.evaluate("""()=>{
      if(document.querySelector('style,animate,animateColor,set,animateTransform,animateMotion,foreignObject'))
        return 'dynamic-style';
      const free=document.querySelectorAll(':is(path,rect,circle,ellipse,polygon,polyline,line,use,text,image):not([id])');
      return [...free].some(el=>!el.closest('defs,mask,clipPath,pattern,marker,symbol'))?'anonymous-paint':null;
    }""")


def sample(project,target,points,side):
    model=json.loads(project.read_bytes())
    vx,vy,vw,vh=view=model['view']
    with source_page(project,view,side,offline=True,white_background=False) as (page,w,h):
        original=page.evaluate('document.documentElement.style.cssText')
        reason=unsupported(page)
        items=page.evaluate(PROBE)
        if not any(i['id']==target for i in items):
            raise ValueError('需要原画中的一个独立绘片 ID')
        reason=reason or next((i['reason'] for i in items if i['reason']),None)
        rows=[];valid=[];coords=[]
        for p in points:
            x,y=math.floor((p[0]-vx)*w/vw),math.floor((p[1]-vy)*h/vh)
            row={'point':p,'state':'outside-view'}
            if 0<=x<w and 0<=y<h:
                row['state']='unresolved'
                valid.append(row);coords.append((x,y))
            rows.append(row)
        if valid and not reason:
            for row,observed in zip(valid,masked_passes(page,items,target,coords,w,h,original),strict=True):
                row.update(observed)
        return dict(under=target,reason=reason,size=[w,h],samples=rows)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project',type=Path);parser.add_argument('output',type=Path)
    parser.add_argument('--under',required=True);parser.add_argument('--points',type=Path,required=True)
    parser.add_argument('--side',type=int,required=True)
    a=parser.parse_args()
    points=json.loads(a.points.read_bytes())
    if not 64<=a.side<=2048 or not 1<=len(points)<=24:parser.error('采样需 1–24 点，长边 64–2048 像素')
    try:result=sample(a.project,a.under,points,a.side)
    except ValueError as error:raise SystemExit(str(error)) from None
    with a.output.open('x',encoding='utf8') as f:
        json.dump(result,f,ensure_ascii=False,separators=(',',':'))
