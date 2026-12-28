"""Compare the frozen fine-label and material-consensus variants on identical artwork and source IDs."""
import argparse
import collections
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw
from import_svg import import_project
from observe import HERE
from verify_structure import visible_scores, write
from vision_capture import grab


def run_case(svg,reference,out):
    ref=json.loads(reference.read_text("utf8"));m=import_project(svg)
    if ref.get("sourceSha256",m["source"]["sha256"])!=m["source"]["sha256"]:raise ValueError("封存输入指纹不符")
    with tempfile.TemporaryDirectory() as tmp:
        work=Path(tmp);src=work/"source.json";write(src,m)
        subprocess.run(["node",str(HERE/"cli.mjs"),"analyze",str(src),str(work/"consensus.json"),"--baseline",str(work/"baseline.json")],check=True)
        rgb,codes,table=grab(src,m["view"],max(ref["rasterSize"]))
        assert list(rgb.shape[1::-1])==ref["rasterSize"]
        report={};overlay=Image.fromarray(rgb)
        for key in ["baseline","consensus"]:
            struct=json.loads((work/(key+".json")).read_text("utf8"))
            assert struct["reference"]["rgbSha256"]==hashlib.sha256(rgb.tobytes()).hexdigest()
            scores=visible_scores(struct,codes,table,ref);rows=scores["points"]
            scores.update(wrong=len(rows)-scores["correct"]-scores["abstained"],countsByObject=dict(collections.Counter(p["kind"] for p in struct["parts"])),
                drawnObjects=len(table),junctions=dict(collections.Counter(e["status"] for e in struct["occlusion"])),
                hairBridges=len(struct["hairTracks"]["inferred"]),mappedHairLinks=len(struct["connections"]))
            report[key]=scores
        draw=ImageDraw.Draw(overlay)
        for r in report["consensus"]["points"]:
            x,y=r["xy"];color="#148046" if r["prediction"]==r["reference"] else "#cc463c" if r["prediction"]!="unknown" else "#d49213"
            draw.ellipse((x-4,y-4,x+4,y+4),outline="white",width=3);draw.ellipse((x-4,y-4,x+4,y+4),outline=color,width=2)
        overlay.save(out/(svg.stem+"-points.png"))
    return {"sourceSha256":m["source"]["sha256"],"reference":reference.name,"methods":report}

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("output",type=Path);args=parser.parse_args()
    out=args.output;out.mkdir(exist_ok=True,parents=True);cases=HERE/"examples"/"holdout"
    report={s:run_case(cases/s,cases/r,out) for s,r in [("Animegirl.svg","reference.json"),("Icecat_anime_girl.svg","icecat-reference.json")]}
    write(out/"material-comparison.json",report)
    print(json.dumps({s:{m:{k:c[k] for k in ["pointCount","correct","wrong","abstained"]} for m,c in row["methods"].items()} for s,row in report.items()}))

if __name__=="__main__":main()
