"""Replay each registered five-author surface query with a fixed source, viewport and disk."""
import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path
import tempfile

import numpy as np
from PIL import Image,ImageDraw

from import_svg import import_project
from observe import HERE
from review_study import write
from vision_anime_structure import run as anime
from vision_anime_refine import run as refine
from vision_material_orders import measure_materials
from vision_native_orders import MIN_AFTER,measure

COHORT=HERE/'examples/holdout/cohort-5'


def prepare(project,source,side):
    model=import_project(source);write(project,model)
    model['structure']=anime(project,side);write(project,model)
    model['structure']=refine(project,None,False,None);write(project,model)


def hits(region,at,radius=14):
    x,y=at
    for row,left,right in region['runs']:
        dy=abs(row-y)
        if dy>radius:continue
        reach=math.sqrt(radius*radius-dy*dy)
        if left<=x+reach and right-1>=x-reach:return True
    return False


def score(areas,relations):
    rows=[];count=Counter();outside=set(range(len(areas)))
    for front,back,x,y in relations:
        ids=[i for i,r in enumerate(areas) if hits(r,[x,y])]
        pairs=sorted({(areas[i]['front'],areas[i]['behind']) for i in ids})
        correct=(front,back) in pairs;outside.difference_update(ids)
        count.update({'matched':int(correct),'missed':int(not correct),'uniqueDirectionPredictions':len(pairs),
                      'incorrectDirectionPredictions':len(pairs)-int(correct)})
        rows.append({'at':[x,y],'reference':[front,back],'predictions':pairs,'correct':correct})
    return {'counts':dict(count),'unscoredRegionsOutsideAllDisks':len(outside),'rows':rows}


def explain(rows,data,folder):
    image=Image.fromarray(data['original']);draw=ImageDraw.Draw(image)
    for i,row in enumerate(rows,1):
        front,back=row['reference'];x,y=row['at'];pair=(front,back)
        def within(a):
            yy,xx=np.ogrid[:a.shape[0],:a.shape[1]]
            return a[(xx-x)**2+(yy-y)**2<=14**2]
        base=data.get('base',{})
        counts=[int((within(base[k])>=MIN_AFTER).sum()) if k in base else 0 for k in pair]
        band=data.get('bands',{}).get(pair)
        matched=within(band) if band is not None else np.array([],dtype=bool)
        peak=int(within(data['gains'][pair])[matched].max(initial=0)) if matched.any() else None
        row['diskCoverage']={'strongFrontPixels':counts[0],'strongBehindPixels':counts[1],
                             'nearbyBoundaryPixels':int(matched.sum()),'peakGainInsideBand':peak}
        reason=('supported' if row['correct'] else 'no-strong-front-in-disk' if not counts[0] else
                'no-strong-behind-in-disk' if not counts[1] and not matched.any() else
                'no-adjacent-band' if not matched.any() else 'removed-class-did-not-reveal-enough-local-paint')
        row['observation']=reason
        color='#168d48' if row['correct'] else '#c3353b' if row['predictions'] else '#a46a18'
        draw.ellipse((x-14,y-14,x+14,y+14),outline=color,width=2)
        draw.text((x+8,y-22),str(i),fill=color,stroke_width=1,stroke_fill='white')
    image.save(folder/'regions.png')


def run(out,prepared=None):
    out.mkdir(parents=True,exist_ok=True)
    registry=json.loads((COHORT/'freeze.json').read_bytes())['cases'];total={}
    for case,reg in registry.items():
        folder=out/case;folder.mkdir(exist_ok=True)
        reference=json.loads((COHORT/case/'reference.json').read_bytes());size=reference['rasterSize'];side=max(size)
        source=COHORT/case/reg['original']
        if hashlib.sha256(source.read_bytes()).hexdigest()!=reg['originalSha256']:raise ValueError('原稿摘要不匹配')
        with tempfile.TemporaryDirectory() as tmp:
            project=prepared/(case+'.json') if prepared else Path(tmp)/'drawing.json'
            if not prepared:prepare(project,source,side)
            model=json.loads(project.read_bytes());s=model['structure']
            if model['source']['sha256']!=reg['originalSha256'] or s.get('method')!='see-through-19-native-paint' or not s.get('animeReview'):
                raise ValueError('输入工程须来自同一原稿及已运行的双模型材质复核 '+case)
            if any(p['status']=='confirmed' for p in s['parts']):raise ValueError('自动对照的输入含有人工确认')
            diagnostics={};categories=measure_materials(project,side,diagnostics=diagnostics);parts=measure(project,side)
        if any(r['pixelSize']!=size or r['imageSha256']!=reg['rgbSha256'] for r in (categories,parts)):raise ValueError('成像条件已有变化')
        kinds={k:v for k,v,_ in categories['owners']}
        individual=[{**c,'front':kinds[c['front']],'behind':kinds[c['behind']]} for c in parts['candidates']
                    if c['front'] in kinds and c['behind'] in kinds and kinds[c['front']]!=kinds[c['behind']]]
        history=json.loads((COHORT/'first-pass'/case/'result.json').read_bytes())['junctions']
        result={k:score(areas,reference['relations']) for k,areas in [('perSourceDrawing',individual),('perVisibleMaterial',categories['candidates'])]}
        explain(result['perVisibleMaterial']['rows'],diagnostics,folder)
        result['firstPassJunctions']={k:history[k] for k in ('registered','matched','predictionsInRegisteredDisks','correctInDisks')}
        write(folder/'measurement.json',categories);write(folder/'scored.json',result)
        total[case]={k:v.get('counts',v) for k,v in result.items()}
        print(case,total[case],flush=True)
    write(out/'summary.json',{'cohort':'five previously registered authors, now development regression','diskRadiusPixels':14,'perAuthor':total})


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path)
    p.add_argument('--prepared',type=Path,help='已为同一输入实际运行两模型的暂存工程目录')
    args=p.parse_args();run(args.output,args.prepared)
