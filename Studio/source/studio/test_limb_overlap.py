"""Compare real SVG underpaint with identical local limb candidates on the registered drawings."""
import argparse
import hashlib
import json
import tempfile
from functools import partial
from pathlib import Path

from import_svg import import_project
from limb_overlap import check_overlap
from limb_ownership import Models,analyze,fingerprint,grab,observations
from limb_span import attach_material_frames
from test_limb_ownership import BASE
from test_limb_span import score,sources
from verify_structure import write


def run(out):
    out.mkdir(exist_ok=True,parents=True);models=Models(portrait=False,depth=False,offline=True)
    independent=json.loads((BASE/"handball/protocol.json").read_bytes());summary={}
    cases=[*sources(),("handball",BASE/"handball"/independent["file"],independent)]
    with tempfile.TemporaryDirectory() as t:
        for tag,src,ref in cases:
            assert hashlib.sha256(src.read_bytes()).hexdigest()==ref["sha256"]
            m=import_project(src);file=Path(t)/(tag+".json");write(file,m);fp=fingerprint(file)
            rgb,codes,ids=grab(file,m["view"],512,offline=True);scene,arrays=analyze(rgb,models)
            source_args=m,rgb,codes,ids,scene,arrays,[xy for xy,_ in ref["points"]]
            conditions={tag:[]}
            if tag=="lotus":
                saved=json.loads((BASE/"joint-review/lotus-two-joints.svgrig.json").read_bytes())
                conditions["lotusTwoJoints"]=saved["structure"]["limbJointReview"]
            for name,reviews in conditions.items():
                old=observations(*source_args,terminals=True,reviews=reviews,local_span=True)
                new=observations(*source_args,terminals=True,reviews=reviews,local_span=True,underpaint=partial(check_overlap,file,m,512))
                v=score(m,codes,ids,ref,new,old)
                changes=[]
                for a,b,(_,truth) in zip(old["local"],new["local"],ref["points"]):
                    if "overlapEvidence" in b:
                        changes.append({"xy":b["xy"],"target":b["target"],"ground":truth,"before":a["selected"],"after":b["selected"],"evidence":b["overlapEvidence"]})
                summary[name]={k:v[k] for k in ("local","whole","unsafeWholeReleased","unsafeTotal","newWholeDecisions","authorJointCount")}
                summary[name]["changes"]=changes
                if name=="handball":
                    assert [c["xy"] for c in changes]==[[17.5,19.2]]
                    assert changes[0]["evidence"]["revealedPixels"]==81 and changes[0]["evidence"]["behind"]=="native-path-3"
                    new["sourceFingerprint"]=fp;attach_material_frames(file,m,512,new["local"]);write(out/"inference.json",new)
    write(out/"scores.json",summary)
    for k,v in summary.items():print(k,v["local"],"changed",len(v["changes"]))


if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument("output",type=Path);run(ap.parse_args().output)
