"""Exercise a measured cuff and shoe in the offline editor, CLI and fresh player."""
import argparse
import json
import math
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from test_creation_chain import batch,capture,dispatch,native_frame
from test_export_media import difference
from verify_head import sheet
from verify_structure import write
from vision_anime_editor_check import live_server

BASE=HERE/"examples/limb-ownership"
TIMES=[i/24 for i in range(49)]
PARAM="limb-right-forearm"
CUFF="native-path-25"
SHOE="native-path-1"
CLI=["node",str(HERE/"cli.mjs")]


def authored(project,record,out,tmp,browser):
    html=tmp/"editor.html";pack(project,html,"editor")
    page=open_page(browser,html,(1080,780),False)
    page.get_by_text("肢体归属与随骨绑定",exact=True).click()
    field=lambda n:page.locator('[data-limb="'+n+'"]')
    field("file").set_input_files(record);page.wait_for_function("studio.snapshot().structure?.limbOwnership")
    source=page.evaluate("studio.source()")
    # Put a real wrong parent on the cuff to exercise replacement and complete rollback.
    initial=batch({"op":"skeleton.set","value":{"id":"wrong-leg","x":76,"y":96,"angle":80,"length":21}},
                  {"op":"skin.set","value":{"id":"cuff-skin","target":CUFF,"weights":{"wrong-leg":1}}})
    dispatch(page,initial)
    field("target").select_option(CUFF)
    assert field("segment").input_value()=="right-forearm"
    field("note").fill("原画手腕绿色袖口，位于所测前臂末端")
    revision=page.evaluate("studio.snapshot().revision")
    field("preview").click();assert page.evaluate("studio.replayIdentity().revision")==revision+1
    assert page.evaluate("studio.snapshot().revision")==revision;field("cancel").click()
    field("apply").click();page.wait_for_function("studio.snapshot().rig.skins[0].weights['limb-fit/right-forearm']===1")
    contact=page.evaluate("studio.snapshot().structure.parts.find(p=>p.id==='review/limb/native-path-25').contactBindings[0]")
    assert contact["limb"]["modelChoice"]=="right-forearm" and contact["limb"]["axisSource"]=="observed-joints"
    dispatch(page,{"op":"undo"});assert page.evaluate("studio.snapshot().rig.skins[0].weights['wrong-leg']")==1
    dispatch(page,{"op":"redo"})
    shoe={"op":"structure.bindLimb","target":SHOE,"kind":"accessory","note":"左鞋位于左踝末端",
          "replace":{"skin":None,"curve":None}}
    dispatch(page,shoe)
    bad=page.evaluate("""c=>{try{studio.dispatch({...c,target:'native-path-3'});return false;}catch(e){return e.message;}}""",shoe)
    assert "参考轴" in bad
    dispatch(page,{"op":"structure.analyze"});assert page.evaluate("!!studio.snapshot().structure.limbOwnership")
    dispatch(page,batch({"op":"motion-settings","duration":2,"loop":True},{"op":"track","name":PARAM,
                        "keys":[[0,0,"linear"],[.5,12,"linear"],[1,0,"linear"],[1.5,-12,"linear"],[2,0]]}))
    page.evaluate("studio.seek(0)")
    saved=out/"cuff-and-shoe.svgrig.json"
    with page.expect_download() as dl:page.locator("#save").click()
    dl.value.save_as(saved)
    assert page.evaluate("studio.source()")==source
    dispatch(page,{"op":"style","id":CUFF,"name":"fill","value":"#ff0077"})
    failed=page.evaluate("c=>{try{studio.dispatch(c);return false;}catch(e){return e.message;}}",shoe)
    assert "当前原画" in failed
    page.close()
    return saved,contact


def live_alternative(browser,tmp):
    project=tmp/"lotus.json";write(project,import_project(BASE/"emoji_u1f9d8.svg"))
    with live_server(project,os.environ.copy()) as url:
        page=browser.new_page(viewport={"width":1080,"height":780});page.goto(url);page.wait_for_function("!!window.studio")
        page.get_by_text("肢体归属与随骨绑定",exact=True).click()
        field=lambda k:page.locator('[data-limb="'+k+'"]')
        field("measure").click()
        page.wait_for_function("studio.snapshot().structure?.limbOwnership?.method==='visible-limb-rgb-pose/2'",timeout=60000)
        # This hand is not independently accepted in the crossed pose. The author can supply the motion relation.
        field("target").select_option("native-path-13");assert field("segment").input_value()==""
        cmd={"op":"structure.bindLimb","target":"native-path-13","segment":"right-forearm","kind":"skin",
             "note":"画面左侧举起的手掌和人物右侧前臂连接","replace":{"skin":None,"curve":None}}
        error=page.evaluate("async c=>{try{await studio.dispatch(c);return false;}catch(e){return e.message;}}",cmd)
        assert "参考轴" in error
        field("segment").select_option("right-forearm");field("kind").select_option("skin");field("override").check()
        field("note").fill(cmd["note"]);field("apply").click()
        page.wait_for_function("studio.snapshot().rig.skins?.some(s=>s.target==='native-path-13')")
        page.close()
    m=json.loads(project.read_bytes()); review=next(p for p in m["structure"]["parts"] if p["id"]=="review/limb/native-path-13")["contactBindings"][0]["limb"]
    assert review["modelChoice"] is None and review["segment"]=="right-forearm"
    return {"liveMeasured":True,"unacceptedChoiceRequiredReview":True,"savedReview":review}


