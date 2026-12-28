"""Review visible footwear on editable SVG paints with a local, optional ATR parsing expert."""
import argparse
import copy
import hashlib
import json
from pathlib import Path
import subprocess
from time import perf_counter

import cv2
import numpy as np

from vision_anime_limb import face_paints
from vision_footwear_regions import bilateral_votes, missing_ankle_windows, paired_fields, propose_regions
from vision_footwear_skin import MAX_REFERENCE_ANKLE_SHARE, color_choices, matching_paints, outside_ankles
from vision_capture import grab
from vision_review import HERE, MAX_COLOR_DISTANCE, appearance, visible_part_pixels
from vision_structure import Models
from models import JOINTS, PARTS, SCORE_FLOOR, foreground_box
from weights import FILES

NETWORK_SIDE = 512
CROP_MARGIN = .15
MIN_VISIBLE = 6
MIN_SHOE_MEAN = .45
MIN_VIEW_CONSENSUS = .55
MIN_DOMINANT_SHARE = .65
DISTAL_RADIUS = .15
SIDE_MARGIN = .20
MIN_BILATERAL_SHARE = .15
MAX_NONSHOE_MEAN = .15
MIN_CROP_COVERAGE = .90
MAX_CAPTURE_ATTEMPTS = 4
DISTINGUISHABLE_ANKLE_PIXELS = 1.
SIDES = ('left', 'right')
MODEL_AXIS = 'predicted-foot-ankle'
REVIEWED_AXIS = 'reviewed-foot-ankle'


def shoe_channels(probabilities):
    shoes = probabilities[..., [PARTS.index(side+'_shoe') for side in SIDES]]
    other = probabilities.copy()
    other[..., [PARTS.index(side+'_shoe') for side in SIDES]] = 0
    # Both sides are the same material. Compare against symmetric bare limbs and all other individual classes.
    competing = other.max(axis=2)
    for pair in (('left_leg', 'right_leg'), ('left_arm', 'right_arm')):
        competing = np.maximum(competing, other[..., [PARTS.index(label) for label in pair]].sum(axis=2))
    arm_indices = [PARTS.index(side+'_arm') for side in SIDES]
    face = PARTS.index('face')
    upper = np.maximum(other[..., arm_indices].sum(axis=2), other[..., face])
    other[..., [*arm_indices,face]] = 0
    lower = other[..., [PARTS.index(side+'_leg') for side in SIDES]].sum(axis=2)
    rival = np.maximum(np.maximum(other.max(axis=2), lower), shoes.sum(axis=2))
    return np.dstack((shoes, competing, np.ones_like(competing), upper-rival))


def observe_views(rgb, models):
    h, w = rgb.shape[:2]
    full = models.probabilities(rgb)
    ph, pw = full.shape[:2]
    box = foreground_box(1-full[..., 0]) * np.array([(w-1)/max(1,pw-1), (h-1)/max(1,ph-1)]*2)
    center = (box[:2]+box[2:])/2
    extent = (1+CROP_MARGIN)*max(box[2:]-box[:2]+1)
    scale = NETWORK_SIDE/max(1,extent)
    matrix = np.float32([[scale,0,NETWORK_SIDE/2-scale*center[0]], [0,scale,NETWORK_SIDE/2-scale*center[1]]])
    border = tuple(float(i) for i in np.median(np.vstack((rgb[0],rgb[-1],rgb[:,0],rgb[:,-1])),axis=0))
    square = cv2.warpAffine(rgb,matrix,(NETWORK_SIDE,NETWORK_SIDE),borderValue=border)
    views = {'original': cv2.resize(shoe_channels(full),(w,h))}
    for name, image in [('square',square),('mirror',square[:,::-1])]:
        values = shoe_channels(models.probabilities(image))
        if name == 'mirror':
            values = values[:,::-1,[1,0,2,3,4]]
        views[name] = cv2.warpAffine(values,matrix,(w,h),flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP)
    poses, _, turn = models.orientations(rgb,box)
    points, scores = poses[turn]
    ankles = {}
    for side in SIDES:
        i = JOINTS.index(side+'_ankle')
        if scores[i] >= SCORE_FLOOR:
            ankles[side] = {'xy':points[i].tolist(),'response':round(float(scores[i]),4)}
    settings = {'captureSize':[w,h],'subjectBox':box.tolist(),'cropSourceToNetwork':matrix.tolist(),'poseQuarterTurns':int(turn),
                'ankles':ankles,'ankleRadius':DISTAL_RADIUS*float(np.linalg.norm(box[2:]-box[:2]))}
    return views, settings


