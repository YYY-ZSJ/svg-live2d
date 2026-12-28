"""Exercise the editable SVG surface in a real Chromium document and inspect the rendered pixels."""
import argparse
import contextlib
import io
import json
import math
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

from observe import browser_for
from verify_head import sheet

HERE = Path(__file__).resolve().parent
PAGE = """<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0}
#art{width:400px;height:240px}#art svg{display:block}#panel{max-width:480px}</style>
<div id="art"></div><section id="panel"></section><script type="module">
import {modelingFixture} from './test_modeling_fixture.mjs';
import {curveFixture} from './test_modeling_curve_fixture.mjs';
import {mountModeling} from './modeling-runtime.mjs';
import {mountDrawing} from './runtime.mjs';
import {mountModelingPanel} from './modeling-panel.mjs';
import {planModeling} from './modeling-commands.mjs';
import {applyDataChange} from './change-data.mjs';
import {importDrawing} from './svg-dom.mjs';
import {indexTree} from './model.mjs';
let model=modelingFixture(), index=indexTree(model.source.svg), svg, draw, selected='seam', changes=[],point=0;
const remount=()=>{svg=importDrawing(art,model.source.svg,model.view);draw=mountModeling(svg,model);draw(model.pose);};
remount();const refresh=mountModelingPanel({host:panel,model:()=>model,index:()=>index,selected:()=>selected,
 select:id=>{selected=id;},svg:()=>svg,notify:m=>{window.message=m;},dispatch:c=>{
 const ds=planModeling(model,index,c);ds.forEach(d=>applyDataChange(model,d,'after'));changes.splice(point++,Infinity,ds);remount();refresh();}});
window.test={raw(){svg=importDrawing(art,model.source.svg,model.view);svg.getElementById('gold').style.display='none';},
 remount,pose:p=>draw({...model.pose,...p},{inspectGeometry:true}),save:()=>JSON.stringify(model),
 reopen:s=>{model=JSON.parse(s);index=indexTree(model.source.svg);remount();refresh();},
 edit(){index.get('textile')[1].fill='#1b447a';remount();},
 undo(){changes[--point].slice().reverse().forEach(d=>applyDataChange(model,d,'before'));remount();refresh();},
 redo(){changes[point++].forEach(d=>applyDataChange(model,d,'after'));remount();refresh();},
 cascade(){
 model=modelingFixture();model.source.svg.splice(2,0,['style',{},
 '#character > #sleeve > #textile{fill:#0389a1!important} #gold{display:none!important} #character > #hand > #ring{stroke:#412dbc}']);
 model.source.svg.push(['use',{id:'copy',href:'#sleeve',transform:'translate(18 85) scale(.5)'}]);
 const drawing=mountDrawing(art,model);svg=drawing.svg;draw=drawing.draw;
 },
 spring(){
 model=modelingFixture();model.rig.physics=[{id:'cuff-spring',target:'sleeve',driver:'bend',kind:'bend',root:[0,0],tip:[90,0],gain:.8,frequency:.85,damping:.4,limit:20,initial:'cycle'}];
 const drawing=mountDrawing(art,model);svg=drawing.svg;draw=drawing.draw;
 }, curves(){model=curveFixture();index=indexTree(model.source.svg);remount();refresh();},
 rootScreen:(q)=>{const p=new DOMPoint(...q).matrixTransform(svg.getScreenCTM()),b=art.getBoundingClientRect();return [p.x-b.x,p.y-b.y];},
 textile(){model=modelingFixture();index=indexTree(model.source.svg);remount();refresh();},
 animated:(p,t)=>draw({...model.pose,...p},{time:t,animation:true,inspectGeometry:true}),
 point:(id,x,y)=>{const m=svg.getElementById(id).getScreenCTM(),r=svg.getScreenCTM();const p=new DOMPoint(x,y).matrixTransform(m).matrixTransform(r.inverse());return [p.x,p.y];}};
</script>"""


class Handler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        if path.partition('?')[0] == '/svg-live2d/template/vector-art.mjs':
            return str(HERE.parent/'svg-live2d/template/vector-art.mjs')
        return super().translate_path(path)

    def do_GET(self):
        if self.path != "/":
            return super().do_GET()
        body = PAGE.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html;charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


@contextlib.contextmanager
def local_server():
    handler = partial(Handler, directory=str(HERE))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/"
        finally:
            server.shutdown()
            thread.join()


def picture(page):
    return Image.open(io.BytesIO(page.locator("#art").screenshot())).convert("RGB")


