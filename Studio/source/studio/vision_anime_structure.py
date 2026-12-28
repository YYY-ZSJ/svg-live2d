"""Propose editable visible SVG materials with the optional 19-mask See-through anime parser."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

import cv2
import numpy as np
from PIL import Image, ImageOps
from vision_anime_assets import ANIME_CACHE,HERE,SPEC
from vision_capture import grab
from vision_evidence import bind_hair_evidence
from vision_vectorize import vectorize

vision_dir=str(HERE/'vision')
if vision_dir not in sys.path:sys.path.insert(0,vision_dir)
from hair_links import PAIRING_MODES,match_candidates,pairing_range,track_ids
from hair_traces import extract

# Official VALID_BODY_PARTS_V2 order. There is no bare arm or bare leg label in this checkpoint.
PARTS=('hair','headwear','face','eyes','eyewear','ears','earwear','nose','mouth','neck','neckwear','topwear',
       'handwear','bottomwear','legwear','footwear','tail','wings','objects')
KINDS=('unknown','hair','accessory','face','skin','clothing','body')
KINDS_BY_PART=('hair','accessory','face','face','accessory','face','accessory','face','face','skin','accessory','clothing',
               'clothing','clothing','clothing','accessory','body','body','unknown')
MIN_MATERIAL_MARGIN=.5
MIN_SOURCE_SHARE=.65
MIN_SOURCE_PIXELS=6


def worker_python():
    if os.getenv('SVG_STUDIO_ANIME_PYTHON'):return os.environ['SVG_STUDIO_ANIME_PYTHON']
    exe=ANIME_CACHE/'venv'/('Scripts/python.exe' if os.name=='nt' else 'bin/python')
    return str(exe if exe.is_file() else sys.executable)


def infer_files(jobs):
    with tempfile.TemporaryDirectory() as folder:
        path=Path(folder)/'jobs.json';path.write_text(json.dumps(jobs),'utf8')
        process=subprocess.run([worker_python(),'-B','-X','utf8',str(HERE/'vision_anime_worker.py'),str(path)],
                               env={**os.environ,'HF_HUB_OFFLINE':'1','TRANSFORMERS_OFFLINE':'1'},capture_output=True,text=True,encoding='utf8')
        if process.returncode:raise ValueError('动漫解析进程失败 · '+process.stderr.strip().split('\n')[-1])


def visible_labels(raw):
    # Keep competing materials ambiguous. A model with no background or bare-limb channel cannot identify either from silence.
    logits=raw.astype(np.float32);fine=logits.argmax(axis=0)
    scores=np.stack([logits[[i for i,s in enumerate(KINDS_BY_PART) if s==kind]].max(0) for kind in KINDS])
    kind=scores.argmax(0).astype(np.uint8)
    top=np.take_along_axis(scores,kind[None],axis=0)[0]
    second=np.partition(scores,-2,axis=0)[-2]
    kind[(top<=0)|((top-second)<MIN_MATERIAL_MARGIN)]=0
    return fine.astype(np.uint8),kind


def hair_geometry(rgb,material,view,mode="sampled-fraction"):
    # Feed the existing luminance contours and geometric continuation solver the anime model's visible materials.
    h,w=material.shape;hair=material==KINDS.index('hair')
    classes=np.where(hair,3,np.where(material==0,0,2)).astype(np.uint8)
    fragments=extract(rgb,classes)
    gap,single=pairing_range(hair,mode)
    bridges,alternatives,_,_=match_candidates(fragments,classes==2,gap,single_interval=single)
    tracks=track_ids(len(fragments),bridges)
    def point(p):return [round(view[0]+float(p[0])*view[2]/w,4),round(view[1]+float(p[1])*view[3]/h,4)]
    seen=[{'id':str(i),'track':tracks[i],'points':[point(p) for p in cv2.approxPolyDP(f.points.astype('float32'),.65,False).reshape(-1,2)]}
          for i,f in enumerate(fragments)]
    sections=lambda rows:[{**c,'cubic':[point(p) for p in c['cubic']]} for c in rows]
    return {'pairingMode':mode,'maxGapPx':gap,'visible':seen,'inferred':sections(bridges),'alternatives':sections(alternatives)}


def records(codes,table,fine,material,view):
    h,w=codes.shape;flat=codes.ravel();order=np.argsort(flat,kind='stable');grouped=flat[order]
    groups=np.split(order,np.flatnonzero(np.diff(grouped))+1)
    paints={int(flat[g[0]]):g for g in groups if len(g) and int(flat[g[0]]) in table};parts=[]
    for code,id_ in table.items():
        px=paints.get(code,np.empty(0,dtype=int));v=np.bincount(material.ravel()[px],minlength=len(KINDS))
        winner=1+int(v[1:].argmax());share=float(v[winner])/max(1,len(px))
        kind=KINDS[winner] if v[winner]>=MIN_SOURCE_PIXELS and share>=MIN_SOURCE_SHARE else 'unknown'
        votes=np.bincount(fine.ravel()[px[material.ravel()[px]>0]],minlength=len(PARTS))
        part={'id':id_,'targets':[id_],'owner':None,'kind':kind,'status':'candidate' if kind!='unknown' else 'unknown','confidence':round(share,4),
              'visible':{'source':'svg-visible-paint','targets':[id_]},'completion':{'targets':[],'basis':'unknown'},
              'evidence':['See-through semantic masks voted on visible source pixels'],
              'observations':{'pixels':len(px),'kindVotes':{k:int(n) for k,n in zip(KINDS,v) if n},
                              'resolvedLabelVotes':{k:int(n) for k,n in zip(PARTS,votes) if n}}}
        if len(px):
            y,x=np.unravel_index(px,(h,w))
            part['bounds']=[view[0]+x.min()*view[2]/w,view[1]+y.min()*view[3]/h,view[0]+(x.max()+1)*view[2]/w,view[1]+(y.max()+1)*view[3]/h]
        parts.append(part)
    return parts


def proposal(model,fingerprint,rgb,codes,ids,fine,kind,timings,hair_mode="sampled-fraction"):
    view=model['view'];parts=records(codes,ids,fine,kind,view);hair=hair_geometry(rgb,kind,view,hair_mode)
    return {'schema':1,'space':'svg-rest-user','sourceHash':model['source']['sha256'],'sourceRevision':model['revision'],
            'sourceFingerprint':fingerprint,'method':'see-through-19-native-paint','parts':parts,'joints':[],'occlusion':[],
            'hairTracks':hair,'connections':bind_hair_evidence(hair,parts,codes,ids,view),
            'reference':{'view':view,'pixelSize':list(rgb.shape[1::-1]),'rgbSha256':hashlib.sha256(rgb.tobytes()).hexdigest(),
                         'weightsSha256':SPEC['weightSha256'],'sourceRevision':SPEC['sourceRevision'],'modelRevision':SPEC['modelRevision'],
                         'rawLabelOrder':list(PARTS),'categoryForLabel':dict(zip(PARTS,KINDS_BY_PART)),'timing':timings},
            'assumptions':['visible anime segmentation only','a missing mask can be skin, background or an unrecognized part',
                           'luminance fragments and possible hidden hair connections require review','no inferred global order or automatic completion']}


def run(project,side,raster=None,hair_mode="sampled-fraction",*,fusion=False):
    with tempfile.TemporaryDirectory() as folder:
        t=Path(folder);candidate=t/'rgb.png';data=t/'logits.npz'
        if raster:
            with Image.open(project) as original:img=ImageOps.exif_transpose(original).convert('RGBA')
            paper=Image.new('RGBA',img.size,'white');paper.alpha_composite(img)
            img=paper.convert('RGB');img.thumbnail((side,side),Image.Resampling.LANCZOS);rgb=np.asarray(img)
        else:
            model=json.loads(project.read_bytes());rgb,codes,ids=grab(project,model['view'],side,offline=True)
        Image.fromarray(rgb).save(candidate);infer_files([{'image':str(candidate),'output':str(data)}])
        with np.load(data) as archive:
            fine,material=visible_labels(archive['logits'])
            timing={k:float(archive[k]) for k in ('seconds','loadSeconds','verifySeconds')}
        if raster:
            labels=np.where(material>0,fine,255).astype(np.uint8)
            model,codes,ids=vectorize(project,rgb,labels,material)
        fp=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint','-'],input=json.dumps(model,ensure_ascii=False).encode('utf8')))['sha256']
        result=proposal(model,fp,rgb,codes,ids,fine,material,timing,hair_mode)
        if fusion:
            from vision_anime_refine import optional_expert,review
            other,expert=optional_expert(model,rgb,codes,ids)
            result=review(model,result,other,rgb,codes,ids,expert=expert,fusion=fusion)
        if raster:
            from vision_raster_observation import capture,digest
            observation=capture(rgb,codes,ids)
            model['provenance']['rasterObservation']=observation
            result['reference']['inputEvidence']='original-raster-rgb'
            result['reference']['imageSha256']=model['provenance']['imageSha256']
            result['reference']['rasterObservationSha256']=digest(observation)
            for part in result['parts']:part['visible']['source']='reconstructed-visible-region'
            raster.write_text(json.dumps(model,ensure_ascii=False,separators=(',',':')),'utf8')
        return result


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('input',type=Path);p.add_argument('output',type=Path)
    p.add_argument('--side',type=int,default=640);p.add_argument('--raster-project',type=Path)
    fusion=p.add_mutually_exclusive_group()
    fusion.add_argument('--fusion',action='store_true',help='用原始输入像素融合两种材质解析')
    fusion.add_argument('--adjacent-paints',dest='fusion',action='store_const',const='adjacent',help='融合材质并比较相邻可见绘片')
    p.add_argument("--hair-mode",choices=PAIRING_MODES,default=PAIRING_MODES[0])
    a=p.parse_args()
    if len({v.resolve() for v in (a.input,a.output,a.raster_project) if v is not None})!=(3 if a.raster_project else 2):p.error('输入、报告和重建工程须另存')
    if not 64<=a.side<=2048:p.error('长边须为64至2048')
    report=run(a.input,a.side,a.raster_project,a.hair_mode,fusion=a.fusion);a.output.write_text(json.dumps(report,ensure_ascii=False,separators=(',',':')),'utf8')
    print(json.dumps({'parts':len(report['parts']),'counts':{k:sum(p['kind']==k for p in report['parts']) for k in KINDS},
                      'timing':report['reference']['timing']},ensure_ascii=False))
