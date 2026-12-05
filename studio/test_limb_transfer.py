"""Replay the fixed, unseen cartwheel and optionally score existing contact points on the private full-body drawing."""
import argparse
import hashlib
import itertools
import json
import math
import tempfile
from pathlib import Path

from import_svg import import_project
from limb_ownership import measure
from test_limb_ownership import BASE, METHODS, tally
from verify_structure import write

REG=json.loads((BASE/"transfer/protocol.json").read_bytes())


def spatial_names(reference,observed,max_error=3.6):
    assigned={}
    for kind in ("upper-arm","forearm","thigh","shin"):
        refs=[k for k in reference if k.split("-",1)[1]==kind]
        keys=[k for k in observed if k.split("-",1)[1]==kind]
        def endpoint_errors(key,ref):
            a=observed[key]
            return [math.dist(a[part],xy) for part,xy in zip(("root","tip"),reference[ref])]
        if not keys:continue
        best=min(itertools.permutations(refs,len(keys)),key=lambda items:sum(sum(endpoint_errors(k,r)) for k,r in zip(keys,items)))
        for key,ref in zip(keys,best):
            error=endpoint_errors(key,ref)
            assigned[key]={"instance":ref if max(error)<=max_error else "unlocalized","error":error}
    return assigned


def public(out,terminals=False):
    ref=REG["public"];source=BASE/"transfer/1f938.svg"
    assert hashlib.sha256(source.read_bytes()).hexdigest()==ref["sha256"]
    with tempfile.TemporaryDirectory() as t:
        f=Path(t)/"project.json";write(f,import_project(source));r=measure(f,512,[p for p,_ in ref["points"]],terminals=terminals)
    scores=public_scores(ref,r,3.6)
    write(out/"cartwheel-inference.json",r);write(out/"cartwheel-scores.json",scores)
    return scores


def public_scores(ref,r,max_error):
    by={p["target"]:p for p in r["parts"]}; mapping=spatial_names(ref["axes"],r["axes"],max_error)
    rows={"local":[(truth,obs) for (_,truth),obs in zip(ref["points"],r["local"])],
          "whole":[(truth,by[target]) for target,truth in ref["whole"].items()]}
    scores={}
    for group,items in rows.items():
        scores[group]={}
        for method in METHODS:
            guesses=[(obs[method],truth) for truth,obs in items]
            scores[group][method]={
                "segmentType":tally([(g.split("-",1)[1] if g else None,t.split("-",1)[1]) for g,t in guesses]),
                "locatedInstance":tally([(mapping[g]["instance"] if g else None,t) for g,t in guesses])}
    scores["unsafe"]={k:{"candidate":by[k]["selected"],"ground":why} for k,why in ref["unsafe"].items()}
    scores["jointsFromRgb"]=sum(j["xy"] is not None for j in r["joints"]);scores["referenceAxesScoringOnly"]=mapping
    return scores


def private(path,out,terminals=False):
    ref=json.loads((BASE.parent/"contact-evidence/protocol.json").read_bytes())
    if hashlib.sha256(path.read_bytes()).hexdigest()!=ref["privateSource"]["sha256"]:raise ValueError("全幅原作与既有登记不符")
    model=import_project(path);rows=[(target,p,"back-knee") for target,pts in ref["wraps"].items() for p in pts]
    rows.extend((target,xy,role) for (target,xy),role in zip(ref["heldOutChecks"]["private"].items(),("front-shin","raised-forearm")))
    parent={}
    def visit(node,ancestor=()):
        if not isinstance(node,list):return
        id_=node[1].get("id")
        if id_:
            ancestor=(*ancestor,id_);parent[id_]=ancestor
        for child in node[2:]:visit(child,ancestor)
    visit(model["source"]["svg"])
    with tempfile.TemporaryDirectory() as t:
        f=Path(t)/"source.json";write(f,model);inferred=measure(f,512,[xy for _,xy,_ in rows],terminals=terminals)
    details=[]
    for (target,_,role),p in zip(rows,inferred["local"]):
        belongs=target in parent.get(p["target"],())
        details.append({"expectedOwner":role,"observedOnTarget":belongs,"visiblePixels":p["visiblePixels"],
                        "status":p["status"],**{m:p[m] for m in METHODS}})
    visible=[r for r in details if r["observedOnTarget"]]
    def group(segment):
        if segment is None:return None
        return "leg" if segment.endswith(("shin","thigh")) else "arm"
    by={m:tally([(group(r[m]),"arm" if r["expectedOwner"]=="raised-forearm" else "leg") for r in visible]) for m in METHODS}
    checks={}
    for m in METHODS:
        back=[r[m] for r in visible if r["expectedOwner"]=="back-knee"]
        front=[r[m] for r in visible if r["expectedOwner"]=="front-shin"]
        def side(n):return n.split("-",1)[0] if group(n)=="leg" else None
        votes=[side(n) for n in back]
        checks[m]={"eligibleBackKneePoints":len(back),"backKneeLegVotes":votes,
                   "allSameSide":len(set(votes))==1 and None not in votes if votes else None,
                   "frontVersusBack":(side(front[0])!=votes[0]) if len(set(votes))==1 and votes[0] is not None and front and side(front[0]) else None}
    scores={"sourceSha256":ref["privateSource"]["sha256"],"method":inferred["method"],"rigBonesSupplied":0,
            "sourceLabelsUsedForInference":0,"points":details,"actuallyVisibleOnExpectedDrawing":len(visible),
            "broadArmLegOnly":by,"checks":checks,"responseJoints":sum(j["xy"] is not None for j in inferred["joints"])}
    write(out/"private-anonymous.json",scores)
    return scores


if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument("output",type=Path);ap.add_argument("--private-source",type=Path)
    ap.add_argument("--terminals",action="store_true");a=ap.parse_args();out=a.output;out.mkdir(parents=True,exist_ok=True)
    print(json.dumps(public(out,a.terminals)["whole"]))
    if a.private_source:print(json.dumps(private(a.private_source,out,a.terminals)["broadArmLegOnly"]))
