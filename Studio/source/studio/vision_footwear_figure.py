"""Render pre-registered foot regions and mark every sampled point inside them from archived predictions."""
import argparse
import json
from pathlib import Path
import tempfile

from PIL import Image,ImageDraw
from import_svg import import_project
from verify_structure import write
from vision_capture import pixels,source_page

COLORS = {'correct':'#147856','wrong':'#e82542','unknown':'#e68f05','unscored':'#686877'}


def labeled_crop(rgb, bounds, rows, method, size):
    crop = Image.fromarray(rgb).crop(bounds)
    scale = min(size[0]/crop.width,size[1]/crop.height)
    w,h = max(1,round(crop.width*scale)),max(1,round(crop.height*scale))
    image = crop.resize((w,h),Image.Resampling.LANCZOS)
    draw = ImageDraw.Draw(image)
    for point in rows:
        x,y = point['xy']
        if not bounds[0]<=x<bounds[2] or not bounds[1]<=y<bounds[3]:
            continue
        x,y = round((x-bounds[0])*w/crop.width),round((y-bounds[1])*h/crop.height)
        answer = point[method]
        shoe = point['label']=='shoe'
        status = ('unscored' if point['label']=='ambiguousCuff' else 'unknown' if answer=='unknown'
                  else 'correct' if (answer=='shoe')==shoe else 'wrong')
        mark = draw.ellipse if shoe else draw.rectangle
        mark((x-3,y-3,x+3,y+3),outline=COLORS[status],width=2)
    return image


def run(base,results,output):
    sources=sorted(results.glob('*/result.json'))
    grid=Image.new('RGB',(760,180*len(sources)+50),'white')
    draw=ImageDraw.Draw(grid)
    draw.text((12,8),'Original anime review',fill='black')
    draw.text((390,8),'Matched view + mirror + ankle',fill='black')
    draw.text((12,27),'Green = correct   red = error   amber = withheld   grey = unscored   circle = shoe   square = non-shoe',fill='black')
    with tempfile.TemporaryDirectory() as tmp:
        for i,p in enumerate(sources):
            name=p.parent.name
            rows=json.loads(p.read_bytes())['points']
            model=import_project(base/name/'source.svg')
            project=Path(tmp)/(name+'.json')
            write(project,model)
            with source_page(project,model['view'],640,offline=True) as (page,w,h):
                rgb=pixels(page)
            region=[r['xy'] for r in rows if r['label'] in ('shoe','sock','ankleSkin','bareFoot')]
            xx,yy=zip(*region)
            bounds=(max(0,min(xx)-12),max(0,min(yy)-12),min(w,max(xx)+13),min(h,max(yy)+13))
            y=50+i*180
            draw.text((12,y),name,fill='black')
            for j,k in enumerate(('prior','context')):
                crop=labeled_crop(rgb,bounds,rows,k,(360,152))
                grid.paste(crop,(12+j*378,y+18))
    grid.save(output)


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    for key in ('sources','results','output'):
        ap.add_argument(key,type=Path)
    args=ap.parse_args()
    run(args.sources,args.results,args.output)
