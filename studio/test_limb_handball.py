"""Replay the independently registered Fluent handball drawing under the frozen connected-paint rule."""
import argparse
import hashlib
import json
import tempfile
from pathlib import Path

import numpy as np

from import_svg import import_project
from limb_ownership import Models,analyze,fingerprint,grab,observations
from test_limb_span import score
from test_limb_ownership import BASE,tally
from test_limb_transfer import spatial_names
from verify_structure import write


def run(out):
    base=BASE/"handball";ref=json.loads((base/"protocol.json").read_bytes());src=base/ref["file"]
    assert hashlib.sha256(src.read_bytes()).hexdigest()==ref["sha256"];out.mkdir(parents=True,exist_ok=True)
    m=import_project(src)
    with tempfile.TemporaryDirectory() as t:
        file=Path(t)/"source.json";write(file,m);rgb,codes,table=grab(file,m["view"],512,offline=True);fp=fingerprint(file)
    scene,arrays=analyze(rgb,Models(portrait=False,depth=False,offline=True))
    args=m,rgb,codes,table,scene,arrays,[xy for xy,_ in ref["points"]]
    old=observations(*args,terminals=True)
    new=observations(*args,terminals=True,local_span=True);new["sourceFingerprint"]=fp
    result=score(m,codes,table,ref,new,old)
    mapping=spatial_names(ref["axes"],new["axes"],.1*m["view"][2]);parts={p["target"]:p for p in new["parts"]}
    def outcome(guess):return mapping[guess]["instance"] if guess else None
    result["otherBaselines"]={k:{
        "local":tally([(outcome(p[k]),truth) for p,(_,truth) in zip(new["local"],ref["points"])]),
        "whole":tally([(outcome(parts[id_][k]),truth) for id_,truth in ref["whole"].items()])} for k in ("nearestPose","fineParserPose")}
    result["localizedAxes"]=mapping;result["modelJoints"]=sum(j["xy"] is not None for j in new["joints"])
    result["emptyVisibleProbes"]=sum(not p["visiblePixels"] for p in new["local"]);result["rgbSha256"]=new["rgbSha256"]
    result["visibleInstanceIds"]=len(np.unique(codes))-int((codes==0).any())
    write(out/"inference.json",new);write(out/"scores.json",result)
    print(json.dumps({k:result[k] for k in ("modelJoints","local","whole","unsafeWholeReleased","otherBaselines")},ensure_ascii=False))


if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument("output",type=Path);run(ap.parse_args().output)
