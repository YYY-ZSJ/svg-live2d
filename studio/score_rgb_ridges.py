"""Score frozen RGB proposals in the full camera. Reference masks never enter the automatic detector."""
import cv2
import numpy as np


def jza_truth(visible, truth, original, transform):
    factor = np.array(original['view'][2:]) / original['pixels']
    mat = np.array(transform).reshape(3, 2)
    def line(index):
        pts = np.array(visible[index]['pointsPx']) * factor + original['view'][:2]
        return pts @ mat[:2, :] + mat[2]
    items = []
    for i, row in enumerate(truth):
        traces = [line(k) if e == 0 else line(k)[::-1] for k, e in row['ends']]
        # Reject an endpoint that happens to pass near a distant arc of a long, winding fragment.
        supports = [t[np.linalg.norm(t-t[0], axis=1) <= 12.] for t in traces]
        items.append({'id': str(i)+'/'+row['source'], 'sides': supports,
                      'sources': [visible[k]['target'] for k, _ in row['ends']]})
    return items


def fen_truth(intact_rgb, mask):
    white = np.all(intact_rgb >= 180, axis=2)
    wanted = [(158, 114, 43, 92), (174, 132, 41, 88), (191, 167, 48, 93)]
    return split_surfaces(white,mask,wanted)


def split_surfaces(pigment, mask, wanted):
    _, labels, stats, _ = cv2.connectedComponentsWithStats(pigment.astype('uint8'))
    items, splits = [], {}
    for n, bbox in enumerate(wanted):
        matching = [i for i, s in enumerate(stats) if tuple(s[:4]) == bbox]
        if len(matching) != 1:
            raise ValueError('当前画幅未重现登记的发纹区域 '+str(bbox))
        visible = (labels == matching[0]) & ~mask
        m, pieces, areas, _ = cv2.connectedComponentsWithStats(visible.astype('uint8'))
        keep = [i for i in range(1, m) if areas[i, cv2.CC_STAT_AREA] >= 12]
        splits[str(n)] = [int(areas[i, cv2.CC_STAT_AREA]) for i in keep]
        if len(keep) == 2:
            items.append({'id': 'highlight-'+str(n), 'sides': [np.column_stack(np.where(pieces == i)[::-1]) for i in keep],
                          'sources': None})
    return items, splits


def assess(report, truth, mask, owners=None):
    distance = cv2.distanceTransform(np.uint8(~mask), cv2.DIST_L2, 5) if mask.any() else None
    def endpoint_cost(p, support):
        x, y = np.rint(p).astype(int)
        if distance is None or distance[y, x] > 6:
            return np.inf
        return np.linalg.norm(np.array(p)-support, axis=1).min()
    def compare(row, label):
        a, b = np.array(row['cubic'])[[0, -1]]
        p, q = label['sides']
        both = [max(endpoint_cost(a, p), endpoint_cost(b, q)), max(endpoint_cost(a, q), endpoint_cost(b, p))]
        rev = int(np.argmin(both))
        return both[rev], rev
    results = {}
    for modes, key in [(('accepted',), 'accepted'), (('accepted', 'alternatives'), 'withAlternatives')]:
        predictions = [row for front in report['fronts'] for mode in modes for row in front[mode]]
        hits, wrong, repeats = {}, [], []
        for row in sorted(predictions, key=lambda r: r['cost']):
            fits = sorted(((*compare(row, t), t) for t in truth), key=lambda r:(r[0], r[2]['id']))
            xy = [row['cubic'][0], row['cubic'][3]]
            if not fits or fits[0][0] > 3:
                wrong.append(xy);continue
            err, rev, t = fits[0]
            if t['id'] in hits:
                repeats.append(xy);continue
            data = {'ends': xy, 'worstVisibleDistancePx': round(float(err), 3)}
            if owners is not None:
                source = [owners(p['points']) for p in row['pieces']]
                expected = t['sources']
                mapped = [o[0] for o in source]
                data.update(visibleOwners=source, matchesTwoSourcePieces=bool(expected and
                    mapped == (expected[::-1] if rev else expected) and all(o[1] >= .65 for o in source)))
            hits[t['id']] = data
        results[key] = {'right': len(hits), 'wrong': len(wrong)+len(repeats), 'missing': len(truth)-len(hits),
                        'duplicateCount':len(repeats), 'matched': hits, 'offTask': wrong, 'duplicates':repeats}
    return results
