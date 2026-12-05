"""Compare the same original shorts, vertex, control ranges and camera under two limb assignments."""
import argparse
import json
import math
import os
import shutil
import tempfile
from pathlib import Path

from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright

from import_svg import import_project
from observe import browser_for,open_page,pack
from test_creation_chain import capture
from test_export_media import difference
from test_limb_joint_review import apply_cli
from test_limb_span_motion import BASE,pin_from_panel
from verify_head import sheet
from verify_structure import write
from vision_anime_editor_check import live_server

TARGET="native-path-4"
BACK="native-path-3"
PICK=[17.5,19.2]
TIMES=[i/24 for i in range(97)]
CROP={"id":"shorts","view":[9.3,16,12,8],"width":420,"height":280}


def pin_live(browser,file):
    with live_server(file,os.environ.copy()) as url:
        p=browser.new_page(viewport={"width":1080,"height":860});p.goto(url);p.wait_for_function("!!window.studio")
        p.get_by_text("肢体归属与随骨绑定",exact=True).click()
        field=lambda k:p.locator('[data-limb="'+k+'"]')
        for key in ("terminals","spans","overlap"):field(key).check()
        field("measure").click();p.wait_for_function("studio.snapshot().structure.limbOwnership.overlapMethod",timeout=60000)
        r=p.evaluate("studio.snapshot().structure.limbOwnership");row=next(q for q in r["local"] if q["xy"]==PICK)
        assert row["overlapEvidence"]["behind"]==BACK and row["overlapEvidence"]["previous"]=="right-thigh"
        field("target").select_option(TARGET);assert "去层显露 "+BACK in field("local").text_content()
        pin_from_panel(p,TARGET,PICK,"clothing","实测浅灰前件遮住深灰后件，保留裤片外围，仅将标记处随前侧大腿")
        p.evaluate("studio.dispatch({op:'undo'})");assert not p.evaluate("studio.snapshot().rig.skins?.some(s=>s.target==='native-path-4')")
        p.evaluate("studio.dispatch({op:'redo'})")
        m=p.evaluate("studio.snapshot()");p.close()
        part=next(q for q in m["structure"]["parts"] if q["id"]=="review/limb/"+TARGET)
        assert part["contactBindings"][0]["limb"]["local"]["behind"]==BACK
        return r,next(s for s in m["rig"]["skins"] if s["target"]==TARGET),part["id"]


def animate_pair(good,old,report,skin,part):
    root,tip=(report["axes"]["right-thigh"][k] for k in ("root","tip"))
    angle=math.degrees(math.atan2(tip[1]-root[1],tip[0]-root[0]))
    rear="limb-fit/right-thigh"
    commands=[{"op":"param.set","id":"limb-right-thigh","value":{"min":-25,"max":25,"default":0,"unit":"°"}},
              {"op":"skeleton.set","value":{"id":rear,"parent":None,"x":root[0],"y":root[1],
                "length":math.dist(root,tip),"angle":angle,"drivers":{"angle":[{"parameter":"limb-right-thigh","gain":1}]}}},
              {"op":"motion-settings","duration":4,"loop":True},
              {"op":"track","name":"limb-left-thigh","keys":[[0,0],[.5,8],[1,0],[1.5,-8],[2,0],[4,0]]},
              {"op":"track","name":"limb-right-thigh","keys":[[0,0],[2,0],[2.5,8],[3,0],[3.5,-8],[4,0]]}]
    apply_cli(good,{"op":"batch","commands":commands});shutil.copyfile(good,old)
    v=skin["mesh"]["vertices"].index(PICK)
    pins=[{"vertex":i,"weights":{rear:1} if i==v else row} for i,row in enumerate(skin["vertexWeights"])]
    apply_cli(old,{"op":"structure.bindContact","id":part,"target":TARGET,"replace":{"skin":skin["id"],"curve":None},
                   "binding":{"mode":"anchors","anchors":pins},"note":"按首测原始后腿局部票重建错误对照，仅改变动点所用的骨"})


