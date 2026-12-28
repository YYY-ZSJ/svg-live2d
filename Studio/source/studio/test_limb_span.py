"""Score the registered local connected-paint hypothesis on four original drawings and a two-joint review."""
import argparse
import hashlib
import json
import tempfile
from pathlib import Path

import numpy as np

from import_svg import import_project
from limb_ownership import Models,analyze,fingerprint,grab,observations
from limb_span import attach_material_frames,source_component,component_shape,span_votes
from test_limb_ownership import BASE,tally
from test_limb_transfer import spatial_names
from verify_structure import write


def synthetic():
    codes=np.zeros((23,56),np.uint32);codes[6:13,6:47]=9
    axis={"root":[9,9],"tip":[43,9]}
    known=np.full(codes.shape,-1,np.int8);known[8:11,6:47]=0
    mask=codes==9;names=["right-forearm"]
    def add(data,accepted=known,semantic=mask):
        return span_votes(data,{9:"paint"},names,{names[0]:axis},accepted,mask,semantic)[0]
    assert np.any(add(codes)>=0)
    disconnected=codes.copy();disconnected[:,26]=0
    assert not np.any(add(disconnected)>=0)
    assert not np.any(add(codes,semantic=np.zeros_like(mask))>=0)
    conflict=known.copy();conflict[6:8,6:47]=1
    assert not np.any(add(codes,conflict)>=0)


def sources():
    noto=json.loads((BASE/"reference.json").read_bytes())["cases"]
    for tag in ("dance","lotus"):
        r=noto[tag];yield tag,BASE/r["file"],r
    for tag,file in (("transfer","1f938.svg"),("prop","1F3CB.svg")):
        r=json.loads((BASE/tag/"protocol.json").read_bytes());yield tag,BASE/tag/file,r.get("public",r)


def score(project,codes,ids,ref,r,old):
    assert r["parts"]==old["parts"] and r["axes"]==old["axes"]
    mapping=spatial_names(ref["axes"],r["axes"],.1*project["view"][2]) if "axes" in ref else None
    def mapped(label):
        return mapping[label]["instance"] if label and mapping is not None else label
    def pixel(point):return (np.asarray(point)-project["view"][:2])*codes.shape[::-1]/project["view"][2:]
    direct={ids.get(int(codes[tuple(np.rint(pixel(j["xy"])).astype(int)[::-1])])) for j in r.get("jointReviews",[])}-{None}
    points=[]
    for (xy,truth),before,after in zip(ref["points"],old["local"],r["local"]):
        row={"xy":xy,"target":after["target"],"truth":truth,"before":mapped(before["selected"]),"after":mapped(after["selected"]),
             "nearest":mapped(before["nearestPose"]),"directJointPaint":after["target"] in direct}
        if "spanEvidence" in after:row["evidence"]=after["spanEvidence"]
        points.append(row)
    def stats(rows):return {m:tally([(a[m],a["truth"]) for a in rows]) for m in ("nearest","before","after")}
    unsafe=ref.get("unsafeRigid",ref.get("unsafe",{}))
    parts={p["target"]:p for p in r["parts"]}
    naive=[];cache={}
    for name,axis in r["axes"].items():
        ab={k:pixel(axis[k]) for k in ("root","tip")}
        entry=source_component(codes,ids,ab,cache)
        if entry is None:continue
        (code,key),cc=entry
        if ids[code] in unsafe:
            shape=component_shape(ab,cc,key)[-1]
            naive.append({"target":ids[code],"axis":name,"eligibleAxisType":name.endswith(("shin","forearm")),
                          **{k:round(v,4) for k,v in shape.items()}})
    return {"local":stats(points),"afterExcludingJointPaints":stats([p for p in points if not p["directJointPaint"]]),
            "directJointPaints":sorted(direct),"whole":tally([(mapped(parts[k]["selected"]),t) for k,t in ref["whole"].items()]),
            "unsafeWholeReleased":[k for k in unsafe if parts[k]["selected"] is not None],"unsafeTotal":len(unsafe),
            "unsafeWithBothEndpointsInside":naive,"unsafeObservedWithNewSpan":[p for p in points if p["target"] in unsafe and "evidence" in p],
            "authorJointCount":len(r.get("jointReviews",[])),"newWholeDecisions":0,"points":points}


def run(out):
    synthetic();out.mkdir(parents=True,exist_ok=True);models=Models(portrait=False,depth=False,offline=True);scores={}
    with tempfile.TemporaryDirectory() as t:
        for tag,src,ref in sources():
            assert hashlib.sha256(src.read_bytes()).hexdigest()==ref["sha256"]
            project=import_project(src);file=Path(t)/(tag+".json");write(file,project)
            rgb,codes,ids=grab(file,project["view"],512,offline=True);scene,arrays=analyze(rgb,models);fp=fingerprint(file)
            conditions={tag:[]}
            if tag=="lotus":
                saved=json.loads((BASE/"joint-review/lotus-two-joints.svgrig.json").read_bytes())
                conditions["lotusTwoJoints"]=saved["structure"]["limbJointReview"]
            for name,reviews in conditions.items():
                points=[p for p,_ in ref["points"]]
                args=project,rgb,codes,ids,scene,arrays,points
                old=observations(*args,terminals=True,reviews=reviews)
                new=observations(*args,terminals=True,reviews=reviews,local_span=True)
                scores[name]=score(project,codes,ids,ref,new,old)
                new["sourceFingerprint"]=fp
                if name=="lotusTwoJoints":
                    attach_material_frames(file,project,512,new["local"])
                    write(out/"lotus-observation.json",new)
    write(out/"scores.json",scores)
    for k,r in scores.items():print(k,r["local"],"unsafeWholeReleased",r["unsafeWholeReleased"])


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("output",type=Path);run(p.parse_args().output)
