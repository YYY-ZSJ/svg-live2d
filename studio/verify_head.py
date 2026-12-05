"""Pixel evidence for the mouse-head regression. Use original SVG and illustration as independent inputs."""
import argparse
import io
import json
import shutil
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path
from xml.dom import minidom
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright
from observe import CAPTURE_CSS, HERE, browser_for, open_page, pack, screenshot

CHECK_TIMES = [0, 1.02, 1.2, 2.55, 3.41, 3.55, 5]
UI_SIZE = (1280, 800)


def picture(data):
    return Image.open(io.BytesIO(data)).convert("RGB")


def diff(a, b):
    delta = np.abs(np.asarray(a, dtype=np.int16) - np.asarray(b, dtype=np.int16)).max(axis=2)
    return {"max_rgb": int(delta.max()), "pixels_gt2": int((delta > 2).sum())}


def sheet(path, images, width=350):
    font_file = Path("C:/Windows/Fonts/msyh.ttc")
    font = ImageFont.truetype(str(font_file), 17) if font_file.exists() else ImageFont.load_default()
    h = round(images[0][1].height * width / images[0][1].width)
    out = Image.new("RGB", ((width+12)*len(images)+12, h+58), "#f3f2ed")
    draw = ImageDraw.Draw(out)
    for i, (label, im) in enumerate(images):
        x = 12+i*(width+12)
        out.paste(im.resize((width,h), Image.Resampling.LANCZOS), (x,12))
        draw.text((x,h+23),label,fill="#32362f",font=font)
    out.save(path)


def raw_svg(page, source, view):
    page.goto(source.resolve().as_uri())
    page.evaluate("""v=>{const svg=document.documentElement;svg.setAttribute('viewBox',v.join(' '));
        svg.setAttribute('width',v[2]);svg.setAttribute('height',v[3]);}""", view)
    return picture(screenshot(page))


def check_roundtrip(project, source):
    with tempfile.TemporaryDirectory() as tmp:
        rebuilt=Path(tmp)/"character.json"
        subprocess.run([sys.executable,"-B",str(HERE/"examples/mouse_head.py"),str(source),str(rebuilt)],check=True)
        assert rebuilt.read_bytes()==project.read_bytes()
        xml=Path(tmp)/"character.svg"
        subprocess.run(["node",str(HERE/"cli.mjs"),"svg",str(project),str(xml)],check=True,stdout=subprocess.DEVNULL)
        orig=minidom.parse(str(source)).getElementsByTagName("*")
        restored=minidom.parse(str(xml)).getElementsByTagName("*")
        assert len(orig)==len(restored)
        for a,b in zip(orig,restored):
            assert a.tagName==b.tagName and all(b.getAttribute(k)==v for k,v in a.attributes.items())
        return {"rebuilt_project_byte_identical":True,"source_attributes_verified":True,"tags":dict(Counter(n.tagName for n in orig))}


def art(page, size):
    page.set_viewport_size({"width":size[0],"height":size[1]})
    page.evaluate("document.body.classList.add('capture')")
    try:
        return picture(screenshot(page))
    finally:
        page.evaluate("document.body.classList.remove('capture')")
        page.set_viewport_size({"width":UI_SIZE[0],"height":UI_SIZE[1]})


def set_time(page, t):
    return page.evaluate("t=>studio.seek(t)", t)


def edit_with_controls(page, commands):
    point, style = commands
    page.locator("#point").fill(str(point["index"]))
    page.locator("#px").fill(str(point["x"]));page.locator("#py").fill(str(point["y"]))
    page.locator("#applyPoint").click()
    page.locator("#fill").fill(style["value"]);page.locator("#applyStyle").click()


def svg_bind_checks(page, m):
    # Real browser CTMs, including the source DOM ancestors, not solver predictions.
    return page.evaluate("""strands=>{
      let seam=0, relative=0, painted=0, clipped=0;
      const nodes=document.querySelector('#drawing svg');
      for(const s of strands){
        const strand=nodes.getElementById(s.target),local=strand.parentElement.getCTM(),base=strand.parentElement.parentElement.getCTM();
        const root=new DOMPoint(...s.root),dx=s.tip[0]-root.x,dy=s.tip[1]-root.y;
        for(const p of [root,new DOMPoint(root.x-.04*dy,root.y+.04*dx)]){
          const a=p.matrixTransform(local),b=p.matrixTransform(base);seam=Math.max(seam,Math.hypot(a.x-b.x,a.y-b.y));
        }
        for(const el of strand.querySelectorAll('path')){
          const mat=el.getCTM(),gradient=el.getAttribute('fill')?.startsWith('url(');
          if(gradient)painted++;else continue;
          // This source has no extra authored transforms on the descendants of its strand planes.
          relative=Math.max(relative,...['a','b','c','d','e','f'].map(k=>Math.abs(mat[k]-local[k])));
        }
        clipped+=strand.querySelectorAll('[clip-path]').length;
      }
      return {root_cross_section_max_px:seam, gradient_path_ctm_max:relative, gradient_paths:painted, clipped_groups:clipped};
    }""", m["rig"]["strands"])