def record(browser,file,tmp,mode,vertices):
    html=tmp/(mode+".html");pack(file,html);p=open_page(browser,html,(800,600),False)
    probes=[("ink-"+str(i),TARGET,xy) for i,xy in enumerate(vertices)]+[("behind",BACK,[18,20.4]),("body","native-path-5",[15,15])]
    contacts=[{"id":id_,"a":{"target":target,"point":xy},"b":{"world":xy}} for id_,target,xy in probes]
    frames=p.evaluate("s=>studio.auditMotion(s)",{"schema":1,"commands":[],"times":TIMES,"audit":{"contacts":contacts,"tolerance":10}})["frames"]
    assert all(not f["issues"] for f in frames)
    _,pics=capture(p,tmp/(mode+".zip"),CROP,[0,.5,1.5,2.5,3.5,4]);p.close()
    index=vertices.index(PICK)
    values=[f["contacts"][index]["error"] for f in frames]
    return {"frontOnlyTravel":max(values[:49]),"rearOnlyTravel":max(values[48:]),
            "backBodyCornersTravel":max(c["error"] for f in frames for i,c in enumerate(f["contacts"]) if i!=index),
            "frontPeak":frames[TIMES.index(.5)]["contacts"][index]["a"],"rearPeak":frames[TIMES.index(2.5)]["contacts"][index]["a"]},pics


def detail(image,point):
    # Plot the source-space material point measured by the runtime at the same rendered frame.
    x,y,w,h=CROP["view"]
    def pixel(p):return [(p[0]-x)*CROP["width"]/w,(p[1]-y)*CROP["height"]/h]
    cx,cy=pixel(PICK);bounds=(round(cx)-52,round(cy)-38,round(cx)+52,round(cy)+38)
    rgba=Image.fromarray(image.astype("uint8")).crop(bounds).resize((312,228),Image.Resampling.NEAREST)
    panel=Image.new("RGB",rgba.size,"white");panel.paste(rgba,mask=rgba.getchannel("A"));d=ImageDraw.Draw(panel)
    cx,cy=(cx-bounds[0])*3,(cy-bounds[1])*3;px,py=pixel(point);px,py=(px-bounds[0])*3,(py-bounds[1])*3
    d.line((cx-10,cy,cx+10,cy),fill="#005f81",width=2);d.line((cx,cy-10,cx,cy+10),fill="#005f81",width=2)
    d.ellipse((px-5,py-5,px+5,py+5),outline="#b33019",width=2);return panel


def run(out):
    out.mkdir(parents=True,exist_ok=True);base=BASE/"handball"
    with tempfile.TemporaryDirectory() as t,sync_playwright() as api,browser_for(api) as b:
        tmp=Path(t);good=out/"front-shorts.svgrig.json";old=out/"before.svgrig.json"
        write(good,import_project(base/"handball.svg"));apply_cli(good,{"op":"structure.limbImport","value":json.loads((base/"inference.json").read_bytes())})
        report,skin,part=pin_live(b,good);animate_pair(good,old,report,skin,part)
        a,prev=record(b,old,tmp,"before",skin["mesh"]["vertices"]);z,now=record(b,good,tmp,"correct",skin["mesh"]["vertices"])
        expected={k:2*math.dist(PICK,report["axes"][k]["root"])*math.sin(math.radians(8)/2) for k in ("left-thigh","right-thigh")}
        assert a["frontOnlyTravel"]<1e-6 and z["rearOnlyTravel"]<1e-6
        assert abs(z["frontOnlyTravel"]-expected["left-thigh"])<1e-6 and abs(a["rearOnlyTravel"]-expected["right-thigh"])<1e-6
        assert max(a["backBodyCornersTravel"],z["backBodyCornersTravel"])<1e-5
        assert difference(prev[0],now[0])["max"]==0 and difference(now[0],now[-1])["max"]==0
        imgs=[("首测 / 后腿 +8°",detail(prev[3],a["rearPeak"])),("修正 / 后腿 +8°",detail(now[3],z["rearPeak"])),
              ("修正 / 前腿 +8°",detail(now[1],z["frontPeak"]))]
        sheet(out/"front-and-rear.png",imgs,260)
        results={"times":len(TIMES),"point":PICK,"before":a,"corrected":z,"expectedTravelAtEightDegrees":expected,"samePoseGeometryAndCamera":True,
                 "neutralAndLoopPixelDifference":0,"contactReviews":1,"newJointReviews":0,"undoRedo":True,"reopened":True,
                 "frontPeakChangedPixels":difference(prev[1],now[1])["over8"],"rearPeakChangedPixels":difference(prev[3],now[3])["over8"]}
        write(out/"motion.json",results);return results


if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument("output",type=Path)
    print(json.dumps(run(ap.parse_args().output),ensure_ascii=False))
