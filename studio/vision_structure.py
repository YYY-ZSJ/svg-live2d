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
from hair_links import PAIRING_MODES
from models import Models, PARTS
from weights import CACHE
from vision_capture import grab
from vision_evidence import material_consensus,backdrop_matches,upper_contact_axis,bind_hair_evidence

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
    sections=lambda rows:[{**b,"cubic":[convert(p) for p in b["cubic"]]} for b in rows]
    return {"pairingMode":hair.get("mode","sampled-fraction"),"maxGapPx":hair["max_gap_px"],
            "visible":[{"id":str(f["id"]),"track":f["track"],"points":[convert(p) for p in f["points"]]} for f in hair["fragments"]],
            "inferred":sections(hair["bridges"]),"alternatives":sections(hair.get("alternatives",[]))}

def candidate_records(codes,table,labels,uncertain,scene,view,method,material,rgb):
    # Sort once by ownership. Runtime cost is linear in image pixels plus the sort, independent of path count.
    flat=codes.ravel();order=np.argsort(flat,kind="stable");values=flat[order]
    edges=np.flatnonzero(np.diff(values))+1;groups=np.split(order,edges)
    bycode={int(flat[g[0]]):g for g in groups if len(g) and int(flat[g[0]]) in table}
    height,width=codes.shape;parts=[]
    joints={j["name"]:j["xy"] for j in scene["pose"]["joints"] if j["xy"] is not None}
    border=np.median(np.vstack([rgb[0],rgb[-1],rgb[:,0],rgb[:,-1]]),axis=0).astype(np.int16)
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
        if method=="material-consensus":
            if not accepted:
                coarse=material_consensus(pixels,uncertain,material)
                if coarse:
                    p.update(kind=coarse[0],confidence=round(coarse[1],4),status="candidate")
                    p["evidence"].append("coarse visible material consensus; anatomical subtype unresolved")
            if p["kind"]=="background" and not backdrop_matches(pixels,rgb,border):
                p.update(kind="unknown",status="unknown");p["evidence"].append("paint disagrees with exterior background")
            if p["kind"]=="clothing":
                axis=upper_contact_axis(pixels,codes.shape,material)
                if axis:p["anchorCandidates"]=[{"root":project_point(axis[0],view,scene["size"]),"tip":project_point(axis[1],view,scene["size"]),"basis":"upper-contour-contact-with-skin"}]
        if len(pixels):
            ys,xs=np.unravel_index(pixels,(height,width))
            p["bounds"]=[*project_point([xs.min(),ys.min()],view,scene["size"]),*project_point([xs.max()+1,ys.max()+1],view,scene["size"])]
        if label and label.endswith(("_arm","_leg")):
            side=label.split("_")[0];links=("shoulder","wrist") if label.endswith("_arm") else ("hip","ankle")
            a,b=(joints.get(side+"_"+k) for k in links)
            if a is not None and b is not None:p["axis"]={"root":project_point(a,view,scene["size"]),"tip":project_point(b,view,scene["size"]),"basis":"estimated-anatomy"}
        parts.append(p)
    return parts

def evidence(project,rgb,codes,ids,scene,arrays,method):
    view=project["view"];space=lambda xy:project_point(xy,view,scene["size"])
    parts=candidate_records(codes,ids,arrays[2],arrays[3],scene,view,method,arrays[1],rgb)
    joints=[{**j,"xy":space(j["xy"]) if j["xy"] is not None else None} for j in scene["pose"]["joints"]]
    orders=[]
    for j in scene["junctions"]:
        orders.append({**j,"at":space(j["at"]),"sourceRadiiPx":j.get("radii",[]),"pose":"observed-rest","unitOfRadii":"analysis-px"})
    hair=contours_for_report(scene,view)
    connections=bind_hair_evidence(hair,parts,codes,ids,view) if method=="material-consensus" else []
    return {"schema":1,"sourceHash":project["source"]["sha256"],"sourceRevision":project["revision"],"space":"svg-rest-user",
            "method":"rgb-parser-plus-visible-svg-id-pass/"+method,"reference":{"pixelSize":scene["size"],"view":view,"portraitExpert":scene["portrait_expert"],"rgbSha256":hashlib.sha256(rgb.tobytes()).hexdigest()},
            "parts":parts,"joints":joints,"occlusion":orders,"connections":connections,"hairTracks":hair,
            "assumptions":["unknown parts require local confirmation","hidden hair bridges are hypotheses","rest junctions are local observations; other poses require replay"]}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input",type=Path);parser.add_argument("output",type=Path)
    parser.add_argument("--project",type=Path,help="另存带候选和历史的工程")
    parser.add_argument("--general",action="store_true",help="仅使用全身解析和姿态权重")
    parser.add_argument("--offline",action="store_true",help="使用本地校验过的解析与姿态权重，SVG 观察仅使用工程内资源")
    parser.add_argument("--max-side",type=int,default=640)
    parser.add_argument("--method",choices=["fine-only","material-consensus"],default="material-consensus")
    parser.add_argument("--baseline",type=Path,help="同次推理另存 fine-only 对照")
    parser.add_argument("--proof",type=Path);parser.add_argument("--raster",action="store_true")
    parser.add_argument("--hair-mode",choices=PAIRING_MODES,default=PAIRING_MODES[0])
    args=parser.parse_args()
    if not 64<=args.max_side<=4096:parser.error("分析边长需在 64–4096 范围")
    portrait=(CACHE/"portrait.onnx").is_file() and not args.general
    if args.raster:
        from vision_vectorize import vectorize
        rgb=load_rgb(args.input);h,w=rgb.shape[:2]
        if max(h,w)>args.max_side:
            rgb=np.asarray(Image.fromarray(rgb).resize(tuple(max(1,round(d*args.max_side/max(w,h))) for d in (w,h)),Image.Resampling.LANCZOS))
        scene,arrays=analyze(rgb,Models(portrait=portrait,depth=False,offline=args.offline),args.hair_mode)
        m,codes,table=vectorize(args.input,rgb,arrays[2],arrays[1])
    else:
        m=json.loads(args.input.read_text(encoding="utf8"))
        models=Models(portrait=portrait,depth=False,offline=args.offline)
        rgb,codes,table=grab(args.input,m["view"],args.max_side,offline=args.offline)
        scene,arrays=analyze(rgb,models,args.hair_mode)
    digest=json.loads(subprocess.check_output(["node",str(HERE/"cli.mjs"),"fingerprint","-"],input=json.dumps(m,ensure_ascii=False).encode("utf8")))["sha256"]
    struct=evidence(m,rgb,codes,table,scene,arrays,args.method)
    struct["sourceFingerprint"]=digest
    if args.baseline:args.baseline.write_text(json.dumps({**evidence(m,rgb,codes,table,scene,arrays,"fine-only"),"sourceFingerprint":digest},ensure_ascii=False,separators=(",",":")),encoding="utf8")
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
