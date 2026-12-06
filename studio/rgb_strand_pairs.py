"""Propose continuation geometry from a complete flat RGB frame; link native IDs only after detection."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

import cv2
import numpy as np

from observe import HERE
from vision_capture import grab

sys.path.insert(0, str(HERE / 'vision'))
from color_ridges import marks, matching_paint, trace_at_front, trace_pixels
from hair_links import END_CLEARANCE_PX, match_candidates
from ridge_fronts import flat_fronts, full_mask
from ridge_contacts import contact_traces,visibly_connected

MAX_GAP_PX = 192.


def at_front(rgb, marked, mask, method):
    _, _, w, h = cv2.boundingRect(np.uint8(mask))
    gap = min(MAX_GAP_PX, np.hypot(w, h) + 2 * END_CLEARANCE_PX)
    contacts = method == 'contour-contacts'
    traces = contact_traces(rgb, mask) if contacts else trace_at_front(rgb, marked, mask)
    accepted, alt, eligible, _ = match_candidates(traces, mask, gap, single_interval=True, paint_cost=matching_paint)
    if contacts:
        retained=[]
        for r in accepted:
            a,b=(traces[i] for i,_ in r['ends'])
            if visibly_connected(rgb,mask,a,b):
                alt.append({**r,'status':'alternative','otherVisibleRoute':True})
            else:retained.append(r)
        accepted=retained
    def proposal(row):
        pieces = []
        for i, e in row['ends']:
            f = traces[i]
            path = cv2.approxPolyDP(f.points, .60, False).reshape(-1, 2)
            pieces.append({'end': e, 'points': path.tolist(), 'paint': f.colors[e].tolist(),
                           'contrast': 'dark' if f.polarity == 0 else 'light'})
        return {'cubic': row['cubic'], 'pieces': pieces, 'cost': row['cost'], 'status': row['status'],
                **({'otherVisibleRoute':True} if row.get('otherVisibleRoute') else {})}
    return {'eligibleEnds': eligible, 'visibleTraces': len(traces), 'accepted': list(map(proposal, accepted)),
            'alternatives': list(map(proposal, alt))}


def detect(rgb, *, method='ridges', point=None, given_mask=None):
    if point is not None and given_mask is not None:
        raise ValueError('请选择一种前件来源')
    if method not in ('ridges','contour-contacts'):
        raise ValueError('未知的可见色线测量方式')
    marked = marks(rgb) if method=='ridges' else None
    if given_mask is not None:
        if given_mask.shape != rgb.shape[:2]:
            raise ValueError('给定前件与当前画幅不同')
        return {'method':method,'condition': 'given-mask', 'fronts': [{'region': list(cv2.boundingRect(np.uint8(given_mask))),
                **at_front(rgb, marked, given_mask, method)}]}
    fronts, stats = flat_fronts(rgb)
    reports = []
    for f in fronts:
        x, y, w, h = f['region']
        if point is not None:
            px, py = point
            if not (x <= px < x+w and y <= py < y+h and f['mask'][py-y, px-x]):
                continue
        mask = full_mask(rgb.shape[:2], f)
        value = at_front(rgb, marked, mask, method)
        if value['accepted'] or value['alternatives'] or point is not None:
            # Use a plateau pixel for the post-detection source lookup, including concave and hollow regions.
            sample = np.argmax(cv2.distanceTransform(np.pad(f['mask'], 1), cv2.DIST_L2, 5))
            sy, sx = np.unravel_index(sample, (h+2, w+2))
            reports.append({**value, 'region': f['region'], 'areaPx': f['pixels'], 'frontPixel': [int(x+sx-1), int(y+sy-1)]})
    return {'method':method,'condition': 'operator-point' if point is not None else 'rgb-whole-frame', **stats, 'fronts': reports}


def observed_source(points, codes, ids):
    # Uncertain edges are withheld by the renderer's ID pass.
    xy = trace_pixels(points)
    if not len(xy):
        return None, 0.
    labels, counts = np.unique(codes[xy[:, 1], xy[:, 0]], return_counts=True)
    best = counts.argmax()
    return ids.get(int(labels[best])), round(float(counts[best] / len(xy)), 4)


def source_report(project, side, point=None,method='ridges'):
    if not 128 <= side <= 1536:
        raise ValueError('整图像素长边须在 128 至 1536 内')
    model = json.loads(project.read_bytes())
    view = model['view']
    rgb, codes, ids = grab(project, view, side, offline=True)
    h, w = rgb.shape[:2]
    step = np.array(view[2:]) / [w, h]
    if point is not None:
        point = np.floor((np.array(point) - view[:2]) / step).astype(int)
        if not (0 <= point[0] < w and 0 <= point[1] < h):
            raise ValueError('指定的局部前件点超出 SVG 画幅')
    if method in ('semantic-contacts','semantic-supported'):
        from ridge_semantics import rank_contacts, infer_material, require_both_hair
        report=rank_contacts(detect(rgb,method='contour-contacts',point=point),infer_material(rgb))
        if method=='semantic-supported':report=require_both_hair(report)
    else:
        report=detect(rgb,method=method,point=point)
    for front in report['fronts']:
        x, y = front['frontPixel']
        front['visibleFrontId'] = ids.get(int(codes[y, x]))
        for pair in front['accepted'] + front['alternatives']:
            pair['cubic'] = ((np.array(pair['cubic']) + .5) * step + view[:2]).round(6).tolist()
            for i,piece in enumerate(pair['pieces']):
                owner, share = observed_source(piece['points'], codes, ids)
                piece['visibleOwner'] = owner
                piece['visibleOwnerShare'] = share
                piece['points'] = ((np.array(piece['points']) + .5) * step + view[:2]).round(6).tolist()
                # Pair scoring stores cubics at 0.001 pixel resolution. The editable join must reuse the
                # actual measured tip, also for subpixel contact centroids.
                pair['cubic'][3 if i else 0] = piece['points'][-1 if piece['end'] else 0]
    fp = json.loads(subprocess.check_output(['node', str(HERE/'cli.mjs'), 'fingerprint', str(project)]))['sha256']
    return {**report, 'basis': 'rgb-visible-ridges', 'schema': 1, 'sourceRevision': model['revision'],
            'sourceFingerprint': fp, 'pixelSize': [w, h], 'view': view, 'pointSpace': 'svg-rest-user',
            'rgbSha256': hashlib.sha256(rgb.tobytes()).hexdigest(), 'semanticHair': 'unknown',
            'hiddenPaint': 'unknown', 'sourceLookup': 'post-detection visible owner vote, not a detachable stroke'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--pixel-size', type=int, default=768)
    parser.add_argument('--point', type=float, nargs=2, metavar=('X', 'Y'))
    parser.add_argument('--method', choices=['ridges','contour-contacts','semantic-contacts','semantic-supported'], default='ridges')
    args = parser.parse_args()
    result = source_report(args.project.resolve(), args.pixel_size, args.point,args.method)
    with args.output.open('x', encoding='utf8', newline='\n') as stream:
        json.dump(result, stream, ensure_ascii=False, separators=(',', ':'))
        stream.write('\n')
    print(len(result['fronts']), 'visible regions with observations')