def score_view(values):
    valid = values[:,3]>=.99
    coverage = float(valid.mean())
    if not valid.any():
        return {'shoe':0.,'dominantShare':0.,'left':0.,'right':0.,'cropCoverage':0.}
    values = values[valid]
    shoe = values[:,0]+values[:,1]
    return {'shoe':round(float(shoe.mean()),4),'dominantShare':round(float((shoe>values[:,2]).mean()),4),
            'left':round(float(values[:,0].mean()),4),'right':round(float(values[:,1].mean()),4),'cropCoverage':round(coverage,4)}


def infer_side(samples, scores, distance, radius):
    reliable = bilateral_votes(samples,SIDE_MARGIN)
    if all(mask.mean()>=MIN_BILATERAL_SHARE for mask in reliable):
        return None,'both-sides-in-source-paint'
    for current, opposite in [('left','right'),('right','left')]:
        if current not in distance or np.mean(distance[current]<=radius)<MIN_DOMINANT_SHARE:
            continue
        both = all(scores[v][current]-scores[v][opposite]>=SIDE_MARGIN for v in ('square','mirror'))
        if both and (opposite not in distance or np.median(distance[current])<np.median(distance[opposite])):
            return current,'mirror-side-and-nearest-ankle'
    return None,'side-or-ankle-ambiguous'


def reviewed_local_side(scores,distance,context):
    if any(context['ankles'].get(s,{}).get('basis')!=REVIEWED_AXIS for s in SIDES):return None
    for side,other in (SIDES,SIDES[::-1]):
        furthest=float(np.max(distance[side]));nearest_other=float(np.min(distance[other]))
        if furthest>context['ankleRadius'] or furthest>=nearest_other:continue
        if all(scores[v][other]-scores[v][side]>=SIDE_MARGIN for v in ('square','mirror')):continue
        return {'side':side,'maxDistanceToChosen':furthest,'minDistanceToOther':nearest_other,'space':'source-raster-pixels'}
    return None


def closest_skin(sample, paints, confirmed):
    if sample is None or not paints:
        return None
    distance,_,source = min((float(np.linalg.norm(sample[0]-col)),key not in confirmed,key) for key,col in paints.items())
    if distance>MAX_COLOR_DISTANCE:
        return None
    return {'id':source,'deltaE76':round(distance,3),
            'basis':'confirmed-visible-skin' if source in confirmed else 'inferred-visible-face'}


def inferred_upper_paints(pixels, ids, shape, views, context):
    """Find independent visible witnesses before applying any author-reviewed joints."""
    if not context['ankles']:
        return {}
    grids = {v:views[v].reshape(-1,views[v].shape[-1]) for v in ('square','mirror')}
    witnesses = {}
    for id_ in ids:
        indices = pixels[id_]
        shares = {}
        for name,grid in grids.items():
            valid = grid[indices,3] >= .99
            if valid.mean() < MIN_CROP_COVERAGE:
                break
            shares[name] = float(np.mean(grid[indices[valid],4] > 0))
        if len(shares)!=2 or min(shares.values()) < MIN_DOMINANT_SHARE:
            continue
        ankle_share,_ = outside_ankles(indices,shape,context)
        if ankle_share <= MAX_REFERENCE_ANKLE_SHARE:
            witnesses[id_] = {'upperShare':{k:round(v,4) for k,v in shares.items()},
                              'ankleShare':round(ankle_share,4),'visiblePixels':len(indices)}
    return witnesses


def upper_paint_conflict(id_, witnesses, styles, pixels):
    matches = matching_paints(id_,witnesses,styles,pixels)
    if matches:
        distance,other=min(matches)
        return {'id':other,'deltaE76':round(distance,3),'basis':'inferred-visible-upper-skin',**witnesses[other]}
    return None


