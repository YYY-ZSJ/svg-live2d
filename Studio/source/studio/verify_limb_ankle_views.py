"""Observe both ankle hypotheses under nine crops of the registered crossed-leg source."""
import argparse
import hashlib
import json
import tempfile
from pathlib import Path

import numpy as np

from import_svg import import_project
from limb_ownership import Models,analyze,grab,project_point
from models import JOINTS,SCORE_FLOOR,rotate_points
from test_limb_ownership import BASE
from verify_structure import write


VIEWS=((0,1,False),(0,1,True),(0,.90,False),(0,1.12,False),(.15,1,False),
       (.15,1,True),(.30,1,False),(.30,1,True),(.40,1,False))
ANKLES=("left_ankle","right_ankle")


def sample(models,rgb,pose,view,trim,zoom,flip):
    turns=pose["ccw_degrees"]//90
    upright=rotate_points(np.asarray(pose["input_box"]).reshape(2,2),turns,rgb.shape)
    lo,hi=upright.min(axis=0),upright.max(axis=0)
    lo[1]+=trim*(hi[1]-lo[1])
    center=(lo+hi)/2;span=(hi-lo)*zoom/2
    corners=rotate_points(np.stack([center-span,center+span]),-turns,np.rot90(rgb,turns).shape)
    box=np.r_[corners.min(axis=0),corners.max(axis=0)]
    if flip:
        box[[0,2]]=rgb.shape[1]-1-box[[2,0]]
    xy,scores=models.pose_at(np.fliplr(rgb) if flip else rgb,box,(-turns)%4 if flip else turns)
    result={}
    for name,at in zip(ANKLES,reversed(ANKLES) if flip else ANKLES):
        i=JOINTS.index(at);p=xy[i].copy()
        if flip:p[0]=rgb.shape[1]-1-p[0]
        result[name]={"xy":project_point(p,view,rgb.shape[:2][::-1]),"score":round(float(scores[i]),6)}
    return {"upperTrim":trim,"boxZoom":zoom,"mirror":flip,"ankles":result}


def run(out):
    ref=json.loads((BASE/"reference.json").read_bytes())["cases"]["lotus"]
    src=BASE/ref["file"];assert hashlib.sha256(src.read_bytes()).hexdigest()==ref["sha256"]
    project=import_project(src)
    with tempfile.TemporaryDirectory() as tmp:
        file=Path(tmp)/"source.json";write(file,project)
        rgb,_,_=grab(file,project["view"],512,offline=True)
    models=Models(portrait=False,depth=False,offline=True)
    scene,_=analyze(rgb,models)
    rows=[sample(models,rgb,scene["pose"],project["view"],*v) for v in VIEWS]
    out.parent.mkdir(parents=True,exist_ok=True)
    write(out,{"sourceSha256":ref["sha256"],"rgbSha256":hashlib.sha256(rgb.tobytes()).hexdigest(),
               "threshold":SCORE_FLOOR,"reference":{k:ref["joints"][k] for k in ANKLES},"views":rows})
    for name in ANKLES:
        scores=[r["ankles"][name]["score"] for r in rows]
        print(f"{name}: {min(scores):.3f}–{max(scores):.3f}，{sum(s>=SCORE_FLOOR for s in scores)}/{len(scores)} 达门槛")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("output",type=Path)
    run(parser.parse_args().output)
