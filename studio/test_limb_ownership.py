"""Replay the registered two drawings, with geometry-only, parsing, reviewed-pose and four-paint controls."""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw

from import_svg import import_project
from limb_ownership import HERE, Models, analyze, grab, observations
from verify_structure import write

BASE = HERE/"examples/limb-ownership"
METHODS = ("nearestPose","fineParserPose","selected")


def tally(rows):
    return {"n":len(rows),"correct":sum(guess==truth for guess,truth in rows),
            "wrong":sum(guess is not None and guess!=truth for guess,truth in rows),
            "abstained":sum(guess is None for guess,_ in rows)}


def rollup(rows):
    return {method:tally([(r[method],r["truth"]) for r in rows]) for method in
            (*METHODS,"sourceLabel","reviewedPose","reviewedFour")}


def observed_labels(node, result):
    if not isinstance(node,list):return
    _, attrs, *children=node
    tags = " ".join([attrs.get("id",""),attrs.get("inkscape:label",""),attrs.get("aria-label","")]).lower()
    for side in ("left","right"):
        for part in ("upper-arm","forearm","thigh","shin"):
            if side in tags and part in tags:result[attrs["id"]]=side+"-"+part
    for child in children:observed_labels(child,result)


def score(expected, measured, reviewed, choices, labels):
    target=measured["target"]
    return {"target":target,"truth":expected,**{m:measured[m] for m in METHODS},
            "reviewedPose":reviewed["selected"],"sourceLabel":labels.get(target),
            "reviewedFour":choices.get(target,measured["selected"]),"directReview":target in choices}


def evaluate(out,terminals=False):
    registry=json.loads((BASE/"reference.json").read_bytes())
    models=Models(portrait=False,depth=False,offline=True)
    combined={"local":[],"whole":[]}; summary={}
    for name,ref in registry["cases"].items():
        root=out/name;root.mkdir(parents=True)
        src=BASE/ref["file"]
        assert hashlib.sha256(src.read_bytes()).hexdigest()==ref["sha256"]
        m=import_project(src);f=root/"source.svgrig.json";write(f,m)
        rgb,codes,table=grab(f,m["view"],512,offline=True)
        scene,arrays=analyze(rgb,models)
        queries=[xy for xy,_ in ref["points"]]+ref.get("ambiguousPoints",[])
        obs=observations(m,rgb,codes,table,scene,arrays,queries,terminals=terminals)
        obs["sourceFingerprint"]=json.loads(subprocess.check_output(["node",str(HERE/"cli.mjs"),"fingerprint",str(f)]))["sha256"]
        oracle=observations(m,rgb,codes,table,scene,arrays,queries,ref["joints"],terminals=terminals)
        write(root/"inference.json",obs)
        by={r["target"]:r for r in obs["parts"]}; known={r["target"]:r for r in oracle["parts"]}
        labels={}; observed_labels(m["source"]["svg"],labels)
        choices={key:ref["whole"][key] for key in ref["reviewOrder"]}
        local=[{"xy":xy,**score(truth,a,b,choices,labels)}
               for (xy,truth),a,b in zip(ref["points"],obs["local"],oracle["local"])]
        whole=[score(truth,by[key],known[key],choices,labels) for key,truth in ref["whole"].items()]
        details={"local":local,"whole":whole,"unsafe":[{"target":key,"reason":why,"prediction":by[key]["selected"],
                 "status":by[key]["status"]} for key,why in ref["unsafeRigid"].items()],
                 "ambiguousPoints":obs["local"][len(local):],"validModelJoints":sum(j["xy"] is not None for j in obs["joints"]),
                 "availableSegmentAxes":list(obs["axes"]),"reviewedJointControls":len(ref["joints"]),
                 "reviewedSources":list(choices),"recognizedOriginalLimbNames":len(labels),"rigBonesGiven":len(m["rig"].get("bones",[]))}
        write(root/"results.json",details)
        art=Image.fromarray(rgb);d=ImageDraw.Draw(art)
        for row in local:
            x,y=[v*4 for v in row["xy"]]
            color="#178448" if row["selected"]==row["truth"] else "#a81e2a" if row["selected"] else "#535d71"
            d.ellipse((x-5,y-5,x+5,y+5),fill=color,outline="white",width=2)
        art.save(root/"locations.png")
        for key in combined:combined[key].extend(details[key])
        summary[name]={key:rollup(details[key]) for key in combined}
        summary[name]["unsafeReleased"]=sum(r["prediction"] is not None for r in details["unsafe"])
        summary[name]["unsafeTotal"]=len(details["unsafe"])
    summary["combined"]={key:{"all":rollup(rows),"afterExcludingFourSourcePaints":rollup([r for r in rows if not r["directReview"]])}
                         for key,rows in combined.items()}
    write(out/"summary.json",summary)
    print(json.dumps(summary["combined"],ensure_ascii=False))


if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument("output",type=Path);ap.add_argument("--terminals",action="store_true")
    args=ap.parse_args();evaluate(args.output,args.terminals)
