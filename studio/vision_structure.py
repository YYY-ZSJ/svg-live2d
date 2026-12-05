"""Attach inferred visible semantics to real SVG IDs, without changing their original drawing order."""
import argparse
import collections
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE/"vision"))
from analyze import analyze, load_rgb
from models import Models, PARTS
from vision_capture import grab

MIN_INTERIOR_PIXELS=6
MIN_MAJORITY=.65
CATEGORIES={"face":"face","hair":"hair","left_arm":"skin","right_arm":"skin","left_leg":"skin","right_leg":"skin",
            "background":"background","hat":"accessory","sunglasses":"accessory","belt":"accessory","bag":"accessory",
            "left_shoe":"accessory","right_shoe":"accessory","scarf":"accessory"}

def project_point(xy,view,size):
    return [round(view[i]+xy[i]*view[i+2]/size[i],4) for i in (0,1)]

def contours_for_report(scene,view):
    convert=lambda xy:project_point(xy,view,scene["size"])
    hair=scene["hair"]
    return {"visible":[{"id":str(f["id"]),"track":f["track"],"points":[convert(p) for p in f["points"]]} for f in hair["fragments"]],
            "inferred":[{**b,"cubic":[convert(p) for p in b["cubic"]]} for b in hair["bridges"]]}

def candidate_records(codes,table,labels,uncertain,scene,view):
    # Sort once by ownership. Runtime cost is linear in image pixels plus the sort, independent of path count.
    flat=codes.ravel();order=np.argsort(flat,kind="stable");values=flat[order]
    edges=np.flatnonzero(np.diff(values))+1;groups=np.split(order,edges)
    bycode={int(flat[g[0]]):g for g in groups if len(g) and int(flat[g[0]]) in table}
    height,width=codes.shape;parts=[]
    joints={j["name"]:j["xy"] for j in scene["pose"]["joints"] if j["xy"] is not None}
    for code,id_ in table.items():
        pixels=bycode.get(code,np.empty(0,dtype=int))
        interior=pixels[~uncertain.ravel()[pixels]]
        votes=collections.Counter(int(v) for v in labels.ravel()[interior] if int(v)<len(PARTS))
        top,count=votes.most_common(1)[0] if votes else (0,0)
        fraction=count/max(len(pixels),1);accepted=count>=MIN_INTERIOR_PIXELS and fraction>=MIN_MAJORITY
        label=PARTS[top] if accepted else None
        kind=CATEGORIES.get(label,"clothing") if accepted else "unknown"
        p={"id":id_,"kind":kind,"owner":None,"targets":[id_],"visible":{"targets":[id_],"source":"svg"},
           "completion":{"targets":[],"basis":"unknown"},"confidence":round(fraction,4),"status":"candidate" if accepted else "unknown",
           "evidence":["RGB parser votes on visible SVG paint"],"observations":{"pixels":len(pixels),"votes":{PARTS[k]:v for k,v in votes.items()},"part":label}}
        if len(pixels):
            ys,xs=np.unravel_index(pixels,(height,width))
            p["bounds"]=[*project_point([xs.min(),ys.min()],view,scene["size"]),*project_point([xs.max()+1,ys.max()+1],view,scene["size"])]
        if label and label.endswith(("_arm","_leg")):
            side=label.split("_")[0];links=("shoulder","wrist") if label.endswith("_arm") else ("hip","ankle")
            a,b=(joints.get(side+"_"+k) for k in links)
            if a is not None and b is not None:p["axis"]={"root":project_point(a,view,scene["size"]),"tip":project_point(b,view,scene["size"]),"basis":"estimated-anatomy"}
        parts.append(p)
    return parts

def evidence(project,rgb,codes,ids,scene,arrays):
    view=project["view"];space=lambda xy:project_point(xy,view,scene["size"])
    parts=candidate_records(codes,ids,arrays[2],arrays[3],scene,view)
    joints=[{**j,"xy":space(j["xy"]) if j["xy"] is not None else None} for j in scene["pose"]["joints"]]
    orders=[]
    for j in scene["junctions"]:
        orders.append({**j,"at":space(j["at"]),"sourceRadiiPx":j.get("radii",[]),"pose":"observed-rest","unitOfRadii":"analysis-px"})
    return {"schema":1,"sourceHash":project["source"]["sha256"],"sourceRevision":project["revision"],"space":"svg-rest-user",
            "method":"rgb-parser-plus-visible-svg-id-pass","reference":{"pixelSize":scene["size"],"view":view,"rgbSha256":hashlib.sha256(rgb.tobytes()).hexdigest()},
            "parts":parts,"joints":joints,"occlusion":orders,"connections":[],"hairTracks":contours_for_report(scene,view),
            "assumptions":["unknown parts require local confirmation","hidden hair bridges are hypotheses","rest junctions are local observations; other poses require replay"]}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input",type=Path);parser.add_argument("output",type=Path)
    parser.add_argument("--project",type=Path,help="另存带候选和历史的工程")
    parser.add_argument("--max-side",type=int,default=640)
    parser.add_argument("--proof",type=Path);parser.add_argument("--raster",action="store_true")
    args=parser.parse_args()
    if not 64<=args.max_side<=4096:parser.error("分析边长需在 64–4096 范围")
    if args.raster:
        from vision_vectorize import vectorize
        rgb=load_rgb(args.input);h,w=rgb.shape[:2]
        if max(h,w)>args.max_side:
            rgb=np.asarray(Image.fromarray(rgb).resize(tuple(max(1,round(d*args.max_side/max(w,h))) for d in (w,h)),Image.Resampling.LANCZOS))
        scene,arrays=analyze(rgb,Models(portrait=True,depth=False))
        m,codes,table=vectorize(args.input,rgb,arrays[2],arrays[1])
    else:
        m=json.loads(args.input.read_text(encoding="utf8"));rgb,codes,table=grab(args.input,m["view"],args.max_side)
        scene,arrays=analyze(rgb,Models(portrait=True,depth=False))
    struct=evidence(m,rgb,codes,table,scene,arrays)
    args.output.write_text(json.dumps(struct,ensure_ascii=False,separators=(",",":")),encoding="utf8")
    if args.project:
        if args.project.resolve()==args.input.resolve():raise ValueError("输出工程须另存，保留输入")
        with tempfile.TemporaryDirectory() as tmp:
            working=Path(tmp)/"model.json";working.write_text(json.dumps(m,ensure_ascii=False),encoding="utf8")
            command=json.dumps({"op":"structure.import","expectRevision":m["revision"],"value":struct},ensure_ascii=False)
            subprocess.run(["node",str(HERE/"cli.mjs"),"apply",str(working),"-"],input=command.encode("utf8"),check=True,stdout=subprocess.DEVNULL)
            args.project.write_bytes(working.read_bytes())
    if args.proof:
        args.proof.mkdir(parents=True,exist_ok=True);Image.fromarray(rgb).save(args.proof/"input.png");Image.fromarray(arrays[2]).save(args.proof/"labels.png")
    counts=collections.Counter(p["kind"] for p in struct["parts"])
    print(json.dumps({"parts":counts,"junctions":len(struct["occlusion"]),"rgb":struct["reference"]["rgbSha256"]},ensure_ascii=False))

if __name__=="__main__":main()
