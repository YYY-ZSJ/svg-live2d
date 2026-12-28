"""Selective hair continuation across non-hair occluders, with shared track identities."""
from collections import defaultdict
from itertools import product
import cv2
import numpy as np
from strand_alignment import AMBIGUITY, assignments

TANGENT_SPAN = 8.
MAX_COST = 2.15
END_CLEARANCE_PX = 6
MIN_OCCLUDED_FRACTION = .54
MIN_TANGENT_COSINE = .48
MASK_SAMPLE_STEP_PX = .5
PAIRING_MODES = ("sampled-fraction", "single-interval", "single-interval-wide")


def pairing_range(hair_mask, mode):
    if mode not in PAIRING_MODES:
        raise ValueError("未知的发丝配对方式")
    _, _, width, height = cv2.boundingRect(np.uint8(hair_mask))
    gap = float(np.clip(max(width, height) * .12, 12, 96))
    return gap * (2 if mode == "single-interval-wide" else 1), mode != "sampled-fraction"


def tangent(points, end):
    seq = points if end == 0 else points[::-1]
    displacement = seq[0] - seq
    lengths = np.linalg.norm(displacement, axis=1)
    indices = np.flatnonzero(lengths >= TANGENT_SPAN)
    i = int(indices[0]) if len(indices) else int(lengths.argmax())
    return displacement[i] / max(lengths[i], 1e-6)


def sample_cubic(control, t):
    t = np.asarray(t)[:, None]
    a, b, c, d = np.asarray(control)
    return (1-t)**3*a + 3*(1-t)**2*t*b + 3*(1-t)*t**2*c + t**3*d


def single_occluding_interval(control, mask):
    # The maximum norm of the cubic's derivative controls sampling even where it bends.
    speed_bound = 3 * np.linalg.norm(np.diff(control, axis=0), axis=1).max()
    steps = max(1, int(np.ceil(speed_bound / MASK_SAMPLE_STEP_PX)))
    points = sample_cubic(control, np.linspace(0, 1, steps + 1))
    cells = np.floor(points).astype(int)
    h, w = mask.shape
    if np.any(cells < 0) or np.any(cells >= [w, h]):
        return False
    covered = mask[cells[:, 1], cells[:, 0]].astype(bool)
    inside = np.flatnonzero(covered)
    if not inside.size or not covered[inside[0]:inside[-1] + 1].all():
        return False
    edge_lengths = np.linalg.norm(np.diff(points, axis=0), axis=1)
    return max(edge_lengths[:inside[0]].sum(), edge_lengths[inside[-1]:].sum()) <= END_CLEARANCE_PX


def bridge_candidate(first, second, occluders, max_gap, single_interval=False):
    p, u, color_p = first
    q, v, color_q = second
    d = q - p
    length = np.linalg.norm(d)
    if not 3 <= length <= max_gap:
        return None
    direction = d / length
    align_p, align_q = float(u @ direction), float(-v @ direction)
    if min(align_p, align_q) < MIN_TANGENT_COSINE:
        return None
    control = np.array([p, p + u * length / 3, q + v * length / 3, q])
    xy = np.rint(sample_cubic(control, np.linspace(.12, .88, 13))).astype(int)
    h, w = occluders.shape
    if np.any(xy < 0) or np.any(xy >= [w, h]):
        return None
    cover = np.mean(occluders[xy[:, 1], xy[:, 0]])
    if cover < MIN_OCCLUDED_FRACTION or (single_interval and not single_occluding_interval(control, occluders)):
        return None
    color = np.linalg.norm(color_p - color_q) / 255
    # For a circular arc, the chord is parallel to the bisector of its entry and exit tangents.
    bisector = (u-v) / max(np.linalg.norm(u-v),1e-6)
    lateral = abs(bisector[0]*d[1]-bisector[1]*d[0])
    jitter = 1.35 + .055*length
    fit = (.64*lateral/jitter + .7*(1-(align_p+align_q)/2) + .45*length/max_gap
           + .24*color + .2*(1-cover))
    if fit > MAX_COST:
        return None
    return float(fit), control


def match_candidates(fragments, occluders, max_gap, *, single_interval=False, paint_cost=None, direction=tangent):
    """Compare complete assignments as well as the option of leaving endpoints unmatched."""
    distance = cv2.distanceTransform(np.uint8(~occluders.astype(bool)), cv2.DIST_L2, 5)
    ends, cells, options = {}, defaultdict(list), defaultdict(list)
    for i, fragment in enumerate(fragments):
        for j in (0, 1):
            if not fragment.open_ends[j]:
                continue
            p = fragment.points[0 if j == 0 else -1]
            if distance[tuple(p.astype(int)[::-1])] > END_CLEARANCE_PX:
                continue
            key = (i, j)
            cell = tuple(np.floor(p / max_gap).astype(int))
            ends[key] = (p, direction(fragment.points, j), fragment.colors[j])
            for dx, dy in product((-1, 0, 1), repeat=2):
                for other in cells[cell[0] + dx, cell[1] + dy]:
                    if other[0] == i:
                        continue
                    candidate = bridge_candidate(ends[other], ends[key], occluders, max_gap, single_interval)
                    if candidate:
                        cost, ctrl = candidate
                        if paint_cost is not None:
                            penalty = paint_cost(fragments[other[0]], other[1], fragment, j)
                            if penalty is None or cost + penalty > MAX_COST:
                                continue
                            cost += penalty
                        options[other].append((cost, key, ctrl))
                        options[key].append((cost, other, ctrl[::-1]))
            cells[cell].append(key)
    selected={tuple(sorted(pair)) for pair in assignments(options,ends)}
    best={p:min(cost for cost,_,_ in choices) for p,choices in options.items()}
    bridges=[];alternatives=[]
    for a in sorted(options):
        for cost,b,ctrl in sorted(options[a],key=lambda v:(v[0],v[1])):
            if a>=b:continue
            accepted=(a,b) in selected
            if not accepted and max(cost-best[a],cost-best[b])>AMBIGUITY:continue
            record={"ends":[list(a),list(b)],"cost":round(cost,5),"cubic":ctrl.round(3).tolist(),
                    "status":"inferred" if accepted else "alternative"}
            if single_interval:
                record["occluderSupport"] = "single-sampled-interval"
            (bridges if accepted else alternatives).append(record)
    return bridges,alternatives,len(ends),len(options)


def match(fragments,occluders,max_gap):
    bridges,_,ends,options=match_candidates(fragments,occluders,max_gap)
    return bridges,ends,options


def track_ids(n, bridges):
    parents = list(range(n))

    def root(i):
        while i != parents[i]:
            parents[i] = parents[parents[i]]
            i = parents[i]
        return i

    for bridge in bridges:
        (a, _), (b, _) = bridge["ends"]
        a, b = root(a), root(b)
        parents[max(a, b)] = min(a, b)
    return [root(i) for i in range(n)]

