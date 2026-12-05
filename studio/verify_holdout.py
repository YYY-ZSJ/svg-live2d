"""Re-score a pre-registered independent case using the frozen initial software and visible-point reference."""
import argparse
import hashlib
import json
from pathlib import Path
from verify_vision_general import HERE,run_case


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("output",type=Path)
    parser.add_argument("--case",type=Path,default=HERE/"examples/holdout/third")
    parser.add_argument("--compare-current",action="store_true",help="另测后继算法，并记录与初测的代码差异")
    args=parser.parse_args();case=args.case;reg=json.loads((case/"freeze.json").read_text("utf8"))
    svg=case/reg["original"];ref=case/"reference.json"
    assert digest(svg)==reg["originalSha256"] and digest(ref)==reg["referenceSha256"]
    changed=[name for name,original in reg["algorithmSha256"].items() if digest(HERE/name)!=original]
    if changed and not args.compare_current:raise ValueError("识别器与预登记版本不同 "+str(changed))
    out=args.output;out.mkdir(parents=True,exist_ok=True)
    r=run_case(svg,ref,out);r["changedAlgorithmFiles"]=changed
    r["frozenReference"]=reg["referenceSha256"];r["author"]=reg["author"]
    for method in r["methods"].values():assert method["pointCount"]==reg["scoredPoints"]
    (out/"score.json").write_text(json.dumps(r,ensure_ascii=False,indent=2),encoding="utf8")
    print({k:{field:m[field] for field in ("pointCount","correct","wrong","abstained")} for k,m in r["methods"].items()})


if __name__=="__main__":main()