def exercise_runtime(page, m, out):
    samples = {}
    for t in CHECK_TIMES:
        obs = set_time(page,t)
        samples[t] = (obs, picture(screenshot(page)))
    metrics = {"non_neutral":diff(samples[0][1],samples[1.2][1]), "loop":diff(samples[0][1],samples[5][1])}
    assert metrics["non_neutral"]["pixels_gt2"] > 1000 and metrics["loop"]["max_rgb"] == 0
    sheet(out/"组合姿态.png", [(lab,samples[t][1]) for lab,t in [
        ("原位",0),("右转 · 抬头 · 闭眼",1.02),("左转 · 低头 · 闭眼",3.41),("左转 · 睁眼中",3.55)]],300)
    metrics["matte"] = {}
    local_pairs = []
    for yaw in [-16,16]:
        p = {"yaw":yaw,"pitch":4}
        obs = page.evaluate("p=>studio.preview(p)",p); normal=picture(screenshot(page))
        page.evaluate("p=>studio.preview(p,{occlusion:'white-matte'})",p); white=picture(screenshot(page))
        score=diff(normal,white)
        assert score["pixels_gt2"]>10
        box = ImageChops.difference(normal,white).getbbox()
        metrics["matte"][yaw]={**score,"bbox":box,"factors":obs["occlusion"]}
        if yaw==16:
            x,y,X,Y=box; crop=(x-10,y-10,X+10,Y+10)
            local_pairs=[("同姿态 · 白遮罩对照",white.crop(crop)),("刘海实际遮挡",normal.crop(crop))]
    sheet(out/"远侧眼局部.png",local_pairs,224)
    metrics["material"]=svg_bind_checks(page,m)
    assert metrics["material"]["root_cross_section_max_px"]<.001
    assert metrics["material"]["gradient_path_ctm_max"]<.001
    metrics["poses"]={str(t):obs for t,(obs,_) in samples.items()}
    return samples,metrics


def check(project, source, raster, out):
    out.mkdir(parents=True,exist_ok=True)
    model=json.loads(project.read_text(encoding="utf-8"))
    x,y,w,h=map(int,model["view"])
    pack(project,out/"编辑器.html","editor");pack(project,out/"播放器.html")
    command=json.loads((HERE/"examples/ear-edit.json").read_text(encoding="utf-8"))
    errors=[]
    with sync_playwright() as pw:
        with browser_for(pw) as b:
            raw=raw_svg(b.new_page(viewport={"width":w,"height":h}),source,model["view"])
            p=open_page(b,out/"播放器.html",(w,h));p.on("pageerror",lambda e:errors.append(str(e)))
            samples,result=exercise_runtime(p,model,out)
            result["roundtrip"]=check_roundtrip(project,source)
            neutral=samples[0][1];result["svg_rest"]=diff(raw,neutral)
            assert result["svg_rest"]["max_rgb"]==0
            neutral.save(out/"默认姿态.png")
            sheet(out/"原图与默认姿态.png",[("原始立绘",Image.open(raster).crop((x,y,x+w,y+h)).convert("RGB")),
                  ("输入 SVG 母版",raw),("编辑器原位",neutral)])
            ui=open_page(b,out/"编辑器.html",UI_SIZE,False);ui.add_style_tag(content=CAPTURE_CSS)
            ui.on("pageerror",lambda e:errors.append(str(e)))
            set_time(ui,1.2);edit_with_controls(ui,command["commands"])
            edited=art(ui,(w,h));result["edit_delta"]=diff(samples[1.2][1],edited)
            assert result["edit_delta"]["pixels_gt2"]>100
            box=ImageChops.difference(samples[1.2][1],edited).getbbox()
            l,t,r,B=box;detail=(l-10,t-10,r+10,B+10)
            sheet(out/"改稿局部.png",[("母版 · 1.20 秒",samples[1.2][1].crop(detail)),("改控制点与填色 · 1.20 秒",edited.crop(detail))],245)
            ui.locator("#editMode").click();ui.screenshot(path=out/"编辑器界面.png");ui.locator("#editMode").click()
            with ui.expect_download() as event: ui.locator("#save").click()
            saved=out/"界面保存.svgrig.json";event.value.save_as(saved)
        # New browser process and a fresh page, reopened via the same file input as a human.
        with browser_for(pw) as b:
            ui=open_page(b,out/"编辑器.html",UI_SIZE,False);ui.add_style_tag(content=CAPTURE_CSS)
            with ui.expect_file_chooser() as pick:ui.locator("#open").click()
            pick.value.set_files(saved);ui.wait_for_function("studio.snapshot().revision===2")
            result["reopen"]=diff(art(ui,(w,h)),edited)
            ui.locator("#undo").click()
            point_only=art(ui,(w,h));result["point_only"]=diff(samples[1.2][1],point_only)
            assert result["point_only"]["pixels_gt2"]>0
            ui.locator("#undo").click();result["undo_both"]=diff(art(ui,(w,h)),samples[1.2][1])
            ui.locator("#redo").click();ui.locator("#redo").click();result["redo_both"]=diff(art(ui,(w,h)),edited)
            assert all(result[k]["max_rgb"]==0 for k in ["reopen","undo_both","redo_both"])
            cli_project=out/"改稿.svgrig.json"
            if not cli_project.exists():
                shutil.copyfile(project,cli_project)
                subprocess.run(["node",str(HERE/"cli.mjs"),"apply",str(cli_project),str(HERE/"examples/ear-edit.json")],check=True,stdout=subprocess.DEVNULL)
            pack(cli_project,out/"改稿播放器.html")
            pl=open_page(b,out/"改稿播放器.html",(w,h))
            result["cli_player_vs_ui"]={}
            for ts in CHECK_TIMES:
                set_time(pl,ts);set_time(ui,ts)
                result["cli_player_vs_ui"][str(ts)]=diff(picture(screenshot(pl)),art(ui,(w,h)))
            assert all(v["max_rgb"]==0 for v in result["cli_player_vs_ui"].values())
    result["page_errors"]=errors
    assert not errors
    (out/"头部验证.json").write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding="utf-8")
    print(json.dumps({k:v for k,v in result.items() if k not in {"poses","cli_player_vs_ui"}},ensure_ascii=False))


if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__)
    for field in ["project","source","raster","out"]:ap.add_argument(field,type=Path)
    args=ap.parse_args();check(args.project,args.source,args.raster,args.out)