def replay(browser,saved,original,out,tmp):
    player=tmp/"player.html";pack(saved,player);p=open_page(browser,player,(800,580),False)
    m=p.evaluate("studio.snapshot()");root=m["structure"]["limbOwnership"]["axes"]["right-forearm"]["root"]
    coords={"cuff":(CUFF,[38,22]),"other-leg":(SHOE,[85,119]),"body":("native-path-3",[59,77])}
    def motion(times,commands=()):
        contacts=[{"id":k,"a":{"target":target,"point":point},"b":{"world":point}} for k,(target,point) in coords.items()]
        return p.evaluate("s=>studio.auditMotion(s)",{"schema":1,"times":times,"commands":list(commands),"audit":{"tolerance":.25,"contacts":contacts}})["frames"]
    frames=motion(TIMES+[1.5,.5,0]);errs=[];still=[];travel=[]
    for f in frames:
        angle=math.radians(f["pose"][PARAM]);cs,sn=math.cos(angle),math.sin(angle)
        dx,dy=np.asarray(coords["cuff"][1])-root
        expected=root+np.array([cs*dx-sn*dy,sn*dx+cs*dy])
        a,shoe,body=f["contacts"]
        errs.append(np.linalg.norm(expected-a["a"]));travel.append(a["error"]);still.extend([shoe["error"],body["error"]])
    assert max(errs)<1e-4 and max(still)<1e-4 and max(travel)>2
    assert all(frames[TIMES.index(t)]==v for t,v in zip([1.5,.5,0],frames[-3:]))
    other=motion([0,.5],[{"op":"track","name":"limb-left-shin","keys":[[0,0],[.5,12],[2,0]]}])
    assert other[1]["contacts"][1]["error"]>2 and other[1]["contacts"][2]["error"]<1e-4
    view={"id":"whole","view":[0,0,128,128],"width":384,"height":384}
    _,images=capture(p,tmp/"poses.zip",view,TIMES)
    neutral=difference(native_frame(browser,original,view),images[0]);assert neutral["over8"]==0
    assert difference(images[0],images[-1])["max"]==0
    assert difference(images[0],images[12])["over8"]>50
    tiles=[]
    for at,label in [(36,"−12°"),(0,"0°"),(12,"+12°")]:
        src=Image.fromarray(images[at].astype("uint8"));bg=Image.new("RGB",src.size,"white");bg.paste(src,mask=src.getchannel("A"))
        tiles.append((label,bg.crop((74,35,166,126))))
    sheet(out/"cuff-poses.png",tiles,190)
    if shutil.which("ffmpeg"):
        proc=subprocess.Popen(["ffmpeg","-v","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s","384x384","-r","24","-i","-","-c:v","libx264","-pix_fmt","yuv420p",str(out/"cuff.mp4")],stdin=subprocess.PIPE)
        try:
            for a in images[:-1]:
                src=Image.fromarray(a.astype("uint8"));bg=Image.new("RGB",src.size,"white");bg.paste(src,mask=src.getchannel("A"));proc.stdin.write(bg.tobytes())
        finally:proc.stdin.close()
        if proc.wait():raise RuntimeError("视频编码失败")
    p.close()
    return {"poses":len(TIMES),"repeatedSeeks":3,"rightCuffMaxPathError":max(errs),"rightCuffTravel":max(travel),
            "unposedShoeAndBodyTravel":max(still),"leftShoeIndependentTravel":other[1]["contacts"][1]["error"],
            "neutralPixelDiff":neutral,"loopPixelDiff":0,"frameCount":48 if (out/"cuff.mp4").is_file() else None}


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("observation",type=Path);parser.add_argument("output",type=Path)
    args=parser.parse_args();out=args.output.resolve();out.mkdir(parents=True,exist_ok=True)
    raw=BASE/"emoji_u1f57a.svg"
    with tempfile.TemporaryDirectory() as t,sync_playwright() as api,browser_for(api) as b:
        tmp=Path(t);project=tmp/"source.json";write(project,import_project(raw));saved,contact=authored(project,args.observation.resolve(),out,tmp,b)
        value=replay(b,saved,raw,out,tmp);value["liveAlternative"]=live_alternative(b,tmp)
        # Check a direct CLI rerun, using its default image size and no externally supplied points.
        proof=tmp/"cli.json";subprocess.run([*CLI,"limb-ownership",str(project),str(proof)],check=True,capture_output=True)
        cli=json.loads(proof.read_bytes());reference=json.loads(args.observation.read_bytes())
        assert cli["parts"]==reference["parts"] and cli["axes"]==reference["axes"]
        value.update(undoRedo=True,draft=True,savedAndReopened=True,cliAgrees=True,staleRefused=True,mixedRejected=True,contactSource=contact["limb"])
        write(out/"binding.json",value);print(json.dumps(value,ensure_ascii=False))
