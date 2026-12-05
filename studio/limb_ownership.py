"""Measure visible limb attachment candidates from a current Studio project and verified local RGB models."""
import argparse
import hashlib
import json
import subprocess
from functools import partial
from pathlib import Path

import numpy as np

from limb_votes import fields, plurality, summarize
from limb_terminal import terminal_support
from limb_span import METHOD as SPAN_METHOD,attach_material_frames,span_votes
from limb_overlap import METHOD as OVERLAP_METHOD,check_overlap
from vision_structure import HERE, Models, PARTS, analyze, grab, project_point

METHOD = "visible-limb-rgb-pose/2"

def fingerprint(path):
    return json.loads(subprocess.check_output(["node",str(HERE/"cli.mjs"),"fingerprint",str(path)]))["sha256"]


def observations(project, rgb, codes, table, scene, arrays, queries=(), joint_override=None, *, terminals=False,reviews=(),local_span=False,underpaint=None):
    height, width = codes.shape
    size, view = [width,height], project["view"]
    capture_to_svg = lambda point: project_point(point, view, size)
    svg_to_capture = lambda point: [(point[i]-view[i])*size[i]/view[i+2] for i in (0,1)]
    joints = scene["pose"]["joints"]
    if reviews:
        by_name={r["name"]:r for r in reviews}
        joints=[{**j,"xy":svg_to_capture(by_name[j["name"]]["xy"]),"support":"local-confirmation",
                 "modelXY":capture_to_svg(j["xy"]) if j["xy"] is not None else None,
                 "modelSupport":j["support"]} if j["name"] in by_name else j for j in joints]
    if joint_override is not None:
        if reviews:raise ValueError("完整参考关节与局部确认条件应分别运行")
        joints = [{"name":key,"xy":svg_to_capture(xy),"support":"reviewed-reference","response":1.}
                  for key,xy in joint_override.items()]
    _,material,fine,uncertain,*_ = arrays
    names, axes, best, nearest, parser, material_ok, terminal = fields(joints,material,fine,uncertain,PARTS,terminals=terminals)
    semantic_material=(np.isin(material,(1,2)) & ~np.isin(fine,[PARTS.index(k) for k in
                       ("face","hair","background","bag","hat","sunglasses")])) if terminal is not None or local_span else None
    axis_svg = {key:{**axis,"root":capture_to_svg(axis["root"]),"tip":capture_to_svg(axis["tip"])}
                for key,axis in axes.items()}
    parts = {}
    def record(target, ids, votes):
        pixels = len(ids)
        choice, rank, reason = summarize(votes.ravel()[ids], names)
        m = np.bincount(material.ravel()[ids][material_ok.ravel()[ids]], minlength=4)
        kind = ("skin" if m[1]>m[2] else "clothing") if pixels and max(m[1:3]) >= .65*pixels else "unknown"
        return {"target":target, "visiblePixels":pixels, "kind":kind, "selected":choice, "status":reason,
                "candidates":rank,"supportedMaterialPixels":int(m[1]+m[2]),
                "nearestPose":plurality(nearest.ravel()[ids],names),
                "fineParserPose":plurality(parser.ravel()[ids],names)}
    flat=codes.ravel()
    sort=np.argsort(flat,kind="stable"); values=flat[sort]
    for ids in np.split(sort,np.flatnonzero(np.diff(values))+1):
        if len(ids) and int(flat[ids[0]]) in table:
            target=table[int(flat[ids[0]])]
            extra=terminal_support(ids,terminal,best,material_ok,semantic_material) if terminal is not None else None
            if extra:
                new_pixels,segment,support=extra;best.ravel()[new_pixels]=segment
            parts[target]=record(target,ids,best)
            if extra:parts[target]["terminalEvidence"]={**support,"segment":names[segment]}
    local_votes=best
    if local_span and queries:
        extra,proofs=span_votes(codes,table,names,axes,best,material_ok,semantic_material)
        local_votes=np.where(extra>=0,extra,best)
    local=[];sample_ids=[]
    for xy in queries:
        px,py=svg_to_capture(xy)
        if not (0<=px<=width and 0<=py<=height):
            raise ValueError("局部点在登记的原画画幅外")
        x,y=min(width-1,round(px)),min(height-1,round(py))
        code=int(codes[y,x])
        radius=max(1,round(.007*np.hypot(width,height)))
        left,top=max(0,x-radius),max(0,y-radius)
        region=codes[top:y+radius+1,left:x+radius+1]
        yy,xx=np.where(region==code); in_disc=(xx+left-x)**2+(yy+top-y)**2<=radius**2
        ids=(yy[in_disc]+top)*width + xx[in_disc]+left if code in table else np.array([],int)
        row={"xy":xy,**record(table.get(code),ids,local_votes)}
        if local_span and row["selected"] is not None:
            seg=names.index(row["selected"])
            added=int((extra.ravel()[ids]==seg).sum())
            if added:row["spanEvidence"]={**proofs[(code,seg)],"segment":names[seg],"localAdded":added}
        local.append(row)
        if underpaint is not None:sample_ids.append(ids)
    if underpaint is not None:
        underpaint(parts,local,sample_ids,codes,table,names,best,local_votes)
    source="reviewed-reference" if joint_override is not None else "rgb-rtmpose-with-local-review" if reviews else "rgb-rtmpose"
    return {"method":"visible-limb-rgb-pose/3" if terminals else METHOD, "space":"svg-rest-user", "jointSource":source,
            **({"jointReviews":list(reviews)} if reviews else {}),
            **({"localMethod":SPAN_METHOD} if local_span else {}),
            **({"overlapMethod":OVERLAP_METHOD} if underpaint is not None else {}),
            "pixelSize":size,"rgbSha256":hashlib.sha256(rgb.tobytes()).hexdigest(),
            "joints":[{**j,"xy":capture_to_svg(j["xy"]) if j["xy"] is not None else None} for j in joints],
            "axes":axis_svg,"parts":list(parts.values()),"local":local}


