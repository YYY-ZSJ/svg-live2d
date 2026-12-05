"""Measure a complete PNG to editable SVG round trip against the actual offline renderer."""
import argparse
import hashlib
import io
import json
import math
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE, browser_for, open_page, pack, screenshot
from vision_capture import grab


def compare(reference,actual):
    delta=np.abs(reference.astype(float)-actual.astype(float))
    mse=float(np.mean(delta**2))
    return {"maxChannel":int(delta.max()),"meanAbsoluteChannel":round(float(delta.mean()),4),
            "pixelsGt2":int((delta.max(axis=2)>2).sum()),"psnrDb":round(10*math.log10(255**2/mse),3) if mse else None}


def verify(work,out,source):
    if source is None:
        model=import_project(HERE/"examples/holdout/Animegirl.svg");original=work/"source.json"
        original.write_text(json.dumps(model),encoding="utf8")
        rgb,_,_=grab(original,model["view"],640)
        source=work/"source.png";Image.fromarray(rgb).save(source)
    project=work/"reconstructed.json";candidate=work/"structure.json"
    subprocess.run([sys.executable,"-B","-X","utf8",str(HERE/"vision_structure.py"),str(source),str(candidate),
                    "--raster","--max-side","400","--project",str(project),"--proof",str(work/"proof")],check=True)
    m=json.loads(project.read_text("utf8"));size=tuple(m["view"][2:])
    ref=Image.open(work/"proof/input.png").convert("RGB")
    quantized=np.asarray(ref.quantize(colors=64,dither=Image.Dither.NONE).convert("RGB"))
    structure=m["structure"]["parts"]
    part=max((p for p in structure if p["kind"]=="clothing"),key=lambda p:p["observations"]["pixels"])
    html=work/"editor.html";pack(project,html,"editor")
    with sync_playwright() as api,browser_for(api) as browser:
        page=open_page(browser,html,size)
        def picture():return np.asarray(Image.open(io.BytesIO(screenshot(page))).convert("RGB"))
        neutral=picture()
        palette_error=compare(quantized,neutral)
        assert palette_error["maxChannel"]==0,"原始像素格点和 SVG 边界不一致"
        counts=page.evaluate("""()=>({paths:document.querySelectorAll('#drawing svg path').length,images:document.querySelectorAll('#drawing svg image').length})""")
        assert counts["paths"]>0 and counts["images"]==0
        target=page.evaluate("""id=>[...document.getElementById(id).querySelectorAll('path')].sort((a,b)=>b.getAttribute('d').length-a.getAttribute('d').length)[0].id""",part["targets"][0])
        ops=[{"op":"structure.bind","id":part["id"],"parameter":"clothSwing"},{"op":"style","id":target,"name":"fill","value":"#008e9d"}]
        page.evaluate("(commands)=>studio.dispatch({op:'batch',commands})",ops)
        recolored=picture()
        page.evaluate("studio.dispatch({op:'pose',values:{clothSwing:10}})")
        moved=picture()
        assert compare(neutral,recolored)["pixelsGt2"]>0 and compare(recolored,moved)["pixelsGt2"]>0
        with page.expect_download() as pending:page.locator("#save").evaluate("e=>e.click()")
        saved=work/"edited.json";pending.value.save_as(saved);page.close()
        pack(saved,html,"player");page=open_page(browser,html,size)
        assert compare(moved,picture())["maxChannel"]==0
    contact=Image.new("RGB",(size[0]*3,size[1]))
    for i,img in enumerate((ref,Image.fromarray(neutral),Image.fromarray(moved))):contact.paste(img,(i*size[0],0))
    contact.save(out/"reference-rebuilt-edited.png")
    return {"inputSha256":hashlib.sha256(source.read_bytes()).hexdigest(),"view":m["view"],**counts,
            "regions":len(structure),"unknownRegions":sum(p["kind"]=="unknown" for p in structure),
            "sourceToSvg":compare(np.asarray(ref),neutral),"quantizedToSvg":palette_error,"editedPath":target,
            "boundCandidate":part["id"],"editChangedPixels":compare(neutral,recolored)["pixelsGt2"],
            "motionChangedPixels":compare(recolored,moved)["pixelsGt2"],"savedPlayerMaxRGB":0,
            "sourceOfHiddenGeometry":m["provenance"]["hiddenGeometry"]}


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("output",type=Path)
    parser.add_argument("--input",type=Path,help="默认使用封存 CC0 角色的静态 PNG 渲染")
    args=parser.parse_args();out=args.output;out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:report=verify(Path(tmp),out,args.input)
    result=json.dumps(report,ensure_ascii=False,indent=2);(out/"results.json").write_text(result,encoding="utf8");print(result)
