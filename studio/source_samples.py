"""Observe actual rest-SVG alpha and visible object identity at points in SVG user coordinates."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import subprocess

from observe import HERE
from vision_capture import grab


def sample(project,points,side,*,islands=False):
    model=json.loads(project.read_bytes());view=model['view']
    if not isinstance(points,list) or not 1<=len(points)<=2048:raise ValueError('需要 1 至 2048 个原画采样点')
    if not 64<=side<=2048:raise ValueError('原画采样长边应在 64 至 2048 像素内')
    if any(not isinstance(p,list) or len(p)!=2 or not all(isinstance(q,(int,float)) and not isinstance(q,bool) and math.isfinite(q) for q in p) for p in points):
        raise ValueError('每个点需要两个有限的原画 SVG 坐标')
    rgb,codes,ids,alpha=grab(project,view,side,offline=True,source_alpha=True)
    h,w=alpha.shape;vx,vy,vw,vh=view;rows=[]
    for point in points:
        x=math.floor((point[0]-vx)*w/vw);y=math.floor((point[1]-vy)*h/vh)
        row={'point':point,'pixel':[x,y]};rows.append(row)
        if not (0<=x<w and 0<=y<h):
            row.update(state='outside-view',alpha=None,target=None);continue
        opacity=int(alpha[y,x]);id_=ids.get(int(codes[y,x])) if opacity else None
        state='source-empty' if opacity==0 else 'paint-observed' if id_ else 'unresolved-paint'
        row.update(state=state,alpha=opacity,target=id_,whiteCompositeRGB=rgb[y,x].tolist())
    fp=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint',str(project)]))['sha256']
    region_data={}
    if islands:
        from source_components import sampled_islands
        region_data['islands']=sampled_islands(codes,rows,view)
    return {'method':'rest-svg-source-coverage-v1','sourceFingerprint':fp,'sourceRevision':model['revision'],'view':view,**region_data,
            'size':[w,h],'coordinates':'svg-rest-user','alphaSha256':hashlib.sha256(alpha.tobytes()).hexdigest(),'samples':rows}


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('project',type=Path);ap.add_argument('output',type=Path)
    ap.add_argument('--points',type=Path,required=True,help='包含 [[x,y], ...] 的 JSON');ap.add_argument('--side',type=int,default=640)
    ap.add_argument('--islands',action='store_true',help='返回所点原绘片在固定视图中的八连通可见像素')
    args=ap.parse_args()
    if args.output.resolve() in {args.project.resolve(),args.points.resolve()}:ap.error('应将观察结果另存')
    result=sample(args.project,json.loads(args.points.read_bytes()),args.side,islands=args.islands)
    args.output.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8',newline='\n')
