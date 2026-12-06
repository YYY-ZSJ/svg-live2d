"""Suggest local, similarly painted surfaces using only explicitly reviewed source objects."""
import argparse
import collections
import copy
import json
import math
import subprocess
from pathlib import Path

import cv2
import numpy as np
from vision_capture import grab
from observe import HERE

# CIE Lab (D65). Flat nearby paint can support a candidate; similar outlines and white paper cannot establish a part.
MAX_COLOR_DISTANCE=12
MAX_SPREAD=10
MAX_CENTER_DISTANCE=.48
MIN_SEPARATION=3
MIN_PIXELS=12


def part_witness_kinds(model,structure):
    """A checked point can contradict a whole-paint claim; it cannot establish one."""
    by_target=collections.defaultdict(set)
    for mark in structure.get('paintWitnesses',[]):
        if mark['sourceFingerprint']==structure['sourceFingerprint']:
            by_target[mark['target']].add(mark['kind'])
    if not by_target:return {}
    def collect(node):
        if not isinstance(node,list):return set()
        id_=node[1].get('id');kinds=set(by_target.get(id_,()))
        for child in node[2:]:kinds.update(collect(child))
        if id_ and kinds:by_target[id_]=kinds
        return kinds
    collect(model['source']['svg'])
    return {p['id']:set().union(*(by_target.get(id_,()) for id_ in p['targets'])) for p in structure['parts']}


def paint_conflict(kinds,expected):
    return bool(kinds and kinds-{'hair' if expected=='strand' else expected})


def visible_part_pixels(model,codes,table):
    """Map editable leaves and groups to the original paint pixels they own."""
    members={}
    def leaves(node):
        if not isinstance(node,list):return []
        nodes=[node[1].get("id")]+[k for child in node[2:] for k in leaves(child)]
        if node[1].get("id"):members[node[1]["id"]]=nodes
        return nodes
    leaves(model["source"]["svg"])
    code=codes.ravel();order=np.argsort(code,kind="stable");values=code[order]
    runs=np.split(order,np.flatnonzero(np.diff(values))+1)
    by_id={table[int(code[g[0]])]:g for g in runs if len(g) and int(code[g[0]]) in table}
    out={}
    for part in model["structure"]["parts"]:
        ids={leaf for target in part["targets"] for leaf in members.get(target,[]) if leaf in by_id}
        if ids:out[part["id"]]=np.concatenate([by_id[id_] for id_ in sorted(ids)])
    return out


def appearance(model,codes,table,rgb,by_part=None):
    """Measure flat colors and centers on visible source paint only."""
    lab=cv2.cvtColor(rgb.astype(np.float32)/255,cv2.COLOR_RGB2LAB).reshape(-1,3)
    h,w=codes.shape;scale=math.hypot(w,h);out={}
    if by_part is None:by_part=visible_part_pixels(model,codes,table)
    for id_,pixels in by_part.items():
        if len(pixels)<MIN_PIXELS:continue
        colors=lab[pixels];color=np.median(colors,axis=0)
        if np.quantile(np.linalg.norm(colors-color,axis=1),.8)>MAX_SPREAD:continue
        if (color[0]<12 or color[0]>96) and np.hypot(*color[1:])<8:continue
        y,x=np.unravel_index(pixels,(h,w))
        out[id_]=(color,np.array([np.median(x),np.median(y)])/scale)
    return out


def hypothesis(sample,seeds,styles):
    scores=collections.defaultdict(list)
    color,center=sample
    for seed in seeds:
        paint,where=styles[seed["id"]]
        delta=float(np.linalg.norm(color-paint));dist=float(np.linalg.norm(center-where))
        if delta<=MAX_COLOR_DISTANCE and dist<=MAX_CENTER_DISTANCE:
            scores[seed["kind"]].append((delta+12*dist,seed["id"],delta,dist))
    ranked=sorted((min(values),kind) for kind,values in scores.items())
    if not ranked or (len(ranked)>1 and ranked[1][0][0]-ranked[0][0][0]<MIN_SEPARATION):return None
    (_,id_,delta,dist),kind=ranked[0]
    return {"kind":kind,"seed":id_,"deltaE76":round(delta,3),"normalizedDistance":round(dist,4)}


