"""Use coarser material evidence when a region has no reliable fine-grained body label."""
import collections
import hashlib
import json
import math
import numpy as np

MATERIALS=("background","skin","clothing","hair")
MIN_RELIABLE_SHARE=.35
MIN_MATERIAL_SHARE=.80
MIN_WILSON_LOWER=.60

def material_consensus(pixels,uncertain,material):
    reliable=pixels[~uncertain.ravel()[pixels]]
    if len(reliable)<6 or len(reliable)<len(pixels)*MIN_RELIABLE_SHARE:return None
    count=np.bincount(material.ravel()[reliable],minlength=4)
    k=int(np.argmax(count));n=len(reliable);p=count[k]/n
    # A lower bound prevents 4 or 5 isolated votes from becoming a confident surface assignment.
    z=1.96
    lower=(p+z*z/(2*n)-z*math.sqrt((p*(1-p)+z*z/(4*n))/n))/(1+z*z/n)
    if p<MIN_MATERIAL_SHARE or lower<MIN_WILSON_LOWER:return None
    return MATERIALS[k],float(lower)

def backdrop_matches(pixels,rgb,backdrop):
    if not len(pixels):return False
    colors=rgb.reshape(-1,3)[pixels].astype(np.int16)
    # Filled artwork frequently has thin fingers or stray hair inside the parser's background.
    return np.median(np.max(np.abs(colors-backdrop),axis=1))<12

def upper_contact_axis(pixels,shape,material):
    if len(pixels)<24:return None
    y,x=np.unravel_index(pixels,shape)
    # Top of each painted column avoids weighting a thick interior more than the actual garment edge.
    left,right=x.min(),x.max();top=np.full(right-left+1,shape[0])
    np.minimum.at(top,x-left,y);columns=np.arange(left,right+1)
    valid=top<shape[0];columns,top=columns[valid],top[valid]
    band=top<=np.quantile(top,.35)
    cols,rows=columns[band],top[band]
    radius=max(1,round((y.max()-y.min()+1)*.04))
    contact=np.zeros(len(cols),bool)
    for dy in range(1,radius+1):contact|=material[np.maximum(rows-dy,0),cols]==1
    if contact.sum()<max(4,len(cols)*.2):return None
    return [[float(np.median(cols[contact]))+.5,float(np.median(rows[contact]))+.5],[float(np.median(x))+.5,float(y.max())+.5]]

def hair_connection(part,owner,bridge):
    signature=json.dumps([part,owner,bridge["cubic"]],ensure_ascii=False,separators=(",",":")).encode("utf8")
    stable=hashlib.sha256(signature).hexdigest()[:24]
    evidence = ("sampled bridge stayed within one occluding interval after endpoint clearance; hidden course requires review"
                if bridge.get("occluderSupport") == "single-sampled-interval"
                else "visible edge endpoints and local occluder support; hidden course requires review")
    return {"id":"hair/"+stable,"type":"strand-continuation","part":part,"owner":owner,"status":"candidate","cubic":bridge["cubic"],
            "ends":bridge["ends"],"cost":bridge["cost"],"hypothesis":bridge["status"],
            "evidence":evidence}


def bind_hair_evidence(tracks,parts,codes,table,view):
    hair={p["id"] for p in parts if p["kind"]=="hair"}
    h,w=codes.shape
    def owner(fragment):
        votes=collections.Counter()
        for x,y in fragment["points"]:
            px=round((x-view[0])*w/view[2]);py=round((y-view[1])*h/view[3])
            for code in np.unique(codes[max(0,py-1):py+2,max(0,px-1):px+2]):
                target=table.get(int(code))
                if target in hair:votes[target]+=1
        choices=votes.most_common(2)
        if not choices or choices[0][1]<2 or (len(choices)>1 and choices[0][1]<2*choices[1][1]):return None
        return choices[0][0]
    mapped={}
    for f in tracks["visible"]:
        f["surfaceCandidate"]=owner(f);mapped[int(f["id"])]=f["surfaceCandidate"]
    links=[]
    for bridge in [*tracks["inferred"],*tracks.get("alternatives",[])]:
        a,b=(mapped.get(pair[0]) for pair in bridge["ends"])
        if a and b and a!=b:
            links.append(hair_connection(a,b,bridge))
    return links
