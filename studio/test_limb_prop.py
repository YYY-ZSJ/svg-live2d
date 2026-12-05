"""Score the registered joint-held weight on exactly the same full-source observation in both conditions."""
import argparse
import hashlib
import json
import tempfile
from pathlib import Path

from import_svg import import_project
from limb_ownership import Models,analyze,fingerprint,grab,observations
from test_limb_transfer import BASE,public_scores
from verify_structure import write


def run(out):
    root=BASE/"prop";ref=json.loads((root/"protocol.json").read_bytes());src=root/ref["file"]
    assert hashlib.sha256(src.read_bytes()).hexdigest()==ref["sha256"]
    m=import_project(src);out.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory() as t:
        project=Path(t)/"source.json";write(project,m)
        rgb,codes,ids=grab(project,m["view"],512,offline=True);sha=fingerprint(project)
    scene,arrays=analyze(rgb,Models(portrait=False,depth=False,offline=True));result={}
    for name,terminals in (("jointMaterial",False),("terminalSurface",True)):
        obs=observations(m,rgb,codes,ids,scene,arrays,[xy for xy,_ in ref["points"]],terminals=terminals)
        obs["sourceFingerprint"]=sha
        result[name]=public_scores(ref,obs,.1*m["view"][2])
        write(out/(name+".json"),obs)
    write(out/"scores.json",result);return result


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("output",type=Path);scores=run(p.parse_args().output)
    for m,rows in scores.items():
        print(m,rows["local"]["selected"]["locatedInstance"],{k:v["candidate"] for k,v in rows["unsafe"].items() if v["candidate"]})
