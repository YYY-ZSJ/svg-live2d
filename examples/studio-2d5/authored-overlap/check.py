"""Compare Studio against the artist's actual covered shapes in a plain SVG document."""
import argparse
import hashlib
import io
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

STUDIO=Path(__file__).resolve().parents[3]/"studio"
sys.path.insert(0,str(STUDIO))
from import_svg import import_project
from observe import browser_for,open_page,pack,screenshot
from verify_structure import command,write


def rigged(source,cfg,work):
    model=import_project(source);project=work/"original.json";write(project,model)
    raw=work/"original.svg";subprocess.run(["node",str(STUDIO/"cli.mjs"),"svg",str(project),str(raw)],check=True,stdout=subprocess.DEVNULL)
    actions=[{"op":"group","id":name,"members":cfg[key]} for key,name in [("back","covered-face"),("front","fringe")]]
    delta=cfg["travel"]
    form={"id":"travel","target":"fringe","axes":[{"parameter":"travel","keys":[-1,0,1]}],
          "keys":[{"at":[v],"value":{"move":[v*x for x in delta]}} for v in [-1,1]]}
    actions.extend([{"op":"param.set","id":"travel","value":{"min":-1,"max":1}},
                    {"op":"form.set","value":form},{"op":"motion-settings","duration":cfg["keys"][-1][0]},
                    {"op":"track","name":"travel","keys":[[t,v,"linear"] for t,v in cfg["keys"]]}])
    command(project,actions);html=work/"test.html";pack(project,html)
    return model,raw,html


def native_reference(browser,raw,model,cfg):
    w,h=cfg["screen"];page=browser.new_page(viewport={"width":w,"height":h},device_scale_factor=1);page.goto(raw.as_uri())
    page.evaluate("""([view,w,h,front,region])=>{
      const svg=document.documentElement;svg.setAttribute('width',w);svg.setAttribute('height',h);svg.setAttribute('viewBox',view.join(' '));
      const ns='http://www.w3.org/2000/svg',polygon=document.createElementNS(ns,'polygon');
      polygon.setAttribute('points',region.map(p=>p.join(',')).join(' '));polygon.setAttribute('pointer-events','none');svg.append(polygon);
      const native=front.map(id=>{const el=document.getElementById(id);return [el,el.getAttribute('transform')||'']});
      window.moveFringe=([x,y])=>{for(const [el,rest] of native)el.setAttribute('transform','translate('+x+' '+y+') '+rest)};
      const samples=[],matrix=svg.getScreenCTM();
      for(let y=Math.floor(Math.min(...region.map(p=>p[1])));y<=Math.max(...region.map(p=>p[1]));y++)
        for(let x=Math.floor(Math.min(...region.map(p=>p[0])));x<=Math.max(...region.map(p=>p[0]));x++){
          const point=new DOMPoint(x+.5,y+.5);
          if(polygon.isPointInFill(point))samples.push(point.matrixTransform(matrix));
        }
      polygon.remove();window.owners=()=>samples.map(p=>document.elementFromPoint(p.x,p.y)?.id??null);
    }""",[model["view"],w,h,cfg["front"],cfg["roi"]])
    return page


def run(config,out):
    cfg=json.loads(config.read_text("utf8"));source=(config.parent/cfg["source"]).resolve()
    assert hashlib.sha256(source.read_bytes()).hexdigest()==cfg["sourceSha256"]
    out.mkdir(exist_ok=True,parents=True);duration=cfg["keys"][-1][0];fps=cfg["samplesPerSecond"]
    times=[i/fps for i in range(round(duration*fps)+1)]
    rule={"id":"actual-face","front":"fringe","back":"covered-face","material":cfg["back"][0],
          "roi":cfg["roi"],"resolution":192,"times":times,"evidence":cfg["evidence"]}
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        model,raw,html=rigged(source,cfg,Path(tmp));plain=native_reference(browser,raw,model,cfg)
        stage=open_page(browser,html,cfg["screen"]);analysis=stage.evaluate('rule=>studio.exposure(rule)',rule)
        original=plain.evaluate('owners()');timeline=np.array(cfg["keys"])
        crop=plain.evaluate("""ids=>{const r=ids.map(id=>document.getElementById(id).getBoundingClientRect());
          return [Math.floor(Math.min(...r.map(x=>x.left))),Math.floor(Math.min(...r.map(x=>x.top))),
                  Math.ceil(Math.max(...r.map(x=>x.right))),Math.ceil(Math.max(...r.map(x=>x.bottom)))]}""",cfg["back"])
        selected_times={0,float(timeline[np.argmax(timeline[:,1]),0]),float(timeline[np.argmin(timeline[:,1]),0])}
        rows=[];examples=[];first=None
        for t in times:
            value=float(np.interp(t,timeline[:,0],timeline[:,1]));plain.evaluate('p=>moveFringe(p)',[value*v for v in cfg["travel"]])
            pose=stage.evaluate('t=>studio.seek(t).pose.travel',t);assert abs(value-pose)<1e-8
            a=Image.open(io.BytesIO(screenshot(plain))).convert("RGB");b=Image.open(io.BytesIO(screenshot(stage))).convert("RGB")
            d=np.abs(np.array(a,dtype=np.int16)-np.array(b,dtype=np.int16)).max(axis=2)
            owners=plain.evaluate('owners()')
            revealed=sum(x in cfg["front"] and y in cfg["back"] for x,y in zip(original,owners))
            rows.append({"t":t,"maxRgb":int(d.max()),"over2":int((d>2).sum()),"frontToAuthoredFace":revealed})
            if t in selected_times:examples.append(b.crop(crop))
            if t==0:
                first=np.array(b)
                if rows[-1]["over2"]:
                    a.save(out/"native-diagnostic.png");b.save(out/"studio-diagnostic.png")
            if t==duration:assert np.array_equal(first,np.array(b))
        sheet=Image.new("RGB",(sum(im.width for im in examples),examples[0].height))
        for i,im in enumerate(examples):sheet.paste(im,(i*im.width,0))
        sheet.save(out/"forehead.png")
        peak=lambda k:max(row[k] for row in rows)
        assert len(original)>0 and peak("frontToAuthoredFace")>0,(len(original),peak("frontToAuthoredFace"))
        assert peak("maxRgb")==0, max(rows,key=lambda row:row["maxRgb"])
        assert analysis["missingUnion"]==0 and analysis["proposal"] is None,analysis
        assert max(s["complete"] for s in analysis["samples"])>0
        result={"sourceSha256":cfg["sourceSha256"],"sourceOwners":cfg["back"],"method":"authored layers, manually specified contact and motion",
                "reference":"independent browser SVG, original paths with direct front translations","framesIncludingLoop":len(rows),
                "roiGridSourcePoints":len(original),"newlyVisibleAuthoredFacePeak":peak("frontToAuthoredFace"),
                "completeSampleCellsPeak":max(s["complete"] for s in analysis["samples"]),"missingUnion":analysis["missingUnion"],
                "patchProposed":analysis["proposal"] is not None,"wholeFrameMaxRgb":peak("maxRgb"),"wholeFramePeakPixelsOver2":peak("over2"),
                "identicalLoop":True,"referenceFingerprint":analysis["inputSha256"],"samples":rows}
    (out/"result.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8",newline="\n")
    print({k:v for k,v in result.items() if k!="samples"})


if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument("output",type=Path)
    ap.add_argument("--config",type=Path,default=Path(__file__).with_name("contact.json"))
    args=ap.parse_args();run(args.config,args.output)