def rgb_at(img, p):
    return img.getpixel(tuple(round(v * 2) for v in p))


def warp(rest, posed, faces, p):
    for i, j, k in faces:
        a, b, c = (rest[z] for z in (i, j, k))
        x, y = p[0] - a[0], p[1] - a[1]
        ux, uy, vx, vy = b[0]-a[0], b[1]-a[1], c[0]-a[0], c[1]-a[1]
        area = ux*vy-uy*vx
        u, v = (x*vy-y*vx)/area, (ux*y-uy*x)/area
        if min(u, v, 1-u-v) >= -1e-8:
            return [posed[i][t]*(1-u-v)+posed[j][t]*u+posed[k][t]*v+(25, 50)[t] for t in (0, 1)]
    raise ValueError("采样点在网格外")


def exercise(page, output):
    page.wait_for_function("!!window.test")
    rest = picture(page)
    page.evaluate("test.raw()")
    assert ImageChops.difference(rest, picture(page)).getbbox() is None, "默认姿态未保留源像素"
    page.evaluate("test.remount()")
    pose = dict(turn=12, bend=35, smile=1, wardrobe=1)
    diag = page.evaluate("p=>test.pose(p)", pose)
    assert diag["meshes"]["sleeve"]["affine"] is False and diag["folded"] == {}
    full = picture(page)
    assert rgb_at(full, (172, 87)) == (206, 54, 60) and rgb_at(rest, (172, 87)) == (41, 131, 129)
    assert diag["slots"] == {"wardrobe": "ochre"}
    assert page.locator("#badge").evaluate("n=>[...n.children].map(c=>c.id)") == ["teal", "fixed", "red"]
    project = json.loads(page.evaluate("test.save()"))
    mesh = project["rig"]["skins"][0]["mesh"]
    vertices = diag["meshes"]["sleeve"]["vertices"]
    errors = []
    for p in [(9, 5), (28, 7), (36, 4), (59, 6), (65, 4), (69, 6), (87, 6)]:
        q = warp(mesh["vertices"], vertices, mesh["triangles"], p)
        original = rgb_at(rest, [p[0]+25, p[1]+50])
        target = rgb_at(full, q)
        errors.append(max(abs(a-b) for a, b in zip(original, target)))
    assert max(errors) <= 7, ("织物渐变或三角接缝出现错误", errors)
    for p in [(25, -19), (32, 19), (64, 18)]:
        q = warp(mesh["vertices"], vertices, mesh["triangles"], p)
        assert rgb_at(full, q) == (244, 240, 232), ("裁剪区域渗色", p, q)
    # The hand and its nested rigid ring use the same bone without doubling the parent's matrix.
    lower = diag["bones"]["lower"]
    wrist = [lower[4]+lower[0]*49, lower[5]+lower[1]*49]
    hand = page.evaluate("test.point('hand',0,0)")
    ring = page.evaluate("test.point('ring',0,0)")
    expected = [wrist[0]+lower[0]*2-lower[2], wrist[1]+lower[1]*2-lower[3]]
    assert math.dist(wrist, hand) < 1e-5 and math.dist(expected, ring) < 1e-5
    page.evaluate("test.pose({})")
    assert ImageChops.difference(rest, picture(page)).getbbox() is None
    # Re-evaluate more than one complete loop, including sampling time out of sequence.
    for i in list(range(25)) + list(reversed(range(25))):
        t = math.sin(math.pi*i/24)**2
        report = page.evaluate("p=>test.pose(p)", {k: v*t for k, v in pose.items()})
        assert not report["folded"], i
    page.evaluate("test.pose({})")
    assert ImageChops.difference(rest, picture(page)).getbbox() is None
    panel = page.locator("#panel")
    panel.get_by_text("参数形状、骨骼与附件").click()
    panel.get_by_label("建模类别").select_option("constraint")
    panel.get_by_role("button", name="新建", exact=True).click()
    cmd = {"op": "constraint.set", "value": {"id": "reach", "type": "ik", "bones": ["upper", "lower"], "target": [102, 70]}}
    panel.get_by_label("建模命令").fill(json.dumps(cmd))
    panel.get_by_role("button", name="应用配置").click()
    page.wait_for_function("JSON.parse(test.save()).rig.constraints.length===2")
    assert page.evaluate("test.pose({}).constraintError.reach") < 1e-7
    ik = picture(page)
    page.evaluate("test.undo()")
    assert ImageChops.difference(rest, picture(page)).getbbox() is None
    page.evaluate("test.redo()")
    assert ImageChops.difference(ik, picture(page)).getbbox() is None
    page.evaluate("test.reopen(test.save())")
    assert ImageChops.difference(ik, picture(page)).getbbox() is None
    page.evaluate("test.undo();test.edit();test.pose({turn:12,bend:35,smile:1,wardrobe:1})")
    edited = picture(page)
    assert rgb_at(edited, warp(mesh["vertices"], vertices, mesh["triangles"], [28, 7])) == (27, 68, 122)
    page.evaluate("test.cascade()")
    pose.pop("turn")
    report = page.evaluate("p=>test.pose(p)", pose)
    posed = report["modeling"]["meshes"]["sleeve"]["vertices"]
    styled = picture(page)
    q = warp(mesh["vertices"], posed, mesh["triangles"], [25, 7])
    assert rgb_at(styled, q) == (3, 137, 161), (q,rgb_at(styled,q),page.locator("#textile").evaluate("e=>[e.outerHTML,getComputedStyle(e).fill]"))
    assert rgb_at(styled, [(q[0]-25)*.5+18, (q[1]-50)*.5+85]) == (3, 137, 161), "use 实例没有继承形变和直接子选择器"
    assert page.locator("#copy").get_attribute("href") != "#sleeve"
    assert page.locator("#gold").evaluate("e=>getComputedStyle(e).display") != "none"
    assert page.locator("#ring").evaluate("e=>getComputedStyle(e).stroke") == "rgb(65, 45, 188)"
    page.evaluate("test.pose({})")
    assert page.locator("#copy").get_attribute("href") == "#sleeve"
    assert page.locator("#gold").evaluate("e=>getComputedStyle(e).display") == "none"
    page.evaluate("test.spring()")
    static = page.evaluate("p=>test.pose(p)", pose)["modeling"]["meshes"]["sleeve"]["vertices"]
    dynamic = page.evaluate("p=>test.animated(p,0.75)", pose)
    with_inertia = dynamic["modeling"]["meshes"]["sleeve"]["vertices"]
    spring_delta = max(math.dist(a,b) for a,b in zip(static,with_inertia))
    assert spring_delta > 1 and abs(dynamic["physics"][0]["offset"]) > 1
    bent = picture(page)
    for p in [(28,7),(64,7)]:
        source = rgb_at(rest, [p[0]+25,p[1]+50])
        color = rgb_at(bent, warp(mesh["vertices"],with_inertia,mesh["triangles"],p))
        assert max(abs(a-b) for a,b in zip(source,color)) <= 5
    assert rgb_at(bent, warp(mesh["vertices"],with_inertia,mesh["triangles"],[28,18])) == (244,240,232)
    page.evaluate("test.animated({},2.7)")
    page.evaluate("p=>test.animated(p,0.75)", pose)
    assert ImageChops.difference(bent, picture(page)).getbbox() is None
    page.evaluate("test.curves()")
    fork = picture(page)
    branch_error = 0
    curve_reports = []
    fork_poses=[]
    for wind in [0, .3, 1, .4, -.5, -1, 0]:
        observed = page.evaluate("w=>test.pose({wind:w})",wind)
        assert not observed["folded"], observed["folded"]
        branch_error=max(branch_error,*observed["seams"].values())
        curve_reports.append(observed)
        if abs(wind)==1: fork_poses.append(picture(page))
    assert branch_error < 1e-6 and ImageChops.difference(fork,picture(page)).getbbox() is None
    def fork_color(im,point):
        return im.getpixel(tuple(round(v) for v in page.evaluate("p=>test.rootScreen(p)",point)))
    interior_error=0;worst=None
    trunk_at_rest=curve_reports[0]["meshes"]["hair-base"]["vertices"]
    def interior(row,i):
        return [row[i][k]*.27+row[i+1][k]*.73 for k in (0,1)]
    for im,obs in zip(fork_poses,[curve_reports[2],curve_reports[5]]):
        va = obs["meshes"]["hair-fine"]["vertices"]
        # Inspect the painted interior just before and after the joined root, including the shared edge.
        vb = obs["meshes"]["hair-base"]["vertices"]
        seam = [(va[0][i]+va[1][i])/2 for i in (0,1)]
        for pos in [seam,[(seam[j]*.95+.05*vb[-3][j]) for j in (0,1)],[(seam[j]*.9+.1*va[4][j]) for j in (0,1)]]:
            assert fork_color(im,pos)[2] < 207, ("分叉截面露白",pos,fork_color(im,pos))
        for i in range(2,len(vb)-2,2):
            expected=fork_color(fork,interior(trunk_at_rest,i));actual=fork_color(im,interior(vb,i))
            error=max(abs(a-b) for a,b in zip(expected,actual))
            if error>interior_error:interior_error,worst=error,(i,expected,actual,interior(vb,i))
    assert interior_error<12, ("共享三角内部出现栅格缝",interior_error,worst)
    panel.get_by_label("建模类别").select_option("curve")
    panel.get_by_label("建模条目").select_option("upper")
    panel.get_by_text("图上编辑骨点与网格").click()
    handle = panel.locator('[data-model-handles] [data-handle="2"]').bounding_box()
    x,y = handle["x"]+handle["width"]/2,handle["y"]+handle["height"]/2
    prior = json.loads(page.evaluate("test.save()"))["rig"]["curves"][1]["spine"][2]
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+4,y-4);page.mouse.up()
    moved=json.loads(page.evaluate("test.save()"))["rig"]["curves"][1]["spine"][2]
    assert math.dist(prior,moved) > .5, (prior,moved,page.evaluate("window.message"))
    page.evaluate("test.undo()")
    assert json.loads(page.evaluate("test.save()"))["rig"]["curves"][1]["spine"][2] == prior
    page.evaluate("test.textile()")
    panel.get_by_label("建模类别").select_option("skeleton")
    panel.get_by_label("建模条目").select_option("lower")
    tip = panel.locator('[data-model-handles] [data-handle="tip"]')
    tip.scroll_into_view_if_needed()
    box = tip.bounding_box(); x,y=box["x"]+box["width"]/2,box["y"]+box["height"]/2
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x-7,y+9);page.mouse.up()
    changed_bone=json.loads(page.evaluate("test.save()"))["rig"]["bones"][1]
    assert 0 < changed_bone["angle"] < 40 and changed_bone["length"] < 49
    panel.get_by_label("建模类别").select_option("skin")
    panel.get_by_label("建模条目").select_option("woven")
    vertex_handle=panel.locator('[data-model-handles] [data-handle="3"]')
    vertex_handle.click()
    panel.get_by_label("权重骨骼").select_option("upper")
    panel.get_by_label("顶点骨权重").fill(".25")
    panel.get_by_role("button",name="设置顶点权重").click()
    weighted=json.loads(page.evaluate("test.save()"))["rig"]["skins"][0]["vertexWeights"][3]
    assert weighted=={"upper":.25,"lower":.75}
    panel.get_by_label("建模类别").select_option("form")
    panel.get_by_label("建模条目").select_option("bulge")
    panel.get_by_label("smile",exact=True).select_option("1")
    panel.get_by_label("bend",exact=True).select_option("35")
    dot=panel.locator('[data-model-handles] [data-handle="6"]')
    dot.scroll_into_view_if_needed()
    box=dot.bounding_box();x,y=box["x"]+box["width"]/2,box["y"]+box["height"]/2
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+6,y-5);page.mouse.up()
    assert abs(json.loads(page.evaluate("test.save()"))["rig"]["forms"][0]["keys"][0]["value"]["offsets"][6][0])>1
    if output:
        output.mkdir(parents=True, exist_ok=True)
        sheet(output/"fork.png",[("静止分叉",fork),("正向弯曲",fork_poses[0]),("反向弯曲",fork_poses[1])],width=260)
        sheet(output/"costume.png",[("静止袖面",rest),("骨骼与修形",full),("同目标惯性",bent),("双骨 IK",ik)],width=230)
    return {"frames_checked": 50, "max_gradient_channel_error": max(errors), "max_hand_position_error": math.dist(wrist, hand), "spring_mesh_vertex_shift": spring_delta,
            "mesh_triangles": len(mesh["triangles"]), "fork_shared_edge_max_px":branch_error,"fork_interior_max_channel_error":interior_error,"curve_drag_user_units":math.dist(prior,moved),
            "rest_reopen_undo_redo_pixels": "identical"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    with local_server() as url, sync_playwright() as api, browser_for(api) as browser:
        page = browser.new_page(viewport={"width": 640, "height": 720})
        page.on("pageerror", lambda msg: print("Browser:", msg))
        page.goto(url)
        result=exercise(page, args.output);result["browser"]=browser.version
        if args.output:
            (args.output/"browser.json").write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding="utf-8")
        print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
