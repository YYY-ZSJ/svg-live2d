"""Re-score a pre-registered independent case using the frozen initial software and visible-point reference."""
import argparse
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path
from verify_vision_general import HERE,run_case
from import_svg import import_project
from verify_structure import visible_scores,write
from vision_capture import grab


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def expert_comparison(svg,ref):
    model=import_project(svg);results={}
    with tempfile.TemporaryDirectory() as tmp:
        project=Path(tmp)/'project.json';candidate=Path(tmp)/'candidate.json';write(project,model)
        _,codes,ids=grab(project,model['view'],max(ref['rasterSize']))
        for key,options in [('general',['--general']),('default',[])]:
            subprocess.run(['node',str(HERE/'cli.mjs'),'analyze',str(project),str(candidate),*options],check=True,stdout=subprocess.DEVNULL)
            s=json.loads(candidate.read_text('utf8'));scores=visible_scores(s,codes,ids,ref)
            good,unknown=scores['correct'],scores['abstained']
            results[key]={'correct':good,'wrong':scores['pointCount']-good-unknown,'abstained':unknown,
                          'expert':s['reference']['portraitExpert'],'sourceHash':model['source']['sha256'],
                          'jointsWithPosition':sum(j['xy'] is not None for j in s['joints'])}
    return results


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("output",type=Path)
    parser.add_argument("--case",type=Path,default=HERE/"examples/holdout/third")
    parser.add_argument("--compare-current",action="store_true",help="另测后继算法，并记录与初测的代码差异")
    parser.add_argument("--compare-general",action="store_true",help="额外比较当前缓存配置与禁用头像专家的结果")
    args=parser.parse_args();case=args.case;reg=json.loads((case/"freeze.json").read_text("utf8"))
    svg=case/reg["original"];ref=case/"reference.json"
    assert digest(svg)==reg["originalSha256"] and digest(ref)==reg["referenceSha256"]
    changed=[name for name,original in reg["algorithmSha256"].items() if digest(HERE/name)!=original]
    if changed and not args.compare_current:raise ValueError("识别器与预登记版本不同 "+str(changed))
    out=args.output;out.mkdir(parents=True,exist_ok=True)
    r=run_case(svg,ref,out);r["changedAlgorithmFiles"]=changed
    r["frozenReference"]=reg["referenceSha256"];r["author"]=reg["author"]
    for method in r["methods"].values():assert method["pointCount"]==reg["scoredPoints"]
    (out/"score.json").write_text(json.dumps(r,ensure_ascii=False,indent=2)+"\n",encoding="utf8",newline="\n")
    if args.compare_general:
        ablation=expert_comparison(svg,json.loads(ref.read_text('utf8')))
        (out/"expert-ablation.json").write_text(json.dumps(ablation,indent=2)+"\n",encoding="utf8",newline="\n")
    print({k:{field:m[field] for field in ("pointCount","correct","wrong","abstained")} for k,m in r["methods"].items()})


if __name__=="__main__":main()
