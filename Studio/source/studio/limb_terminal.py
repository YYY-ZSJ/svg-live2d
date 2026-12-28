"""Check whole, visible terminal paints that extend laterally beyond a wrist or ankle."""
import numpy as np

MIN_RESPONSE=.60
MIN_GEOMETRY_SHARE=.80
MIN_MATERIAL_SHARE=.30
MAX_DISAGREEMENT=.10


def terminal_pixels(names,axes,distances,xx,yy,unresolved,frame_radius):
    eligible=np.full(xx.shape,-1,np.int8)
    if len(names)<2:return eligible
    for i,name in enumerate(names):
        if not name.endswith(("forearm","shin")):continue
        axis=axes[name]
        if axis["response"]<MIN_RESPONSE:continue
        p=np.asarray(axis["root"]);q=np.asarray(axis["tip"]);u=q-p;length=np.linalg.norm(u)
        radius=max(frame_radius,.15*length)
        t=((xx-p[0])*u[0]+(yy-p[1])*u[1])/length**2
        other=np.full(xx.shape,np.inf,np.float32)
        for j,d in enumerate(distances):
            if j!=i:np.minimum(other,d,out=other)
        # Require a uniquely closer segment, close to its measured distal end. Missing competing
        # segments prohibit source-wide propagation even when just one limb gives a plausible axis.
        floor=(t>=.60)&(np.hypot(xx-q[0],yy-q[1])<=2.75*radius)
        keep=floor&(other-distances[i]>=.55*radius)&~unresolved["arm"]&~unresolved["leg"]
        eligible[keep]=i
    return eligible


def terminal_support(ids,geometry,accepted,material_ok,semantic_material):
    """Return additional pixel IDs and their evidence only for a coherent whole visible paint."""
    if len(ids)<6 or not np.any(geometry.ravel()[ids]>=0):return None
    g=geometry.ravel()[ids];votes=np.bincount(g[g>=0]);segment=int(votes.argmax())
    if votes[segment]<MIN_GEOMETRY_SHARE*len(ids):return None
    known=accepted.ravel()[ids];conflict=int(((known>=0)&(known!=segment)).sum())
    good=int(material_ok.ravel()[ids].sum())
    if conflict>MAX_DISAGREEMENT*len(ids) or good<max(6,MIN_MATERIAL_SHARE*len(ids)):return None
    # Colors confidently parsed as face, hair, object or background cannot be filled from proximity.
    add=(g==segment)&(known<0)&semantic_material.ravel()[ids]
    if not add.any():return None
    return ids[add],segment,{"geometricPixels":int(votes[segment]),"reliableMaterialPixels":good,
                             "competingStrongPixels":conflict,"addedPixels":int(add.sum())}
