"""Check ownership of image/paint-server alpha and run the actual live ONNX command on a held-out SVG."""
import argparse
import base64
import io
import json
import subprocess
import tempfile
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for
from vision_capture import grab


def verify_alpha(work):
    image=Image.new("RGBA",(2,1),(248,60,24,255));image.putpixel((1,0),(0,0,0,0))
    encoded=io.BytesIO();image.save(encoded,format="PNG")
    svg=work/"paint.svg"
    svg.write_text('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 30">
    <defs><linearGradient id="fade"><stop offset=".49" stop-color="blue"/><stop offset=".5" stop-opacity="0"/></linearGradient>
    <g id="symbol"><rect width="15" height="30" fill="green"/></g></defs>
    <rect id="back" width="150" height="30" fill="white"/>
    <image id="art" href="paint.png" width="30" height="30" preserveAspectRatio="none" style="image-rendering:pixelated"/>
    <use id="instance" href="#symbol" x="30"/><rect id="gradient" x="60" width="30" height="30" fill="url(#fade)"/>
    <rect id="glaze" x="90" width="30" height="30" fill="blue" opacity=".25"/>
    <rect id="mixed" x="120" width="30" height="30" fill="blue" opacity=".5"/></svg>''',encoding="utf8")
    model=import_project(svg);project=work/"alpha.json";project.write_text(json.dumps(model),encoding="utf8")
    cmd={"op":"resource-set","uri":"paint.png","mime":"image/png","data":base64.b64encode(encoded.getvalue()).decode()}
    subprocess.run(["node",str(HERE/"cli.mjs"),"apply",str(project),"-"],input=json.dumps(cmd).encode(),check=True,stdout=subprocess.DEVNULL)
    rgb,codes,ids=grab(project,model["view"],150)
    expected=["art","back","instance","back","gradient","back","back",None]
    assert [ids.get(int(codes[15,x])) for x in (6,24,36,54,66,84,102,132)]==expected
    assert tuple(rgb[15,6])==(248,60,24) and tuple(rgb[15,24])==(255,255,255)
    return expected


def live_check(work):
    source=HERE/"examples/holdout/Icecat_anime_girl.svg"
    model=import_project(source);project=work/"live.json";project.write_text(json.dumps(model),encoding="utf8")
    cli=["node",str(HERE/"cli.mjs")]
    process=subprocess.Popen([*cli,"serve",str(project),"0"],stdout=subprocess.PIPE,encoding="utf8")
    try:
        base=process.stdout.readline().strip()
        def send(command):
            req=Request(base+"/api/command",data=json.dumps(command).encode(),headers={"Content-Type":"application/json"})
            with urlopen(req,timeout=180) as response:return json.load(response)
        initial=project.read_bytes()
        structure=send({"op":"structure.vision","expectRevision":0})
        assert initial==project.read_bytes()
        assert structure["sourceFingerprint"]==json.loads(subprocess.check_output([*cli,"fingerprint",str(project)]))["sha256"]
        snapshot=work/"cli-vision.json"
        subprocess.run([*cli,"analyze",str(project),str(snapshot)],check=True,stdout=subprocess.DEVNULL)
        assert structure==json.loads(snapshot.read_text("utf8"))
        assert send({"op":"structure.import","expectRevision":0,"value":structure})["revision"]==1
        saved=json.loads(project.read_text("utf8"));assert saved["structure"]["parts"]==structure["parts"]
        try:send({"op":"structure.import","expectRevision":0,"value":structure})
        except HTTPError as error:assert error.code==409
        else:raise AssertionError("过期识别提交未拒绝")
        source_rgb,_,_=grab(project,model["view"],256)
        image_path=work/"角色输入.png";Image.fromarray(source_rgb).save(image_path)
        before_rebuild=project.read_bytes()
        with sync_playwright() as api,browser_for(api) as browser:
            page=browser.new_page(accept_downloads=True);page.goto(base)
            page.wait_for_selector('[data-image]',state="attached")
            with page.expect_download(timeout=180_000) as action:page.locator('[data-image]').set_input_files(image_path)
            rebuilt=work/"raster.json";action.value.save_as(rebuilt)
        result=json.loads(rebuilt.read_text("utf8"))
        assert result["title"]==image_path.stem and result["provenance"]["inputType"]=="raster"
        assert initial!=project.read_bytes()==before_rebuild
        assert json.loads(subprocess.check_output([*cli,"info",str(rebuilt)]))["paths"]>0
    finally:
        process.terminate();process.wait(timeout=10)
    return {"source":model["source"]["sha256"],"fingerprint":structure["sourceFingerprint"],"parts":len(structure["parts"]),
            "httpEqualsCli":True,"analysisLeftFileUnchanged":True,"savedRevision":saved["revision"],"staleStatus":409,
            "rasterEditorDownload":True,"rasterVisibleParts":len(result["structure"]["parts"])}


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output",type=Path);args=parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        work=Path(tmp);report={"alphaOwnership":verify_alpha(work),"live":live_check(work)}
    args.output.parent.mkdir(parents=True,exist_ok=True)
    result=json.dumps(report,ensure_ascii=False,indent=2);args.output.write_text(result,encoding="utf8");print(result)