def evaluate_paint(pixels, shape, views, context, face_match):
    samples = {name:values.reshape(-1,values.shape[-1])[pixels] for name,values in views.items()}
    scores = {name:score_view(values) for name,values in samples.items()}
    a,b = scores['square'],scores['mirror']
    y,x = np.unravel_index(pixels,shape)
    xy = np.column_stack((x,y))
    distance = {s:np.linalg.norm(xy-p['xy'],axis=1) for s,p in context['ankles'].items()}
    radius = context['ankleRadius']
    coverage = float((np.min(list(distance.values()),axis=0)<=radius).mean()) if distance else 0.
    decision, reason, side, side_reason = 'unknown','score-disagreement',None,None
    if len(pixels)<MIN_VISIBLE:
        reason = 'insufficient-visible-paint'
    elif min(a['cropCoverage'],b['cropCoverage'])<MIN_CROP_COVERAGE:
        reason = 'outside-parser-view'
    elif max(a['shoe'],b['shoe'])<=MAX_NONSHOE_MEAN:
        decision, reason = 'other','both-context-views-low'
    elif min(a['shoe'],b['shoe'])>=MIN_SHOE_MEAN and (a['shoe']+b['shoe'])/2>=MIN_VIEW_CONSENSUS:
        if min(a['dominantShare'],b['dominantShare'])<MIN_DOMINANT_SHARE:
            reason = 'mixed-source-paint'
        elif coverage<MIN_DOMINANT_SHARE:
            reason = 'insufficient-ankle-support'
        elif face_match:
            reason = 'source-paint-matches-face'
        else:
            decision, reason = 'shoe','paired-context-and-visible-ankle'
            if context.get('anklePair',{}).get('distinguishable') is False:
                side_reason = 'ankles-unresolved-in-capture'
            else:
                side,side_reason = infer_side(samples,scores,distance,radius)
    local=reviewed_local_side(scores,distance,context) if decision=='shoe' and side_reason=='side-or-ankle-ambiguous' else None
    if local:side,side_reason=local['side'],'two-reviewed-ankles-separated-paint'
    return {'decision':decision,'reason':reason,'sideHypothesis':side,'sideReason':side_reason,'facePaintMatch':face_match,
            **({'sideDistanceEvidence':local} if local else {}),
            'visiblePixels':len(pixels),'ankleCoverage':round(coverage,4),'views':scores}


def reviewed_context(context,structure,origin,scale):
    ankles=dict(context['ankles']);reviews={r['name']:r for r in structure.get('limbJointReview',[])
                                        if r['sourceFingerprint']==structure['sourceFingerprint']}
    for side in SIDES:
        mark=reviews.get(side+'_ankle')
        if mark:
            ankles[side]={'xy':((np.array(mark['xy'])-origin)/scale).tolist(),'basis':REVIEWED_AXIS,
                          'review':mark,'modelObservation':ankles.get(side)}
    pair = {}
    if all(s in ankles for s in SIDES):
        separation=float(np.linalg.norm(np.subtract(ankles['left']['xy'],ankles['right']['xy'])))
        pair={'separationPixels':separation,'distinguishable':separation>DISTINGUISHABLE_ANKLE_PIXELS}
    return {**context,'ankles':ankles,'anklePair':pair}


