"""Rebuild three identical-range garment replays, measure rendered and visible ownership separately."""
import argparse
import collections
import io
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE, browser_for, open_page, pack, screenshot
from vision_capture import grab


def command(path, commands):
    subprocess.run(["node",str(HERE/"cli.mjs"),"apply",str(path),"-"],
        input=json.dumps({"op":"batch","commands":commands},ensure_ascii=False).encode("utf8"),check=True,stdout=subprocess.DEVNULL)


def write(path,data):
    path.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":")),encoding="utf8")


def visible_scores(struct,codes,idtable,ref):
    byid={p["id"]:p for p in struct["parts"]};rows=[]
    for expected,points in ref["samples"].items():
        for x,y in points:
            id_=idtable.get(int(codes[y,x]));p=byid.get(id_,{})
            pred=p.get("kind","unknown")
            rows.append({"xy":[x,y],"target":id_,"reference":expected,"prediction":pred})
    return {"pointCount":len(rows),"correct":sum(r["reference"]==r["prediction"] for r in rows),
            "abstained":sum(r["prediction"]=="unknown" for r in rows),"points":rows}


def setups(m,struct,ref,out):
    motion=ref["motion"];id_=motion["target"];params={"op":"param.set","id":"swing","value":{"min":-6,"max":6,"label":"裙摆","unit":"°"}}
    track={"op":"track","name":"swing","keys":[[0,0],[1,6],[2,0],[3,-6],[4,0]]}
    a=out/'A.svgrig.json';write(a,m)
    command(a,[params,{"op":"binding.set","kind":"bone","value":{"id":"base","members":[id_],"pivot":motion["pivot"],"roll":"swing"}},track])
    outputs=[a]
    # C selects the lowest visible clothing candidate from the RGB analysis. It does not receive the B object ID or pivot.
    clothing=[p for p in struct["parts"] if p["kind"]=="clothing" and p.get("bounds") and p["status"]=="candidate"]
    candidate=max(clothing,key=lambda p:(p["bounds"][1]+p["bounds"][3])/2)
    for scenario,target in [('B',id_),('C',candidate['id'])]:
        path=out/(scenario+'.svgrig.json');write(path,m);actions=[params,{"op":"structure.import","value":struct}]
        if scenario=='B':
            actions.append({"op":"structure.confirm","id":target,"note":"Codex 对原始矢量的局部判读；无画师隐藏面真值",
                "value":{"kind":"clothing","axis":{"root":motion["pivot"],"tip":motion["tip"],"basis":"local-visual-review"}}})
        command(path,[*actions,{"op":"structure.bind","id":target,"parameter":"swing"},track]);outputs.append(path)
    return outputs,candidate


def replay(paths,out,reference):
    frames={};metrics={};crop=reference["motion"]["bounds"]
    with sync_playwright() as api,browser_for(api) as browser:
        for path in paths:
            name=path.name[0];html=out/(name+'.html');pack(path,html);pg=open_page(browser,html,tuple(reference["rasterSize"]))
            times=[i/12 for i in range(49)];images=[];poses=[]
            for t in times:
                poses.append(pg.evaluate("(t)=>studio.seek(t).pose.swing",t))
                images.append(np.asarray(Image.open(io.BytesIO(screenshot(pg))).convert("RGB")))
            assert max(poses)==6 and min(poses)==-6 and np.array_equal(images[0],images[-1])
            frames[name]=images
            for i in [0,12,36]:Image.fromarray(images[i]).save(out/(name+'-'+str(i)+'.png'))
            metrics[name]={"framesCompared":len(images),"min":min(poses),"max":max(poses),"loopMaxRGB":int(np.abs(images[0].astype(int)-images[-1]).max()),
                "changedPixelsAtPositiveLimit":int(np.any(images[12]!=images[0],axis=2).sum())}
            pg.close()
    w,h=reference["rasterSize"];l,t,r,b=[int(v*n) for v,n in zip(crop,(w,h,w,h))]
    atlas=Image.new("RGB",((r-l)*3,(b-t+20)*3),"white");draw=ImageDraw.Draw(atlas)
    for row,name in enumerate("ABC"):
        for col,i in enumerate((36,0,12)):
            fragment=Image.fromarray(frames[name][i][t:b,l:r]);origin=(col*(r-l),row*(b-t+20))
            atlas.paste(fragment,origin);draw.text((origin[0]+4,origin[1]+b-t+2),f"{name}  {[-6,0,6][col]:+d} deg",fill="#181818")
    atlas.save(out/"A-B-C.png")
    ffmpeg=["ffmpeg","-loglevel","error","-y","-f","rawvideo","-pixel_format","rgb24","-video_size",f"{w*3}x{h}","-framerate","12","-i","-","-an","-c:v","libx264","-crf","17","-pix_fmt","yuv420p",str(out/"A-B-C.mp4")]
    with subprocess.Popen(ffmpeg,stdin=subprocess.PIPE) as proc:
        try:
            for i in range(48):proc.stdin.write(np.concatenate([frames[n][i] for n in "ABC"],axis=1).tobytes())
        finally:proc.stdin.close()
        if proc.wait():raise RuntimeError("ABC 回放编码失败")
    for a,b_ in [('A','B'),('B','C')]:
        diff=[np.abs(f[t:b,l:r].astype(int)-g[t:b,l:r].astype(int)) for f,g in zip(frames[a],frames[b_])]
        metrics[a+'-'+b_]={"maxChannel":int(max(d.max() for d in diff)),"peakPixelsGt2":int(max((d.max(axis=2)>2).sum() for d in diff)),"roi":[l,t,r,b]}
    return metrics


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("output",type=Path);p.add_argument("--analysis",type=Path);p.add_argument("--method",choices=["fine-only","material-consensus"],default="fine-only")
    p.add_argument("--save-auto",type=Path,help="另存与 C 回放完全相同的可编辑工程")
    args=p.parse_args();out=args.output;out.mkdir(parents=True,exist_ok=True)
    asset=HERE/'examples/holdout';m=import_project(asset/'Animegirl.svg');src=out/'source.svgrig.json';write(src,m)
    ref=json.loads((asset/'reference.json').read_text('utf8'))
    candidate=args.analysis or out/'candidate.json'
    if not args.analysis:subprocess.run(["node",str(HERE/"cli.mjs"),"analyze",str(src),str(candidate),"--method",args.method],check=True)
    s=json.loads(candidate.read_text('utf8'))
    rgb,codes,table=grab(src,m['view'],max(ref['rasterSize']))
    import hashlib
    assert s["sourceHash"]==m["source"]["sha256"] and s["reference"]["rgbSha256"]==hashlib.sha256(rgb.tobytes()).hexdigest()
    assert [rgb.shape[1],rgb.shape[0]]==ref["rasterSize"]
    paths,chosen=setups(m,s,ref,out);score=visible_scores(s,codes,table,ref)
    report={"source":s['sourceHash'],"referenceType":ref["class"],"visible":score,"parts":dict(collections.Counter(p["kind"] for p in s["parts"])),
            "motionCandidate":chosen["id"],"motionReference":ref["motion"]["target"],"replay":replay(paths,out,ref),"trueHiddenGeometry":"unavailable","humanCorrectionSeconds":None}
    if args.save_auto:args.save_auto.write_bytes(paths[-1].read_bytes())
    write(out/'results.json',report)
    print(json.dumps({**report,"visible":{k:v for k,v in score.items() if k!="points"}},ensure_ascii=False))

if __name__=="__main__":main()
