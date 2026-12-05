"""Correct two previously registered ankles on the original image and verify how every other source remains attributed."""
import argparse
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from test_limb_ownership import BASE,tally
from verify_structure import write
from vision_anime_editor_check import live_server


def apply_cli(file,command):
    subprocess.run(["node",str(HERE/"cli.mjs"),"apply",str(file),"-"],input=json.dumps(command,ensure_ascii=False).encode(),
                   check=True,capture_output=True)


def edit(browser,file,ref,out):
    target="native-path-6"
    with live_server(file,os.environ.copy()) as url:
        page=browser.new_page(viewport={"width":1160,"height":850});page.goto(url);page.wait_for_function("!!window.studio")
        page.get_by_text("肢体归属与随骨绑定",exact=True).click()
        page.get_by_text("在原画上确认关节或取局部观察点",exact=True).click()
        field=lambda n:page.locator('[data-lj="'+n+'"]')
        limb=lambda n:page.locator('[data-limb="'+n+'"]')
        field("clear").click()
        for count,name in enumerate(("left_ankle","right_ankle"),1):
            xy=ref["joints"][name];field("name").select_option(name);assert "未定位" in field("status").text_content()
            board=field("board");board.scroll_into_view_if_needed()
            p=board.evaluate("(e,p)=>{const q=new DOMPoint(...p).matrixTransform(e.getScreenCTM());return [q.x,q.y];}",xy)
            page.mouse.click(*p);assert max(abs(float(field(k).input_value())-v) for k,v in zip(("x","y"),xy))<1
            for k,v in zip(("x","y"),xy):field(k).fill(str(v))
            field("note").fill("对照原图中跨过另一条腿的踝端");field("save").click()
            page.wait_for_function("n=>studio.snapshot().structure.limbJointReview?.length===n",arg=count)
        qs=[(xy,label) for xy,label in ref["points"] if label.endswith("shin")]
        for xy,_ in qs:
            for k,v in zip(("x","y"),xy):field(k).fill(str(v))
            field("probe").click()
        cmd={"op":"structure.bindLimb","target":target,"segment":"right-shin","reviewAlternative":True,
             "kind":"skin","note":"作者确认盘腿后方的踝部色块","replace":{"skin":None,"curve":None}}
        error=page.evaluate("async c=>{try{await studio.dispatch(c);return null;}catch(e){return e.message}}",cmd)
        assert "重新测量" in error
        limb("measure").click();page.wait_for_function("studio.snapshot().structure.limbOwnership.jointReviews?.length===2",timeout=60000)
        report=page.evaluate("studio.snapshot().structure.limbOwnership")
        field("name").select_option("left_ankle");field("name").select_option("right_ankle")
        limb("joints").locator("details").screenshot(path=out/"joint-review.png",animations="disabled")
        assert len(report["local"])==len(qs)
        assert sorted(j["name"] for j in report["joints"] if j["support"]=="local-confirmation")==["left_ankle","right_ankle"]
        for j in report["joints"]:
            if j["name"] in ("left_ankle","right_ankle"):
                assert j["xy"]==ref["joints"][j["name"]] and j["modelXY"] is None and j["response"]<.35
        for side in ("left","right"):assert report["axes"][side+"-shin"]["reviewedJoints"]==[side+"_ankle"]
        page.evaluate("c=>studio.dispatch(c)",cmd)
        saved=page.evaluate("studio.snapshot()")
        review=next(p for p in saved["structure"]["parts"] if p["id"]=="review/limb/"+target)["contactBindings"][0]["limb"]
        assert review["reviewedJoints"]==["right_ankle"] and review["source"]=="rgb-rtmpose-with-local-review"
        assert review["axisSource"]=="locally-reviewed-joints"
        # Removing a review keeps the last observation for inspection but prevents using it further.
        page.evaluate("studio.dispatch({op:'structure.limbJoint',name:'left_ankle',xy:null})")
        fail=page.evaluate("async c=>{try{await studio.dispatch(c);return false}catch(e){return e.message}}",cmd)
        assert "重新测量" in fail
        page.evaluate("studio.dispatch({op:'undo'})");assert page.evaluate("studio.snapshot().structure.limbJointReview.length")==2
        page.evaluate("studio.dispatch({op:'redo'})");assert page.evaluate("studio.snapshot().structure.limbJointReview.length")==1
        page.evaluate("studio.dispatch({op:'undo'})");page.close()
    return report,qs,review


def run(out):
    out.mkdir(parents=True,exist_ok=True);ref=json.loads((BASE/"reference.json").read_bytes())["cases"]["lotus"]
    baseline=json.loads((BASE/"followup/lotus/inference.json").read_bytes());source=BASE/ref["file"]
    with tempfile.TemporaryDirectory() as t,sync_playwright() as api,browser_for(api) as b:
        tmp=Path(t);file=tmp/"source.json";write(file,import_project(source));apply_cli(file,{"op":"structure.limbImport","value":baseline})
        report,queries,review=edit(b,file,ref,out)
        before={tuple(p["xy"]):p for p in baseline["local"]}
        scores={}
        for key,table in (("independent",before),("twoLocalJoints",{tuple(p["xy"]):p for p in report["local"]})):
            scores[key]={m:tally([(table[tuple(xy)][m],truth) for xy,truth in queries]) for m in ("selected","nearestPose","fineParserPose")}
        project=out/"lotus-two-joints.svgrig.json";shutil.copyfile(file,project)
        name="limb-right-shin"
        apply_cli(project,{"op":"batch","commands":[{"op":"motion-settings","duration":2,"loop":True},
                  {"op":"track","name":name,"keys":[[0,0],[.5,8],[1,0],[1.5,-8],[2,0]]}]})
        html=tmp/"player.html";pack(project,html);p=open_page(b,html,(720,600),False)
        assert p.evaluate("studio.snapshot().structure.limbJointReview.length")==2
        spec={"schema":1,"commands":[],"times":[i/24 for i in range(49)],"audit":{"contacts":[
            {"id":"ankle-mark","a":{"target":"native-path-6","point":[82,101]},"b":{"world":[82,101]}},
            {"id":"torso","a":{"target":"native-path-26","point":[64,67]},"b":{"world":[64,67]}}]}}
        frames=p.evaluate("s=>studio.auditMotion(s)",spec)["frames"];p.close()
        travel=max(f["contacts"][0]["error"] for f in frames);torso=max(f["contacts"][1]["error"] for f in frames)
        assert travel>5 and torso<.0001 and frames[0]["contacts"]==frames[-1]["contacts"]
        cli=tmp/"measure.json";subprocess.run(["node",str(HERE/"cli.mjs"),"limb-ownership",str(project),str(cli)],check=True,capture_output=True)
        measured=json.loads(cli.read_bytes());assert measured["axes"]==report["axes"] and measured["parts"]==report["parts"]
        result={"scoredProbes":len(queries),"localJointCorrections":2,"authoredPartReviews":1,"scores":scores,
                "pickedOnRestSvg":True,"cliAgrees":True,"staleRefused":True,"undoRedo":True,"reopened":True,
                "review":review,"limbOnlyTravel":travel,"torsoTravel":torso,"poses":len(frames)}
        write(out/"checks.json",result);return result


if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument("output",type=Path)
    print(json.dumps(run(ap.parse_args().output),ensure_ascii=False))