def review(model, rgb, codes, table, models):
    structure = copy.deepcopy(model['structure'])
    structure.pop('lastFootwearLandmarks',None)
    pixels = visible_part_pixels(model,codes,table)
    styles = appearance(model,codes,table,rgb,by_part=pixels)
    skin = face_paints(structure['parts'],styles)
    confirmed = {p['id'] for p in structure['parts'] if p['id'] in styles and p['kind'] in ('face','skin')
                 and p['status']=='confirmed' and p.get('confirmation',{}).get('sourceFingerprint')==structure['sourceFingerprint']}
    skin.update({key:styles[key][0] for key in confirmed})
    started = perf_counter()
    views, context = observe_views(rgb,models)
    no_observed_ankles=not context['ankles']
    unreviewed = (p['id'] for p in structure['parts'] if p['id'] in styles and p['status'] not in ('confirmed','rejected'))
    witnesses = inferred_upper_paints(pixels,unreviewed,codes.shape,views,context)
    leaves = set(table.values())
    leaf_parts = {p['id']:p['targets'][0] for p in structure['parts'] if p['id'] in styles and len(p['targets'])==1
                  and p['targets'][0] in leaves and p['status'] not in ('confirmed','rejected')}
    origin,scale=np.array(model['view'][:2]),np.array(model['view'][2:])/np.array(codes.shape[::-1])
    context=reviewed_context(context,structure,origin,scale)
    fields = None
    counts = {}
    for part in structure['parts']:
        if part['status'] in ('confirmed','rejected') or part['id'] not in pixels:
            continue
        previous = part.pop('footwearReview',None)
        if previous:
            part.update(previous['original'])
        if 'anchorCandidates' in part:
            part['anchorCandidates'] = [a for a in part['anchorCandidates'] if a.get('basis') not in (MODEL_AXIS,REVIEWED_AXIS)]
        skin_evidence = closest_skin(styles.get(part['id']),skin,confirmed)
        match = skin_evidence['id'] if skin_evidence else None
        result = evaluate_paint(pixels[part['id']],codes.shape,views,context,match)
        if result['decision']=='shoe':
            conflict = upper_paint_conflict(part['id'],witnesses,styles,pixels)
            if conflict:
                result.update(decision='unknown',reason='matches-inferred-upper-skin',sideHypothesis=None,sideReason=None,
                              skinPaintEvidence=conflict)
                result.pop('sideDistanceEvidence',None)
            else:
                choices=color_choices(part['id'],leaf_parts,styles,pixels,codes.shape,context,origin,scale)
                if choices:
                    result['paintReviewChoices']={'basis':'visible-flat-color-only','space':'svg-rest-user',
                                                  'sourceFingerprint':structure['sourceFingerprint'],'candidates':choices}
        if skin_evidence:
            result['skinPaintEvidence'] = skin_evidence
            if skin_evidence['basis']=='confirmed-visible-skin' and result['reason']=='source-paint-matches-face':
                result['reason']='matches-confirmed-skin'
        result['original'] = {k:part[k] for k in ('kind','confidence','status')}
        part['footwearReview'] = result
        decision = result['decision']
        counts[decision] = counts.get(decision,0)+1
        if decision=='shoe':
            part.update(kind='accessory',status='candidate',confidence=min(result['views'][v]['shoe'] for v in ('square','mirror')))
            side = result['sideHypothesis']
            if result['sideReason']=='both-sides-in-source-paint':
                if fields is None:
                    fields = paired_fields(views,SIDE_MARGIN)
                result['bilateral'] = propose_regions(pixels[part['id']],fields,context['ankles'],context['ankleRadius'],
                                                     model['view'],MIN_VISIBLE,MIN_DOMINANT_SHARE,MIN_BILATERAL_SHARE)
                result['bilateral']['sourceFingerprint'] = structure['sourceFingerprint']
                for region in result['bilateral'].get('regions',[]):
                    mark=context['ankles'][region['side']].get('review')
                    if mark:region['rootReview']=mark
            if side:
                ankle=context['ankles'][side];root = np.asarray(ankle['xy'])
                yy,xx = np.unravel_index(pixels[part['id']],codes.shape)
                tip = np.array([np.mean(xx),np.mean(yy)])
                if np.linalg.norm(tip-root)>1:
                    axis = {'root':(origin+root*scale).tolist(),'tip':(origin+tip*scale).tolist(),'basis':ankle.get('basis',MODEL_AXIS)}
                    if 'review' in ankle:
                        result['axisSource']=REVIEWED_AXIS;axis['root']=ankle['review']['xy']
                    part.setdefault('anchorCandidates',[]).append(axis)
    structure['sourceRevision'] = model['revision']
    structure['footwearReview'] = {'method':'atr-paired-shoes-context-v2','coordinates':'source-raster-pixels',
                                  'context':context,'counts':counts,'seconds':round(perf_counter()-started,4),
                                  'weightsSha256':{k:FILES[k][1] for k in ('parsing.onnx','pose.onnx')},
                                  'scope':'visible shoe candidates; socks and concealed surfaces have no independent label'}
    if no_observed_ankles:
        reasons=('insufficient-ankle-support','paired-context-and-visible-ankle')
        eligible=(pixels[p['id']] for p in structure['parts'] if p['id'] in pixels and p.get('footwearReview',{}).get('reason') in reasons
                  and not p['footwearReview'].get('skinPaintEvidence') and p['status'] not in ('confirmed','rejected'))
        excluded=(pixels[p['id']] for p in structure['parts'] if p['id'] in pixels and p['status'] in ('confirmed','rejected'))
        context['paintWindowEvidence']={'basis':'paired-shoe-votes-without-observed-ankles','space':'svg-rest-user',
            'windows':missing_ankle_windows(views,codes,table,eligible,excluded,model['view'],MIN_VISIBLE)}
    return structure


def capture_registered(project,view,side,expected_rgb):
    measured = []
    for _ in range(MAX_CAPTURE_ATTEMPTS):
        rgb,codes,table = grab(project,view,side,offline=True)
        measured.append(hashlib.sha256(rgb.tobytes()).hexdigest())
        if not expected_rgb or measured[-1]==expected_rgb:
            return rgb,codes,table,measured
    raise ValueError('当前源画与上游候选的 RGB 摘要不一致，请重新分析；软阴影等滤镜可能随浏览器栅格化变化')


def run(project):
    model = json.loads(project.read_bytes())
    structure = model.get('structure') or {}
    fp = json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint',str(project)]))['sha256']
    if structure.get('sourceFingerprint')!=fp:
        raise ValueError('请先对当前 SVG 生成并导入结构候选')
    ref = structure.get('reference',{})
    side = max(ref.get('pixelSize',[640]))
    if not 64<=side<=2048:
        raise ValueError('需要长边 64 至 2048 的可见源画分析')
    rgb,codes,table,captures = capture_registered(project,model['view'],side,ref.get('rgbSha256'))
    report = review(model,rgb,codes,table,Models(offline=True))
    report['footwearReview']['captureSha256'] = captures
    return report


if __name__=='__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('input',type=Path)
    ap.add_argument('output',type=Path)
    args = ap.parse_args()
    if args.input.resolve()==args.output.resolve():
        ap.error('请将候选保存到独立文件')
    result = run(args.input)
    args.output.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')),'utf8')
    print(json.dumps(result['footwearReview'],ensure_ascii=False))
