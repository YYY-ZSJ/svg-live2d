"""Find editable rest-paint candidates for a user-declared motion region and material."""
import argparse
import json
from pathlib import Path
import subprocess

import numpy as np
from observe import HERE
from vision_capture import grab
from vision_review import paint_conflict,part_witness_kinds,visible_part_pixels

KINDS=('hair','strand','face','skin','clothing','accessory','body')


def rank(model,structure,codes,table,region,kind,limit=8):
    if kind not in KINDS or not 1<=limit<=64:raise ValueError('请选择有效的可动材质及 1–64 个候选')
    bounds=np.asarray(region,dtype=float)
    if bounds.shape!=(4,) or not np.isfinite(bounds).all() or np.any(bounds[:2]>=bounds[2:]):
        raise ValueError('请提供左、上、右、下四个有效的静止 SVG 坐标')
    h,w=codes.shape;vx,vy,vw,vh=model['view']
    # Measure pixel centres inside a half-open user-space rectangle.
    mapped=np.ceil((bounds-[vx,vy,vx,vy])*[w/vw,h/vh,w/vw,h/vh]-.5)
    x,y,r,b=np.clip(mapped,[0,0,0,0],[w,h,w,h]).astype(int)
    if x>=r or y>=b:raise ValueError('动作范围内没有画幅采样点')
    pixels=visible_part_pixels({**model,'structure':structure},codes,table)
    marks=part_witness_kinds(model,structure)
    size=(r-x)*(b-y);candidates=[];unknown=[]
    for part in structure['parts']:
        key=part['id'];status=part['status'];actual=part['kind']
        if key not in pixels or status=='rejected':continue
        conflict=paint_conflict(marks.get(key),kind)
        if status=='confirmed' and kind!=actual and not conflict:continue
        yy,xx=np.unravel_index(pixels[key],(h,w));total=len(xx)
        inside=int(np.count_nonzero((xx>=x)&(xx<r)&(yy>=y)&(yy<b)))
        if not inside:continue
        share=inside/(total+size-inside)
        votes=part.get('fusionReview',{}).get('scores',{})
        if conflict:basis='conflicting-visible-points';support=None
        elif status=='confirmed':basis='confirmed';support=1.
        elif kind in votes:basis='material-vote';support=votes[kind]
        elif kind==actual:basis='candidate-label';support=part['confidence']
        else:basis='visible-geometry';support=None
        item={'part':key,'targets':part['targets'],'material':actual,'status':status,'basis':basis,'support':support,
              'insidePixels':inside,'outsidePixels':total-inside,'areaOverlap':float(share),
              'rankScore':float(share*(support if support is not None else 1.))}
        if conflict:item['pointMaterials']=sorted(marks[key])
        (unknown if support is None else candidates).append(item)
    def top(rows):return sorted(rows,key=lambda p:-p['rankScore'])[:limit]
    return {'method':'visible-motion-window-paint-v1','kind':kind,'region':list(region),'space':'svg-rest-user',
            'size':[w,h],'windowPixels':int(size),'candidates':top(candidates),'geometryOnly':top(unknown)}


def inspect(path,region,kind,limit):
    m=json.loads(path.read_bytes());s=m.get('structure')
    if not s:raise ValueError('请先从原稿生成或导入结构候选')
    fingerprint=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint',str(path)]))['sha256']
    if s.get('sourceFingerprint')!=fingerprint:raise ValueError('源绘图已改变，请重新取得结构候选')
    ref=s.get('reference',{})
    if ref.get('rasterObservationSha256'):
        from vision_raster_observation import restore
        _,codes,table=restore(m,ref)
    else:_,codes,table=grab(path,m['view'],max(ref.get('pixelSize',[640])),offline=True)
    return {**rank(m,s,codes,table,region,kind,limit),'sourceFingerprint':fingerprint,'sourceRevision':m['revision']}


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('project',type=Path);ap.add_argument('output',type=Path)
    ap.add_argument('--kind',required=True,choices=KINDS);ap.add_argument('--region',required=True,nargs=4,type=float);ap.add_argument('--limit',default=8,type=int)
    a=ap.parse_args()
    if a.project.resolve()==a.output.resolve():ap.error('请将范围核对结果另存')
    result=inspect(a.project,a.region,a.kind,a.limit)
    a.output.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n','utf8',newline='\n')
