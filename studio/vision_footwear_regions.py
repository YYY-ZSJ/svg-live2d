"""Propose two independent material windows on a visibly disconnected native shoe paint."""
import cv2
import numpy as np


METHOD = 'paired-visible-shoe-islands/1'
SIDES = ('left', 'right')
VIEWS = ('square', 'mirror')
# A transition is a fraction of the geometrical mean of the observed shoe dimensions.
TRANSITION_SCALE = .18


def bilateral_votes(samples, side_margin):
    delta = [samples[v][..., 0] - samples[v][..., 1] for v in VIEWS]
    return [(delta[0] * sign >= side_margin) & (delta[1] * sign >= side_margin) for sign in (1, -1)]


def paired_fields(views, side_margin):
    valid = np.logical_and.reduce([(v[..., 3] >= .99) & (v[..., 0] + v[..., 1] > v[..., 2])
                                  for v in (views[k] for k in VIEWS)])
    maps = []
    for agrees in bilateral_votes(views, side_margin):
        _, labels, stats, _ = cv2.connectedComponentsWithStats((agrees & valid).astype('uint8'), connectivity=8)
        maps.append((labels, stats))
    return maps


def bounds(stats):
    x, y, w, h, _ = map(int, stats)
    return [x, y, x+w, y+h]


def side_matches(labels, islands, substantial, stats, dominant_share):
    matches = []
    for island in substantial:
        votes = np.bincount(labels[islands == island])
        if len(votes) <= 1:
            continue
        component = int(np.argmax(votes[1:])+1)
        share = votes[component]/stats[island, cv2.CC_STAT_AREA]
        if share >= dominant_share:
            matches.append((island, component, share))
    return matches


def propose_regions(pixels, fields, ankles, radius, view, min_pixels, dominant_share, bilateral_share):
    shape = fields[0][0].shape
    report = {'method': METHOD, 'space': 'svg-rest-user', 'imageSize': list(shape[::-1]), 'status': 'abstained'}
    def abstain(reason):
        return {**report, 'reason': reason}

    if any(side not in ankles for side in SIDES):
        return abstain('two-ankles-required')
    mask = np.zeros(shape, dtype='uint8')
    mask.flat[pixels] = 1
    _, islands, stats, centres = cv2.connectedComponentsWithStats(mask, connectivity=8)
    substantial = np.nonzero(stats[1:, cv2.CC_STAT_AREA] >= max(min_pixels, len(pixels)*bilateral_share))[0] + 1
    if len(substantial) != 2 or np.sum(stats[substantial, cv2.CC_STAT_AREA]) < dominant_share*len(pixels):
        return abstain('need-two-separate-visible-islands')

    anchors = np.array([ankles[side]['xy'] for side in SIDES])
    scale = np.asarray(view[2:], dtype=float)/shape[::-1]
    origin = np.asarray(view[:2], dtype=float)
    def point(value):
        return (origin+np.asarray(value)*scale).round(6).tolist()

    regions, occupied = [], set()
    for side_idx, (side, (labels, context_stats)) in enumerate(zip(SIDES, fields)):
        matches = side_matches(labels,islands,substantial,stats,dominant_share)
        if len(matches) != 1 or matches[0][0] in occupied:
            return abstain('side-vote-not-unique-per-island')
        island, component, share = matches[0]
        occupied.add(island)
        centre = centres[island]
        distance = np.linalg.norm(anchors-centre, axis=1)
        if distance[side_idx] > radius or distance[side_idx] >= distance[1-side_idx] or distance[side_idx] <= 1:
            return abstain('side-and-ankle-disagree')
        paint = bounds(stats[island]); support = bounds(context_stats[component]); root = anchors[side_idx]
        # Consensus outside the source island may include neighbouring fabric. Keep the
        # proposed window distal and leave source-group membership to the editor.
        rect = np.r_[np.minimum(paint[:2],support[:2]), np.maximum(paint[2:],support[2:])]
        if np.linalg.norm(np.abs(rect.reshape(2,2)-root).max(axis=0)) > radius:
            return abstain('shoe-context-exceeds-ankle-radius')
        box = point(rect[:2])+point(rect[2:])
        margin = TRANSITION_SCALE*np.sqrt((box[2]-box[0])*(box[3]-box[1]))
        regions.append({'side':side,'root':point(root),'tip':point(centre),'box':box,'margin':round(float(margin),6),
                        'sourceBox':point(paint[:2])+point(paint[2:]),'sourcePixels':int(stats[island,-1]),
                        'contextPixels':int(context_stats[component,-1]),'viewAgreement':round(float(share),4)})
    edges = [np.array(r['box'])+np.array([-1,-1,1,1])*r['margin'] for r in regions]
    if np.all(np.minimum(edges[0][2:],edges[1][2:]) > np.maximum(edges[0][:2],edges[1][:2])):
        return abstain('overlapping-foot-transitions')
    return {**report,'status':'candidate','reason':'two-visible-islands-with-paired-side-and-ankle','regions':regions}
