"""Score preregistered source-object contacts against XML order, browser hit-testing and paint removal."""
import argparse
from collections import Counter
import hashlib
import json
import tempfile
from pathlib import Path

from PIL import Image,ImageDraw
from import_svg import import_project
from observe import HERE
from verify_structure import write
from vision_capture import pixels,source_page
from vision_native_orders import MIN_SUPPORT,measure


BASE=HERE/'examples'/'holdout'/'native-order-2'
BASELINES="""rows=>{
  const shapes=[...document.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line,use,text,image')]
    .filter(e=>!e.closest('defs,mask,clipPath,symbol,pattern,marker')),rank=new Map(shapes.map((e,i)=>[e.id,i]));
  return rows.map(row=>{
    const {front,behind,box:[l,t,r,b]}=row;if(!rank.has(front)||!rank.has(behind))throw Error('参考对象缺失');
    const hits={forward:0,reverse:0};for(let y=t+.5;y<b;y+=3)for(let x=l+.5;x<r;x+=3){
      const stack=document.elementsFromPoint(x,y).map(e=>e.id),a=stack.indexOf(front),z=stack.indexOf(behind);
      if(a>=0&&z>=0)hits[a<z?'forward':'reverse']++;
    }
    return {painter:rank.get(front)>rank.get(behind)?'forward':'reverse',hits};
  });
}"""


def direction(f,r):
    if f>=MIN_SUPPORT and r>=MIN_SUPPORT:return 'both'
    if f>=MIN_SUPPORT:return 'forward'
    if r>=MIN_SUPPORT:return 'reverse'
    return 'abstained'


def support(region,box):
    x,y,r,b=box
    return sum(max(0,min(right,r)-max(left,x)) for row,left,right in region['runs'] if y<=row<b)


def rank(row,pred):
    if row['truth']=='no-direct-contact':return 'withheld-negative' if pred=='abstained' else 'false-contact'
    return {'forward':'correct','reverse':'wrong-direction','both':'conflicting','abstained':'missed'}[pred]


def verify_source(name,meta,registered):
    case=BASE/name
    for label,digest in meta['sha256'].items():
        raw=(case/label).read_bytes()
        if label.endswith('.json'):raw=raw.replace(b'\r\n',b'\n')
        if hashlib.sha256(raw).hexdigest()!=digest:raise ValueError('冻结素材或查询已变更 '+label)
    for label,digest in registered['programsSha256LF'].items():
        if hashlib.sha256((HERE/label).read_bytes().replace(b'\r\n',b'\n')).hexdigest()!=digest:
            raise ValueError('程序与预登记版本不同 '+label)
    return case


def run_case(case,settings,target):
    ref=json.loads((case/'reference.json').read_bytes());m=import_project(case/'source.svg')
    with tempfile.TemporaryDirectory() as tmp:
        project=Path(tmp)/'source.json';write(project,m)
        with source_page(project,m['view'],settings['side'],offline=True) as (p,w,h):
            if [w,h]!=ref['size']:raise ValueError('固定相机分辨率不同')
            baseline=p.evaluate(BASELINES,ref['queries']);rgb=pixels(p)
        measurement=measure(project,settings['side'],settings['fronts'],settings['neighbors'])
    original=hashlib.sha256(rgb.tobytes()).hexdigest()
    if original!=measurement['imageSha256']:raise ValueError('三组输入渲染不同')
    rows=[]
    for query,prior in zip(ref['queries'],baseline):
        values=[]
        for front,back in [(query['front'],query['behind']),(query['behind'],query['front'])]:
            values.append(sum(support(c,query['box']) for c in measurement['candidates'] if c['front']==front and c['behind']==back))
        predicted={'painterOrder':prior['painter'],'geometryHitStack':direction(prior['hits']['forward'],prior['hits']['reverse']),
                   'paintRemoval':direction(*values)}
        rows.append({**query,'hitCounts':prior['hits'],'measuredPixels':values,'predicted':predicted,
                     'scored':{method:rank(query,pred) for method,pred in predicted.items()}})
    target.mkdir(parents=True,exist_ok=False)
    canvas=Image.fromarray(rgb);drawing=ImageDraw.Draw(canvas)
    for i,q in enumerate(rows,1):
        status=q['scored']['paintRemoval'];color='#198760' if status in ('correct','withheld-negative') else ('#c19014' if status=='missed' else '#bd402b')
        drawing.rectangle(q['box'],outline=color,width=2)
        drawing.text((q['box'][0],q['box'][1]-12),str(i),fill=color,stroke_width=1,stroke_fill='white')
    canvas.save(target/'scored.png');write(target/'measurement.json',measurement)
    counts={method:dict(Counter(q['scored'][method] for q in rows)) for method in rows[0]['scored']}
    result={'originalRgbSha256':original,'queries':rows,'counts':counts,'totalUnadjudicatedNativeRegions':len(measurement['candidates'])}
    write(target/'result.json',result);return counts


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);args=ap.parse_args()
    reg=json.loads((BASE/'freeze.json').read_bytes());summary={}
    for name,item in reg['cases'].items():
        case=verify_source(name,item,reg);summary[name]=run_case(case,reg['settings'],args.output/name);print(name,summary[name],flush=True)
    write(args.output/'summary.json',summary)


if __name__=='__main__':main()
