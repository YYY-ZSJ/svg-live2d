"""Use the existing 19-class parser to check the two visible sides of a geometrically proposed hair contact."""
import hashlib
from pathlib import Path
import tempfile

import numpy as np
from PIL import Image

from vision_anime_assets import SPEC
from vision_anime_structure import KINDS, MIN_SOURCE_PIXELS, MIN_SOURCE_SHARE, infer_files, visible_labels
from color_ridges import trace_pixels


def read_material(path, rgb):
    with np.load(path) as record:
        if str(record['weightSha256'])!=SPEC['weightSha256'] or str(record['rgbSha256'])!=hashlib.sha256(rgb.tobytes()).hexdigest():
            raise ValueError('语义观察使用的原画或权重不同')
        _,material=visible_labels(record['logits'])
    if material.shape!=rgb.shape[:2]:raise ValueError('语义观察与原图的像素取景不同')
    return material


def infer_material(rgb):
    with tempfile.TemporaryDirectory() as folder:
        image=Path(folder)/'input.png';output=Path(folder)/'material.npz'
        Image.fromarray(rgb).save(image)
        infer_files([{'image':str(image),'output':str(output)}])
        return read_material(output,rgb)


def visible_votes(piece, material):
    xy=np.unique(trace_pixels(piece['points']),axis=0)
    counts=np.bincount(material[xy[:,1],xy[:,0]],minlength=len(KINDS))
    best=1+int(np.argmax(counts[1:]))
    supported=counts[best]>=MIN_SOURCE_PIXELS and counts[best]>=MIN_SOURCE_SHARE*len(xy)
    return {'samples':len(xy),'votes':{k:int(v) for k,v in zip(KINDS,counts) if v},
            'supported':KINDS[best] if supported else 'unknown'}


def sense(pair,material):
    sides=[visible_votes(p,material) for p in pair['pieces']]
    kinds=[s['supported'] for s in sides]
    verdict='unknown'
    if kinds==['hair','hair']:verdict='hair-supported'
    elif all(k not in ('hair','unknown') for k in kinds):verdict='competing-material'
    return {**pair,'semanticEvidence':{'status':verdict,'sides':sides,'weightsSha256':SPEC['weightSha256'],
                                      'minimumPixels':MIN_SOURCE_PIXELS,'minimumShare':MIN_SOURCE_SHARE}}


def rank_contacts(geometric, material):
    fronts=[]
    for front in geometric['fronts']:
        accepted=[];alternatives=[sense(p,material) for p in front['alternatives']]
        for original in front['accepted']:
            pair=sense(original,material)
            if pair['semanticEvidence']['status']=='competing-material':
                alternatives.append({**pair,'status':'alternative','demotedByVisibleMaterial':True})
            else:accepted.append(pair)
        fronts.append({**front,'accepted':accepted,'alternatives':alternatives})
    return {**geometric,'method':'semantic-contacts','fronts':fronts,
            'semanticBasis':'See-through prediction on the two visible traces, after RGB geometry',
            'weightsSha256':SPEC['weightSha256']}


def require_both_hair(report):
    fronts=[]
    for front in report['fronts']:
        supported=[];alternatives=list(front['alternatives'])
        for p in front['accepted']:
            if p['semanticEvidence']['status']=='hair-supported':supported.append(p)
            else:alternatives.append({**p,'status':'alternative','missingHairSupport':True})
        fronts.append({**front,'accepted':supported,'alternatives':alternatives})
    return {**report,'method':'semantic-supported','fronts':fronts}
