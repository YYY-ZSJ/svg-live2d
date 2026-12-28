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

def joint_support(joint):
    return 1. if joint["support"] in ("local-confirmation","reviewed-reference") else joint["response"]


def missing_distal_reach(by_name, xx, yy, frame_radius):
    # A discarded wrist/ankle removes a real competitor. Its absent segment can still reach the local paint.
    reach={key:np.zeros(xx.shape,bool) for key in ("arm","leg")}
    for side in ("left","right"):
        for group,chain in (("arm",("shoulder","elbow","wrist")),("leg",("hip","knee","ankle"))):
            entries=[by_name.get(side+"_"+key) for key in chain]
            known=[e is not None and e["xy"] is not None and joint_support(e)>=MIN_JOINT for e in entries]
            if known!=[True,True,False]:continue
            proximal,joint=(np.asarray(e["xy"]) for e in entries[:2])
            radius=np.linalg.norm(joint-proximal)+frame_radius
            reach[group]|=np.hypot(xx-joint[0],yy-joint[1])<=radius
    return reach


def fields(joints, material, fine, uncertain, part_names, *, terminals=False):
    h, w = material.shape
    yy, xx = np.indices((h, w), dtype=np.float32)
    by_name = {j["name"]: j for j in joints}
    # Nearest centerline and labels-only are independent baselines, evaluated on the same pixels.
    distance, scores, axes = [], [], {}
    semantic = {i: semantic_family(name) for i, name in enumerate(part_names)}
    valid_material = ~uncertain & np.isin(material, (1, 2))
    frame_radius=RADIUS_FRAME*np.hypot(w,h)
    unresolved=missing_distal_reach(by_name,xx,yy,frame_radius)
    for name, start, end in SEGMENTS:
        a, b = by_name.get(start), by_name.get(end)
        if not a or not b or a["xy"] is None or b["xy"] is None or min(joint_support(a),joint_support(b)) < MIN_JOINT:
            continue
        p, q = np.array(a["xy"]), np.array(b["xy"])
        u = q - p
        length = np.linalg.norm(u)
        if length < 1:
            continue
        t = ((xx-p[0])*u[0]+(yy-p[1])*u[1]) / length**2
        along = np.clip(t, 0, 1)
        d = np.hypot(xx-p[0]-along*u[0], yy-p[1]-along*u[1]).astype(np.float32)
        radius = max(frame_radius, RADIUS_LENGTH*length)
        score = np.exp(-.5 * (d/radius)**2)
        # Both sides share an elbow/knee. Favor the segment interior over its backward extrapolation.
        score *= np.clip(1 + .8*np.minimum(0, t), .35, 1)
        if name.endswith(("upper-arm", "thigh")):
            score *= np.clip(1 - .8*np.maximum(0, t-1), .35, 1)
        agreement = family(name)
        for code, label in semantic.items():
            if label is not None:
                score *= np.where(fine != code, 1., 1. if label == agreement else .54)
        if name.endswith("shin"):
            foot=part_names.index(agreement[0]+"_shoe")
            # Shoes extend past and sideways from the ankle. Require both a side-labelled shoe pixel
            # and the matching terminal joint in its neighborhood, before treating it as an attachment.
            distal=(fine==foot)&(np.hypot(xx-q[0],yy-q[1])<=2*radius)
            score=np.maximum(score,np.where(distal,1.,0.))
        # A cuff near a wrist may have only the generic clothing label. Its distance still counts.
        support=min(joint_support(a),joint_support(b))
        score *= .76 + .24 * np.clip(support, 0, 1)
        score=np.where(unresolved[agreement[1]],0,score)
        scores.append(np.where(valid_material, score, 0).astype(np.float32))
        distance.append(d)
        axes[name] = {"root": a["xy"], "tip": b["xy"], "joints": [start, end],
                      "response": round(support, 4)}
        reviewed=[j["name"] for j in (a,b) if j["support"]=="local-confirmation"]
        if reviewed:axes[name]["reviewedJoints"]=reviewed
    names = list(axes)
    if not names:
        empty = np.full((h,w), -1, np.int8)
        return names, axes, empty, empty, empty, valid_material, None
    scores = np.stack(scores)
    order = np.argsort(scores, axis=0)
    best = order[-1]
    first = np.take_along_axis(scores, best[None], axis=0)[0]
    second = np.take_along_axis(scores, order[-2][None], axis=0)[0] if len(names)>1 else 0
    accepted = (first >= MIN_PIXEL_SCORE) & (first-second >= MIN_PIXEL_GAP)
    # A forearm running over a missing shin, for example, needs independent same-side paint
    # evidence before removing the missing limb opens a large artificial lead.
    for i,name in enumerate(names):
        side,group=family(name)
        support=np.isin(fine,[k for k,label in semantic.items() if label==(side,group)])
        other="leg" if group=="arm" else "arm"
        accepted&=~((best==i)&unresolved[other]&~support)
    nearest = np.argmin(distance, axis=0)
    # Strong baseline uses the parser's anatomical side and nearest subsegment of that family.
    exact = np.full((h,w), -1, np.int8)
    for code, label in semantic.items():
        indices = [i for i,n in enumerate(names) if family(n) == label]
        if indices:
            which = np.argmin(np.stack([distance[i] for i in indices]), axis=0)
            affected = (fine == code) & ~uncertain
            exact[affected] = np.take(indices, which[affected])
    terminal=None
    if terminals:
        from limb_terminal import terminal_pixels
        terminal=terminal_pixels(names,axes,distance,xx,yy,unresolved,frame_radius)
    return names, axes, np.where(accepted, best, -1).astype(np.int8), nearest, exact, valid_material, terminal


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
