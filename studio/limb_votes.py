"""Visible paint ownership from named, image-space joints. No draw IDs or rig names enter the scores."""
import numpy as np

CHAINS = {
    "upper-arm": ("shoulder", "elbow"),
    "forearm": ("elbow", "wrist"),
    "thigh": ("hip", "knee"),
    "shin": ("knee", "ankle"),
}
SEGMENTS = tuple((f"{side}-{name}", f"{side}_{root}", f"{side}_{tip}")
                 for side in ("left", "right") for name, (root, tip) in CHAINS.items())
MIN_JOINT = .35             # Same RTMPose response floor as the existing RGB pipeline.
MIN_VISIBLE_PAINT = 6
RADIUS_FRAME = .032         # Local capsule radius relative to the analysis viewport diagonal.
RADIUS_LENGTH = .15
MIN_PIXEL_SCORE = .48
MIN_PIXEL_GAP = .16
MIN_OBJECT_SHARE = .65     # Denominator includes unobserved / disputed pixels of this visible paint.
MIN_RIVAL_SHARE = .20


def semantic_family(name):
    fields = name.split("_", 1)
    if len(fields) == 2 and fields[0] in ("left", "right"):
        arm_or_leg = {"arm": "arm", "leg": "leg", "shoe": "leg"}.get(fields[1])
        if arm_or_leg:
            return fields[0], arm_or_leg
    return None


def family(name):
    side, segment = name.split("-", 1)
    return side, "arm" if segment in ("forearm", "upper-arm") else "leg"


def fields(joints, material, fine, uncertain, part_names):
    h, w = material.shape
    yy, xx = np.indices((h, w), dtype=np.float32)
    by_name = {j["name"]: j for j in joints}
    # Nearest centerline and labels-only are independent baselines, evaluated on the same pixels.
    distance, scores, axes = [], [], {}
    semantic = {i: semantic_family(name) for i, name in enumerate(part_names)}
    valid_material = ~uncertain & np.isin(material, (1, 2))
    for name, start, end in SEGMENTS:
        a, b = by_name.get(start), by_name.get(end)
        if not a or not b or a["xy"] is None or b["xy"] is None or min(a["response"], b["response"]) < MIN_JOINT:
            continue
        p, q = np.array(a["xy"]), np.array(b["xy"])
        u = q - p
        length = np.linalg.norm(u)
        if length < 1:
            continue
        t = ((xx-p[0])*u[0]+(yy-p[1])*u[1]) / length**2
        along = np.clip(t, 0, 1)
        d = np.hypot(xx-p[0]-along*u[0], yy-p[1]-along*u[1]).astype(np.float32)
        radius = max(RADIUS_FRAME*np.hypot(w,h), RADIUS_LENGTH*length)
        score = np.exp(-.5 * (d/radius)**2)
        # Both sides share an elbow/knee. Favor the segment interior over its backward extrapolation.
        score *= np.clip(1 + .8*np.minimum(0, t), .35, 1)
        if name.endswith(("upper-arm", "thigh")):
            score *= np.clip(1 - .8*np.maximum(0, t-1), .35, 1)
        agreement = family(name)
        for code, label in semantic.items():
            if label is not None:
                score *= np.where(fine != code, 1., 1. if label == agreement else .54)
        # A cuff near a wrist may have only the generic clothing label. Its distance still counts.
        score *= .76 + .24 * np.clip(min(a["response"], b["response"]), 0, 1)
        scores.append(np.where(valid_material, score, 0).astype(np.float32))
        distance.append(d)
        axes[name] = {"root": a["xy"], "tip": b["xy"], "joints": [start, end],
                      "response": round(min(a["response"], b["response"]), 4)}
    names = list(axes)
    if not names:
        empty = np.full((h,w), -1, np.int8)
        return names, axes, empty, empty, empty, valid_material
    scores = np.stack(scores)
    order = np.argsort(scores, axis=0)
    best = order[-1]
    first = np.take_along_axis(scores, best[None], axis=0)[0]
    second = np.take_along_axis(scores, order[-2][None], axis=0)[0] if len(names)>1 else 0
    accepted = (first >= MIN_PIXEL_SCORE) & (first-second >= MIN_PIXEL_GAP)
    nearest = np.argmin(distance, axis=0)
    # Strong baseline uses the parser's anatomical side and nearest subsegment of that family.
    exact = np.full((h,w), -1, np.int8)
    for code, label in semantic.items():
        indices = [i for i,n in enumerate(names) if family(n) == label]
        if indices:
            which = np.argmin(np.stack([distance[i] for i in indices]), axis=0)
            affected = (fine == code) & ~uncertain
            exact[affected] = np.take(indices, which[affected])
    return names, axes, np.where(accepted, best, -1).astype(np.int8), nearest, exact, valid_material


def summarize(samples, names):
    count = len(samples)
    votes = np.bincount(samples[samples >= 0], minlength=len(names))
    ranking = [{"segment": names[i], "votes": int(votes[i]), "share": round(float(votes[i])/count,4)}
               for i in sorted(range(len(names)), key=lambda i: -votes[i]) if votes[i]]
    if count < MIN_VISIBLE_PAINT or not ranking:
        return None, ranking, "insufficient"
    if len(ranking)>1 and ranking[1]["share"] >= MIN_RIVAL_SHARE:
        return None, ranking, "mixed-or-crossing"
    if ranking[0]["share"] < MIN_OBJECT_SHARE:
        return None, ranking, "weak-coverage"
    return ranking[0]["segment"], ranking, "candidate"


def plurality(samples, names):
    kept = samples[samples >= 0]
    return names[int(np.bincount(kept).argmax())] if len(kept) else None
