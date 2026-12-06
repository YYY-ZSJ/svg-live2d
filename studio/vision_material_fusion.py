"""Visible paint features shared by the material proposal and its grouped-author evaluation."""
import hashlib
import json
from pathlib import Path
import cv2
import numpy as np
from vision_anime_structure import KINDS_BY_PART, PARTS as ANIME_PARTS
from vision_review import visible_part_pixels
from vision_paint_contacts import neighbor_votes

MATERIALS=('background','hair','face','skin','clothing','accessory')
NATURAL=('background','hat','hair','sunglasses','upper_clothes','skirt','pants','dress','belt','shoe','face','leg','arm','bag','scarf')
WEIGHTS=Path(__file__).resolve().parent/'vision/material-fusion-v1.json'
ADJACENT_WEIGHTS=WEIGHTS.with_name('material-fusion-adjacent-v2.json')
ANATOMICAL={'hair','face','eyes','ears','nose','mouth','headwear','eyewear','earwear'}
LIMB_WEAR={'handwear','legwear'}
FEATURES=tuple('anime.'+k for k in ANIME_PARTS)+tuple('natural.'+k for k in NATURAL)+(
    'L','a','b','centerX','centerY','width','height','area','fillFraction',
    'faceDeltaE100','faceOffsetX','faceOffsetY','facePresent')
ADJACENT_FEATURES=FEATURES+tuple('sharedBorder.'+k for k in MATERIALS)


def fractions(votes,keys,count,paired=False):
    if paired:
        sums={}
        for name,value in votes.items():
            key=name.removeprefix('left_').removeprefix('right_')
            sums[key]=sums.get(key,0)+value
        votes=sums
    return [votes.get(key,0)/max(1,count) for key in keys]


def extract(model,anime,natural,rgb,codes,table,*,adjacent=False):
    if not natural:raise ValueError('材质融合需要同一幅画的动漫和独立可见材质候选')
    members=visible_part_pixels({**model,'structure':anime},codes,table)
    colors=cv2.cvtColor(rgb.astype(np.float32)/255,cv2.COLOR_RGB2LAB).reshape(-1,3)
    other={p['id']:p.get('observations',{}) for p in natural['parts']}
    h,w=codes.shape
    source={}
    for part in anime['parts']:
        key=part['id'];points=members.get(key)
        if points is None or len(points)==0:continue
        evidence=part['observations'];votes=evidence.get('resolvedLabelVotes',{})
        ay=fractions(votes,ANIME_PARTS,evidence['pixels'])
        n=other.get(key,{});ny=fractions(n.get('votes',{}),NATURAL,n.get('pixels',0),paired=True)
        y,x=np.unravel_index(points,(h,w));color=np.median(colors[points],axis=0)
        center=np.array([(np.median(x)+.5)/w,(np.median(y)+.5)/h])
        width=(x.max()-x.min()+1)/w;height=(y.max()-y.min()+1)/h;area=len(x)/(h*w)
        geometry=[*center,width,height,area,area/(width*height)]
        source[key]=(np.array(ay),np.array(ny),color,center,geometry)
    face=[(col,xy) for ay,_,col,xy,_ in source.values() if ay[ANIME_PARTS.index('face')]>=.65]
    face_center=np.median([xy for _,xy in face],axis=0) if face else None
    vectors={}
    for key,(ay,ny,col,center,geometry) in source.items():
        distance=min((float(np.linalg.norm(col-c)) for c,_ in face),default=100.)
        offset=center-face_center if face_center is not None else np.zeros(2)
        vectors[key]=np.r_[ay,ny,col/[100,128,128],geometry,min(distance/100,1),offset,float(bool(face))]
    if adjacent and vectors:
        values=np.stack(list(vectors.values()))
        neighbors=neighbor_votes(codes,table,vectors,probabilities(ontology_prior(values)))
        return dict(zip(vectors,np.column_stack((values,neighbors)),strict=True))
    return vectors


def ontology_prior(x):
    # Log-odds offsets are regularized priors. Limb wear alone does not identify
    # bare skin. The final trained coefficients can correct every offset.
    logits=np.zeros((len(x),len(MATERIALS)))
    strengths={'neck':2,'neckwear':3,'footwear':2}
    for i,(kind,part) in enumerate(zip(KINDS_BY_PART,ANIME_PARTS)):
        if kind not in MATERIALS or part in LIMB_WEAR:continue
        strength=4.5 if part in ANATOMICAL else strengths.get(part,1.2)
        logits[:,MATERIALS.index(kind)]+=x[:,i]*strength
    wear=sum(x[:,ANIME_PARTS.index(k)] for k in LIMB_WEAR)
    distance=x[:,FEATURES.index('faceDeltaE100')];face_present=x[:,FEATURES.index('facePresent')]
    similar=np.clip(1-distance/.12,0,1)*face_present
    distinct=np.clip((distance-.12)/.30,0,1)*face_present
    logits[:,MATERIALS.index('skin')]+=(wear+x[:,ANIME_PARTS.index('neck')])*similar*4
    logits[:,MATERIALS.index('clothing')]+=wear*distinct*2
    return logits


def probabilities(logits):
    exp=np.exp(logits-logits.max(axis=1,keepdims=True));return exp/exp.sum(axis=1,keepdims=True)


def design(x,mean,scale):
    return np.column_stack([np.ones(len(x)),(x-mean)/scale])


def scores(x,weights):
    layout={1:FEATURES,2:ADJACENT_FEATURES}.get(weights['schema'])
    if layout is None or tuple(weights['materials'])!=MATERIALS or tuple(weights['features'])!=layout or x.shape[1]!=len(layout):
        raise ValueError('材质融合权重与类别版本不匹配')
    features=design(x,np.asarray(weights['mean']),np.asarray(weights['scale']))
    return probabilities(features@np.asarray(weights['coefficients'])+ontology_prior(x))


def apply_review(model,result,other,rgb,codes,table,weights_path=WEIGHTS):
    raw=weights_path.read_bytes()
    weights=json.loads(raw)
    vectors=extract(model,result,other,rgb,codes,table,adjacent=weights['schema']==2)
    by_id={p['id']:p for p in result['parts']};counts={}
    if vectors:
        for key,row in zip(vectors,scores(np.asarray(list(vectors.values())),weights)):
            part=by_id[key]
            if part['status'] not in ('candidate','unknown') or part['kind']=='body':continue
            winner=int(row.argmax());score=float(row[winner]);kind=MATERIALS[winner] if score>=weights['minimumScore'] else 'unknown'
            previous={k:part[k] for k in ('kind','status','confidence')}
            part['fusionReview']={'original':previous,'proposed':kind,'scores':{k:round(float(v),4) for k,v in zip(MATERIALS,row)}}
            part.update(kind=kind,status='unknown' if kind=='unknown' else 'candidate',confidence=round(score,4) if kind!='unknown' else 0)
            counts[kind]=counts.get(kind,0)+1
    result['materialFusion']={'method':weights['method'],'weightsSha256':hashlib.sha256(raw).hexdigest(),
                              'minimumScore':weights['minimumScore'],'counts':counts,'source':'two-visible-experts-and-paint-appearance',
                              **({'context':'visible-paint-shared-borders'} if weights['schema']==2 else {})}