def measure(path, long_side=512, queries=(), *, offline=True, terminals=False,local_span=False,visible_overlap=False):
    project=json.loads(path.read_bytes())
    rgb,codes,table=grab(path,project["view"],long_side,offline=True)
    scene,arrays=analyze(rgb,Models(portrait=False,depth=False,offline=offline))
    source=fingerprint(path)
    reviews=[r for r in (project.get("structure") or {}).get("limbJointReview",[]) if r["sourceFingerprint"]==source]
    underpaint=partial(check_overlap,path,project,long_side) if visible_overlap else None
    out=observations(project,rgb,codes,table,scene,arrays,queries,terminals=terminals,reviews=reviews,local_span=local_span,underpaint=underpaint)
    if local_span or visible_overlap:attach_material_frames(path,project,long_side,out["local"])
    out["sourceFingerprint"]=source
    return out


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project",type=Path); parser.add_argument("output",type=Path)
    parser.add_argument("--points",type=Path,help="原画 SVG 用户坐标 [[x,y],…]，单独保留局部观察")
    parser.add_argument("--max-side",type=int,default=512)
    parser.add_argument("--terminals",action="store_true",help="以整片可见材料和唯一远端关节复核袖口、手或鞋")
    parser.add_argument("--local-span",action="store_true",help="复核所测局部的两关节间可见连通绘片")
    parser.add_argument("--visible-overlap",action="store_true",help="去掉相争的前景绘片，核对真实可显露后件的属侧")
    parser.add_argument("--allow-model-download",action="store_true",help="按既有权重清单下载并核验")
    args=parser.parse_args()
    if not 64<=args.max_side<=2048:parser.error("长边范围 64–2048")
    if args.project.resolve()==args.output.resolve():parser.error("观测应与工程分开保存")
    queries=json.loads(args.points.read_bytes()) if args.points else []
    value=measure(args.project,args.max_side,queries,offline=not args.allow_model_download,terminals=args.terminals,
                  local_span=args.local_span,visible_overlap=args.visible_overlap)
    args.output.write_text(json.dumps(value,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    print(f"可见绘片 {len(value['parts'])}，可局部确认的整件候选 {sum(p['selected'] is not None for p in value['parts'])}")


if __name__=="__main__":
    main()
