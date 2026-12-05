"""Apply both public binding controls to the same existing character strand and compare a full closed motion."""
import argparse
import io
import json
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack,screenshot
from verify_head import diff,picture


def test_curve(output):
    output.mkdir(parents=True,exist_ok=True)
    source=HERE.parent/"toolkit/example/character.svg";model=import_project(source);target="back_hair_R1"
    apply="c=>studio.dispatch(c)"
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        work=Path(tmp);project=work/"source.json";project.write_text(json.dumps(model),encoding="utf8")
        html=work/"source.html";pack(project,html,"editor");page=open_page(browser,html,(256,256))
        original=picture(screenshot(page));page.evaluate(apply,{"op":"structure.analyze"})
        bind={"op":"structure.bind","id":target,"parameter":"swing"}
        page.evaluate(apply,{**bind,"control":"rigid"});page.evaluate(apply,{"op":"pose","values":{"swing":20}})
        rigid=picture(screenshot(page))
        page.evaluate(apply,{"op":"undo"});page.evaluate(apply,{"op":"undo"})
        pose={"op":"pose","values":{"swing":20}}
        batch={"op":"batch","commands":[{**bind,"control":"curve"},pose]}
        page.evaluate("c=>studio.previewCommand(c)",batch);proposal=picture(screenshot(page))
        page.evaluate("studio.discardPreview()");page.evaluate(apply,batch)
        assert diff(proposal,picture(screenshot(page)))["max_rgb"]==0
        curve=page.evaluate("studio.snapshot().rig.curves[0]")
        assert curve["evidence"]["spine"]=="source-data-spine" and curve["fit"]["points"]>0
        def geometry(angle):
            return page.evaluate("([s,id])=>{const m=studio.preview({swing:s},{inspectGeometry:true}).modeling;return {map:m.meshes[id].surfaceMap,folds:m.folded[id]||[]}}",[angle,target])
        start=geometry(0)["map"];base=np.array(start["svg"]);n=len(base)
        assert diff(original,picture(screenshot(page)))["max_rgb"]==0
        stats=[];examples={}
        for angle in [*range(-20,21,2),*range(18,-21,-2)]:
            g=geometry(angle);assert not g["folds"],(angle,g["folds"])
            posed=np.array(g["map"]["svg"])
            assert len(posed)==n and g["map"]["triangles"]==start["triangles"]
            err=np.linalg.norm(posed[:2]-base[:2],axis=1).max()
            x=np.column_stack((base,np.ones(n)));affine=x@np.linalg.lstsq(x,posed,rcond=None)[0]
            stats.append({"angle":angle,"rootError":float(err),"nonAffinePeak":float(np.linalg.norm(affine-posed,axis=1).max())})
            if angle in (-20,0,20):examples[angle]=Image.open(io.BytesIO(screenshot(page))).convert("RGB")
        assert max(s["rootError"] for s in stats)<1e-4 and max(s["nonAffinePeak"] for s in stats)>.1
        pose_change=diff(rigid,np.asarray(examples[20]));assert pose_change["pixels_gt2"]>0
        page.evaluate(apply,{"op":"pose","values":{"swing":-20}})
        committed=picture(screenshot(page));pose=page.evaluate("studio.observe().pose")
        assert diff(examples[-20],committed)["max_rgb"]==0,("preview vs committed",diff(examples[-20],committed),pose)
        saved=work/"saved.json"
        with page.expect_download() as d:page.locator("#save").evaluate("el=>el.click()")
        d.value.save_as(saved);pack(saved,html,"player");player=open_page(browser,html,(256,256))
        reopened=picture(screenshot(player));restored=diff(committed,reopened)
        if restored["max_rgb"]:
            committed.save(output/"debug-before.png");reopened.save(output/"debug-reopened.png")
        assert restored["max_rgb"]==0,(restored,pose,player.evaluate("studio.observe().pose"))
        sheet=Image.new("RGB",(256*3,256))
        for i,angle in enumerate((-20,0,20)):sheet.paste(examples[angle],(i*256,0))
        sheet.save(output/"curve-poses.png")
    return {"sourceSha256":model["source"]["sha256"],"target":target,"angles":[-20,20],"poseChecks":len(stats),
            "curveEvidence":curve["evidence"],"envelopeFit":curve["fit"],"caps":curve["caps"],
            "vertexCount":n,"restMaxRGB":0,"draftEqualsCommit":True,"closedReopenMaxRGB":0,"rigidVsCurve":pose_change,
            "rootEdgeMaxError":max(s["rootError"] for s in stats),"bestAffineResidualMax":max(s["nonAffinePeak"] for s in stats)}


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("output",type=Path)
    args=parser.parse_args();result=test_curve(args.output)
    text=json.dumps(result,indent=2,ensure_ascii=False);(args.output/"curve-binding.json").write_text(text,encoding="utf8",newline="\n");print(text)
