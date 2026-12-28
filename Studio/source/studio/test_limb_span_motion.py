"""Measure, inspect, pin and replay one witnessed material location in the crossed-leg source."""
import argparse
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from observe import HERE,browser_for,open_page,pack
from test_creation_chain import capture
from test_export_media import difference
from test_limb_binding import BASE,TIMES
from test_limb_joint_review import apply_cli
from verify_head import sheet
from verify_structure import write
from vision_anime_editor_check import live_server

TARGET="native-path-11"
POINT=[71,111]

def pin_from_panel(page,target,point,kind,note):
    field=lambda k:page.locator('[data-limb="'+k+'"]')
    field("target").select_option(target);field("point").select_option(json.dumps(point,separators=(",",":")))
    field("kind").select_option(kind);field("note").fill(note)
    count=page.evaluate("(studio.snapshot().rig.skins??[]).length")
    field("pinPreview").click();page.wait_for_function("document.querySelector('#msg').textContent.includes('草案预览')")
    field("cancel").click();assert page.evaluate("(studio.snapshot().rig.skins??[]).length")==count
    field("pinApply").click();page.wait_for_function("target=>studio.snapshot().rig.skins?.some(s=>s.target===target)",arg=target)


def edit(browser,source):
    with live_server(source,os.environ.copy()) as url:
        page=browser.new_page(viewport={"width":1100,"height":800});page.goto(url);page.wait_for_function("!!window.studio")
        page.get_by_text("肢体归属与随骨绑定",exact=True).click()
        field=lambda k:page.locator('[data-limb="'+k+'"]')
        field("terminals").check();field("spans").check();field("measure").click()
        page.wait_for_function("studio.snapshot().structure.limbOwnership.localMethod",timeout=60000)
        before=page.evaluate("studio.snapshot()")
        report=before["structure"]["limbOwnership"];row=next(x for x in report["local"] if x["xy"]==POINT)
        assert row["selected"]=="left-shin" and row["target"]==TARGET
        assert next(x for x in report["parts"] if x["target"]==TARGET)["selected"] is None
        pin_from_panel(page,TARGET,POINT,"skin","核对前侧小腿区域，仅此材料位置跟随左小腿")
        after=page.evaluate("studio.snapshot()");skin=next(s for s in after["rig"]["skins"] if s["target"]==TARGET)
        pin=next(p for p in after["structure"]["parts"] if p["id"]=="review/limb/"+TARGET)["contactBindings"][0]["limb"]
        assert pin["modelChoice"] is None and pin["local"]["xy"]==POINT
        page.evaluate("studio.dispatch({op:'undo'})");assert len(page.evaluate("studio.snapshot().rig.skins"))==len(before["rig"]["skins"])
        page.evaluate("studio.dispatch({op:'redo'})");assert page.evaluate("studio.snapshot().rig.skins").count(skin)==1
        invalid={"op":"structure.bindLimb","target":TARGET,"pin":{"point":[54,105]},"kind":"skin","note":"检查原网格没有这个顶点",
                 "replace":{"skin":skin["id"],"curve":None}}
        err=page.evaluate("async c=>{try{await studio.dispatch(c);return null}catch(e){return e.message}}",invalid)
        assert "缺少顶点" in err
        page.close();return report,skin,pin


def playback(browser,file,spec,tmp,label):
    html=tmp/(label+".html");pack(file,html);page=open_page(browser,html,(800,680),False)
    frames=page.evaluate("s=>studio.auditMotion(s)",spec)["frames"]
    _,pics=capture(page,tmp/(label+".zip"),{"id":"lap","view":[21,93,91,32],"width":546,"height":192},TIMES)
    page.close();return frames,pics


def lost_alpha(before,after):
    empty=(before[:,:,3]>=250)&(after[:,:,3]<=5)
    _,_,stats,_=cv2.connectedComponentsWithStats(empty.astype(np.uint8),connectivity=4)
    return {"pixels":int(empty.sum()),"largestComponent":int(stats[1:,cv2.CC_STAT_AREA].max(initial=0))}


def run(out):
    out.mkdir(exist_ok=True,parents=True);previous=BASE/"joint-review/lotus-two-joints.svgrig.json"
    with tempfile.TemporaryDirectory() as t,sync_playwright() as p,browser_for(p) as b:
        tmp=Path(t);file=tmp/"edit.json";shutil.copyfile(previous,file)
        report,skin,pin=edit(b,file)
        coords=tmp/"coords.json";write(coords,[r["xy"] for r in report["local"]]);cli=tmp/"latest.json"
        subprocess.run(["node",str(HERE/"cli.mjs"),"limb-ownership",str(file),str(cli),"--terminals","--local-span","--points",str(coords)],check=True,capture_output=True)
        assert json.loads(cli.read_bytes())==report
        project=out/"lotus-local-pin.svgrig.json";shutil.copyfile(file,project)
        apply_cli(project,{"op":"track","name":"limb-left-shin","keys":[[0,0],[.5,8],[1,0],[1.5,-8],[2,0]]})
        vertices=skin["mesh"]["vertices"];v=pin["local"]["vertex"]
        contacts=[{"id":"vertex-"+str(i),"a":{"target":TARGET,"point":xy},"b":{"world":xy}} for i,xy in enumerate(vertices)]
        contacts.append({"id":"torso","a":{"target":"native-path-26","point":[64,67]},"b":{"world":[64,67]}})
        spec={"schema":1,"commands":[],"times":TIMES,"audit":{"contacts":contacts,"tolerance":100}}
        _,old=playback(b,previous,spec,tmp,"before");frames,now=playback(b,project,spec,tmp,"after")
        assert all(not f["issues"] and len(f["contacts"])==len(contacts) for f in frames)
        moved=max(f["contacts"][v]["error"] for f in frames)
        held=max(c["error"] for f in frames for i,c in enumerate(f["contacts"]) if i!=v)
        plus=TIMES.index(.5);minus=TIMES.index(1.5)
        assert moved>3 and held<.0001 and difference(old[0],now[0])["max"]==0 and difference(now[0],now[-1])["max"]==0
        delta=difference(old[plus],now[plus])["over8"];assert delta>30
        holes=[{"time":t,**lost_alpha(a,z)} for t,a,z in zip(TIMES,old,now)]
        pictures=[]
        for label,img in (("同相位 / 原绑定",old[plus]),("局部锚 / +8°",now[plus]),("局部锚 / −8°",now[minus])):
            src=Image.fromarray(img.astype("uint8"));panel=Image.new("RGB",src.size,"white");panel.paste(src,mask=src.getchannel("A"));pictures.append((label,panel))
        sheet(out/"local-pin.png",pictures,320)
        result={"poses":len(frames),"twoJointReviews":2,"locallyBoundSourcePaints":1,"newControlPoint":pin["local"],
                "maxControlTravel":moved,"maxOtherCornersAndTorsoTravel":held,"folds":0,"neutralAndLoopPixelDifference":0,
                "opaqueToEmptyInCrop":holes,"largestNewEmptyRegion":max(holes,key=lambda r:r["largestComponent"]),
                "changedOver8AtSamePose":delta,"wholeCandidate":pin["modelChoice"],"staleMeshVertexRefused":True,
                "undoRedo":True,"reopenedPlayer":True,"cliMatchesLive":True}
        write(out/"motion.json",result);return result


if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument("output",type=Path)
    print(json.dumps(run(ap.parse_args().output),ensure_ascii=False))