def propose(model,rgb,codes,table,method="color"):
    if method not in ("color","context"):raise ValueError("未知的绘片复核方法")
    s=copy.deepcopy(model["structure"]);fp=s["sourceFingerprint"]
    pixels=visible_part_pixels(model,codes,table)
    marks=part_witness_kinds(model,s)
    styles=appearance(model,codes,table,rgb,pixels)
    eligible=[p for p in s["parts"] if p["status"]=="confirmed" and p["id"] in pixels and
           p.get("confirmation",{}).get("sourceFingerprint")==fp and p["kind"] not in ("unknown","background")
           and not paint_conflict(marks.get(p["id"]),p["kind"])]
    color_seeds=[p for p in eligible if p["id"] in styles]
    seeds=eligible if method=="context" else color_seeds
    if not seeds:
        if method=="color":raise ValueError("请确认一个有充分可见像素的实色部件作为依据")
        raise ValueError("请先确认一个有可见源像素的部件")
    if method=="context":
        from vision_seed_features import context_match,feature_grid,paint_descriptors
        descriptors=paint_descriptors(feature_grid(rgb),codes.shape,pixels)
    changed=0
    for part in s["parts"]:
        if part["status"] in ("confirmed","rejected"):continue
        if "appearancePrior" in part:
            part.update(part.pop("appearancePrior"));part.pop("appearanceSuggestion",None)
        sample=styles.get(part["id"]);match=hypothesis(sample,color_seeds,styles) if sample is not None else None
        if method=="context":match=context_match(part["id"],part["kind"],descriptors,seeds,match)
        if match is None or match["kind"]==part["kind"] or paint_conflict(marks.get(part["id"]),match["kind"]):continue
        prior={k:copy.deepcopy(part[k]) for k in ("kind","status","confidence","evidence")}
        if method=="context":
            score=match["cosine"];basis="visible patch similarity to reviewed "
        else:
            score=max(0.,1-match["deltaE76"]/MAX_COLOR_DISTANCE);basis="candidate from nearby paint of reviewed "
        part.update(kind=match["kind"],status="candidate",appearancePrior=prior,appearanceSuggestion=match,
                    confidence=round(score,4),evidence=[*part["evidence"],basis+match["seed"]])
        changed+=1
    s["sourceRevision"]=model["revision"]
    s["localAppearanceReview"]={"method":"local-visible-Lab" if method=="color" else "visible-DINOv2-with-Lab",
                                "sourceFingerprint":fp,"seeds":[p["id"] for p in seeds],"candidateCount":changed,
                                "confidenceMeaning":"paint similarity only" if method=="color" else "descriptor similarity only"}
    return s


def refine(project,method="color"):
    model=json.loads(project.read_text("utf8"));s=model.get("structure")
    if not s:raise ValueError("请先生成结构候选并确认少量可见部件")
    fp=json.loads(subprocess.check_output(["node",str(HERE/"cli.mjs"),"fingerprint",str(project)]))["sha256"]
    if s.get("sourceFingerprint")!=fp:raise ValueError("源图或画幅已改动，请重新分析后复核")
    ref=s.get("reference",{})
    if ref.get("rasterObservationSha256"):
        from vision_raster_observation import restore
        rgb,codes,table=restore(model,ref)
    else:
        rgb,codes,table=grab(project,model["view"],max(ref.get("pixelSize",[640])))
    return propose(model,rgb,codes,table,method)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("project",type=Path);parser.add_argument("output",type=Path)
    parser.add_argument("--method",choices=["color","context"],default="color")
    args=parser.parse_args()
    if args.project.resolve()==args.output.resolve():parser.error("候选结果需另存")
    result=refine(args.project,args.method);args.output.write_text(json.dumps(result,ensure_ascii=False,separators=(",",":")),encoding="utf8")
    print(json.dumps(result["localAppearanceReview"],ensure_ascii=False))
