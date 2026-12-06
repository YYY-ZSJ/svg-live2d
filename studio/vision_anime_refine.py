"""Review ambiguous anime limb materials and optional hanging-part axes on a fixed source drawing."""
import argparse
from collections import Counter
import copy
import hashlib
import json
from pathlib import Path
import subprocess

from observe import HERE
from vision_anime_axis import visible_axis
from vision_anime_limb import face_paints,refine_limb
from vision_capture import grab
from vision_review import visible_part_pixels,appearance


def optional_expert(model,rgb,codes,table):
    try:
        from vision_structure import Models,analyze,evidence
        models=Models(portrait=True,depth=False,offline=True)
    except (ImportError,FileNotFoundError) as err:
        return None,'本机未配置独立解析器 · '+str(err)
    scene,arrays=analyze(rgb,models)
    return evidence(model,rgb,codes,table,scene,arrays,'material-consensus'),'offline/natural-material-consensus'


def review(model,first,second,rgb,codes,table,*,expert,axis_request=None,fusion=False):
    result=copy.deepcopy(first);result['sourceRevision']=model['revision']
    result.pop('materialFusion',None)
    pixels=visible_part_pixels({**model,'structure':result},codes,table)
    styles=appearance(model,codes,table,rgb,by_part=pixels)
    parts=result['parts'];other={p['id']:p for p in (second or {}).get('parts',[])}
    for p in parts:
        if p['status'] in ('confirmed','rejected'):continue
        for key in ('fusionReview','materialReview'):
            if key in p:p.update(p.pop(key)['original'])
    seeds=face_paints(parts,styles);counts=Counter()
    for p in parts:
        suggestion=refine_limb(p,styles,seeds,other.get(p['id']))
        if suggestion is None:continue
        kind=suggestion['proposed'];p['materialReview']=suggestion
        p.update(kind=kind,status='unknown' if kind=='unknown' else 'candidate')
        # Keep raw upstream scores in original/observations. A rule-supported candidate has no calibrated probability.
        p['confidence']=0 if kind=='unknown' else min(suggestion['original']['confidence'],sum(suggestion['limbWearVotes'].values())/suggestion['visiblePixels'])
        counts[kind]+=1
    axis_result=None
    if axis_request:
        id_=axis_request['id'];p=next((p for p in parts if p['id']==id_),None)
        if p is None or p['status']=='rejected':raise ValueError('请选择现有且尚未拒绝的部件')
        axis_result=visible_axis(pixels.get(id_),codes.shape,model['view'],axis_request['region'],axis_request['direction'])
        p['motionWindowReview']=axis_result
        p['anchorCandidates']=[a for a in p.get('anchorCandidates',[]) if a['basis']!='visible-motion-window-terminal-sections']
        if axis_result['axis']:p['anchorCandidates'].append(axis_result['axis'])
    result['animeReview']={'method':'visible-face-paint-and-limb-evidence-v1','secondExpert':expert,'visibleFacePaints':sorted(seeds),
                           'suggested':dict(counts),'axis':axis_result,'axisTarget':axis_request['id'] if axis_request else None}
    if fusion:
        if second is None:raise ValueError('双解析器材质融合需要本机独立解析器或同一画稿的 --expert-file · '+str(expert))
        from vision_material_fusion import ADJACENT_WEIGHTS,WEIGHTS,apply_review
        apply_review(model,result,second,rgb,codes,table,ADJACENT_WEIGHTS if fusion=='adjacent' else WEIGHTS)
    return result


def run(project,secondary,skip_expert,axis,*,fusion=False):
    if fusion and skip_expert:raise ValueError('双解析器材质融合与停用独立解析器不能同时选用')
    model=json.loads(project.read_bytes());first=model.get('structure') or {}
    if first.get('method')!='see-through-19-native-paint':raise ValueError('请先对当前工程运行动漫专用解析并导入候选')
    fp=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint',str(project)]))['sha256']
    if first.get('sourceFingerprint')!=fp:raise ValueError('源绘图或资源发生变化，请重新运行动漫解析后复核')
    ref=first['reference']
    if ref.get('rasterObservationSha256'):
        from vision_raster_observation import restore
        rgb,codes,table=restore(model,ref)
    else:
        rgb,codes,table=grab(project,model['view'],max(ref['pixelSize']),offline=True)
    if hashlib.sha256(rgb.tobytes()).hexdigest()!=ref['rgbSha256']:
        raise ValueError('当前 SVG 渲染与原候选的 RGB 不同；请先对现有矢量工程重新运行动漫专用解析')
    if secondary:
        second=json.loads(secondary.read_bytes());expert=second.get('method')
        if (expert!='rgb-parser-plus-visible-svg-id-pass/material-consensus' or second.get('sourceFingerprint')!=fp
                or second.get('reference',{}).get('rgbSha256')!=ref['rgbSha256']):
            raise ValueError('独立解析结果需要同一 SVG、RGB 和原生可见材质投票')
    elif skip_expert:second,expert=None,'disabled'
    else:second,expert=optional_expert(model,rgb,codes,table)
    return review(model,first,second,rgb,codes,table,expert=expert,axis_request=axis,fusion=fusion)


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('input',type=Path);ap.add_argument('output',type=Path)
    backend=ap.add_mutually_exclusive_group();backend.add_argument('--expert-file',type=Path);backend.add_argument('--without-expert',action='store_true')
    fusion=ap.add_mutually_exclusive_group()
    fusion.add_argument('--fusion',action='store_true',help='结合两个可见材质解析器与原稿画色')
    fusion.add_argument('--adjacent-paints',dest='fusion',action='store_const',const='adjacent',help='结合材质与相邻可见绘片的边界票数')
    ap.add_argument('--part');ap.add_argument('--region',nargs=4,type=float,metavar=('LEFT','TOP','RIGHT','BOTTOM'))
    ap.add_argument('--direction',nargs=2,type=float,default=[0,1],metavar=('DX','DY'));a=ap.parse_args()
    if bool(a.part)!=bool(a.region):ap.error('部件与动作范围需一起指定')
    if a.output.resolve() in {p.resolve() for p in (a.input,a.expert_file) if p is not None}:ap.error('候选须写入独立输出文件')
    req={'id':a.part,'region':a.region,'direction':a.direction} if a.part else None
    result=run(a.input,a.expert_file,a.without_expert,req,fusion=a.fusion)
    a.output.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')),'utf8')
    print(json.dumps(result['animeReview'],ensure_ascii=False))
