"""Run the optional whole-terminal observation and restore an editable hand/cuff seam on a real character."""
import argparse
import json
import os
import shutil
import tempfile
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

from observe import browser_for,pack,open_page
from test_creation_chain import capture
from test_export_media import difference
from test_limb_binding import BASE,TIMES,CUFF
from verify_head import sheet
from verify_structure import write
from vision_anime_editor_check import live_server


def record(browser,project,tmp,label):
    html=tmp/(label+".html");pack(project,html)
    p=open_page(browser,html,(800,600),False)
    probes=[{"id":key,"a":{"target":a,"point":point},"b":{"target":b,"point":point}}
            for key,a,b,point in (("wrist-seam",CUFF,"native-path-8",[37.6,18.9]),
                                  ("finger-accent","native-path-8","native-path-26",[35.6,14]))]
    motion=p.evaluate("s=>studio.auditMotion(s)",{"schema":1,"commands":[],"times":TIMES,"audit":{"contacts":probes}})
    errors={c["id"]:max(f["contacts"][i]["error"] for f in motion["frames"]) for i,c in enumerate(probes)}
    view={"id":"wrist","view":[23,0,31,43],"width":248,"height":344}
    _,frames=capture(p,tmp/(label+".zip"),view,[0,.5,1.5,2]);p.close()
    return errors,frames


def run(out):
    out.mkdir(exist_ok=True,parents=True);source=BASE/"playback/cuff-and-shoe.svgrig.json"
    with tempfile.TemporaryDirectory() as t,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(t);file=tmp/"editable.json";shutil.copyfile(source,file)
        with live_server(file,os.environ.copy()) as url:
            p=browser.new_page(viewport={"width":1150,"height":760});p.goto(url);p.wait_for_function("!!window.studio")
            p.get_by_text("肢体归属与随骨绑定",exact=True).click()
            field=lambda key:p.locator('[data-limb="'+key+'"]')
            field("terminals").check();field("measure").click()
            p.wait_for_function("studio.snapshot().structure?.limbOwnership?.method==='visible-limb-rgb-pose/3'",timeout=60000)
            before=p.evaluate("studio.snapshot().rig.bones.length");records={}
            for id_,kind in (("native-path-8","skin"),("native-path-26","skin")):
                field("target").select_option(id_);assert field("segment").input_value()=="right-forearm"
                field("kind").select_option(kind);field("note").fill("依据可见腕端轮廓和同一原稿上的指部色块确认")
                field("apply").click();p.wait_for_function("id=>studio.snapshot().rig.skins.some(s=>s.target===id)",arg=id_)
                records[id_]=p.evaluate("id=>studio.snapshot().structure.limbOwnership.parts.find(v=>v.target===id).terminalEvidence",id_)
            assert p.evaluate("studio.snapshot().rig.bones.length")==before
            p.close()
        saved=out/"hand-and-cuff.svgrig.json";shutil.copyfile(file,saved)
        previous,a=record(browser,source,tmp,"cuff");updated,b=record(browser,saved,tmp,"hand")
        assert previous["wrist-seam"]>2 and max(updated.values())<1e-4
        assert difference(a[0],b[0])["max"]==0 and difference(b[0],b[-1])["max"]==0
        assert difference(a[1],b[1])["over8"]>50
        pics=[]
        for name,img in (("仅袖口 / +12°",a[1]),("补上手及指部 / +12°",b[1]),("补上手及指部 / −12°",b[2])):
            src=Image.fromarray(img.astype("uint8"));canvas=Image.new("RGB",src.size,"white");canvas.paste(src,mask=src.getchannel("A"));pics.append((name,canvas))
        sheet(out/"hand-seam.png",pics,220)
    result={"poses":len(TIMES),"twoReviewedPaints":records,"existingForearmControlReused":True,"before":previous,"after":updated,
            "restAndLoopMaxPixelDifference":0,"changedOver8AtSameTwelveDegrees":difference(a[1],b[1])["over8"]}
    write(out/"seam.json",result);return result


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("output",type=Path)
    print(json.dumps(run(p.parse_args().output),ensure_ascii=False))
