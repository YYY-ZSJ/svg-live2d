"""Verify the authored pink SVG project through the packed offline editor and player."""
import argparse
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path
from statistics import median
from time import perf_counter

from playwright.sync_api import sync_playwright

from observe import HERE, browser_for, open_page, pack, screenshot
from verify_head import diff, picture, sheet

SIZE = (561, 701)
PEAKS = (0, 24, 48, 72)
FPS = 24
HEART_POINTS = [(597, 1058), (601, 1063), (607, 1063), (612, 1065), (615, 1069), (606, 1072)]


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def frame_inputs(page, heart, points):
    return page.evaluate("""({heart,points})=>{
      const s=document.querySelector('#drawing>svg'),n=s.getElementById(heart),leg=s.getElementById('leg_front');
      const ref=n.getScreenCTM(),local=leg.getScreenCTM().inverse().multiply(ref);
      const pick=([x,y])=>{const p=new DOMPoint(x,y).matrixTransform(ref),el=document.elementFromPoint(p.x,p.y);
        return {xy:[p.x,p.y],owner:el?.id===heart?'heart':(el?.closest('[data-model-surface]')?.getAttribute('data-model-surface')??el?.id)};};
      const b=n.getBBox();let hidden=0,visible=0;const unexpected=[];
      for(let y=Math.ceil(b.y)+1;y<b.y+b.height;y+=3) for(let x=Math.ceil(b.x)+1;x<b.x+b.width;x+=3){
        if(![[0,0],[-1,0],[1,0],[0,-1],[0,1]].every(([a,b])=>n.isPointInFill(new DOMPoint(x+a,y+b))))continue;
        const p=new DOMPoint(x,y).matrixTransform(ref),hit=document.elementFromPoint(p.x,p.y);
        if(hit?.closest('#skirt,[data-model-surface="skirt"]'))hidden++;
        else if(leg.contains(hit))visible++;
        else unexpected.push([x,y,hit?.id]);
      }
      return {local:[local.a,local.b,local.c,local.d,local.e,local.f],points:points.map(pick),hidden,visible,unexpected};
    }""", {"heart": heart, "points": points})


def raw_picture(page, source):
    page.evaluate("""xml=>{
        const o=new DOMParser().parseFromString(xml||studio.source(),'image/svg+xml').documentElement;
        o.setAttribute('width','100%');o.setAttribute('height','100%');document.querySelector('#drawing').replaceChildren(document.importNode(o,true));}""", source)
    return picture(screenshot(page))


def extremity_checks(page, hand_bound=False):
    if hand_bound:
        page.evaluate("""studio.dispatch({op:'skin.set',value:{id:'diagnostic-hand-attachment',target:'fringe_9',weights:{'left-wrist':1}}})""")
    errors = []
    inactive = 0
    hand_errors = []
    for yaw in (-12, 12):
        for pitch in (-7, 7):
            for sign in (-1, 1):
                pose = dict(yaw=yaw,pitch=pitch,roll=sign*3,sway=-sign*2,gesture=sign*4)
                frame = page.evaluate("""p=>{
                  const obs=studio.preview(p),s=document.querySelector('#drawing>svg'),source=s.getElementById('fringe_9');
                  const owner=s.querySelector('[mask]'),use=owner&&s.getElementById(owner.getAttribute('mask').slice(5,-1))?.querySelector('use');
                  const wrist=new DOMMatrix(obs.modeling.bones['left-wrist']).translate(-352,-428);
                  const expectedHand=DOMMatrix.fromMatrix(s.getScreenCTM()).multiply(wrist),actualHand=s.getElementById('hand_left').getScreenCTM();
                  const dist=(p,m,n)=>{const a=p.matrixTransform(m),b=p.matrixTransform(n);return Math.hypot(a.x-b.x,a.y-b.y);};
                  const hand=Math.max(...[[352,428],[322,238],[380,271]].map(x=>dist(new DOMPoint(...x),expectedHand,actualHand)));
                  if(!use)return {hand,active:false};
                  const ref=source.getScreenCTM(),local=source.parentElement.getScreenCTM().inverse().multiply(ref);
                  const projected=DOMMatrix.fromMatrix(owner.getScreenCTM()).multiply(use.transform.baseVal.consolidate()?.matrix??new DOMMatrix()).multiply(local);
                  return {hand,active:true,error:Math.max(...[[476.5,138],[603,313],[586,365]].map(q=>dist(new DOMPoint(...q),projected,ref)))};
                }""", pose)
                hand_errors.append(frame["hand"])
                if yaw < 0:
                    assert not frame["active"]
                    inactive += 1
                else:
                    assert frame["active"]
                    errors.append(frame["error"])
    if hand_bound:
        page.evaluate("studio.dispatch({op:'undo'})")
    assert max(errors) < .0006 and max(hand_errors) < .001, (errors, hand_errors)
    return {"active_extremes":len(errors),"inactive_extremes":inactive,"max_mask_strand_error_screen_px":max(errors),
            "max_wrist_attachment_error_screen_px":max(hand_errors)}


def save_film(page, project, out):
    first = None
    peak_images = []
    max_angle = max_velocity = max_seam = max_error = 0
    clean_samples = covered = 0
    covered_grid = visible_grid = 0
    finger = project["inspection"]["checks"]["heart"]
    player = ["ffmpeg", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", str(FPS), "-i", "-",
              "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264", "-crf", "19", "-pix_fmt", "yuv420p", str(out/"combined.mp4")]
    timings = []
    with subprocess.Popen(player, stdin=subprocess.PIPE) as pipe:
        for i in range(FPS*4):
            t = i/FPS
            tic = perf_counter()
            report = page.evaluate("t=>studio.seek(t)", t)
            probe = frame_inputs(page, finger, HEART_POINTS)
            assert not probe["unexpected"], (i, probe["unexpected"])
            covered_grid += probe["hidden"]
            visible_grid += probe["visible"]
            data = screenshot(page)
            timings.append((perf_counter()-tic)*1000)
            im = picture(data)
            pipe.stdin.write(data)
            if first is None:
                first = im
                reference = [im.getpixel(tuple(int(v) for v in s["xy"])) for s in probe["points"]]
            if i in PEAKS:
                peak_images.append(im)
            assert not report["modeling"]["folded"], i
            max_seam = max(max_seam, report["rootError"])
            max_angle = max(max_angle, *(abs(s["offset"]) for s in report["physics"]))
            max_velocity = max(max_velocity, *(abs(s["velocity"]) for s in report["physics"]))
            assert max(abs(x-y) for x, y in zip(probe["local"], (1,0,0,1,0,0))) < 1e-8
            for ref, sample in zip(reference, probe["points"]):
                if sample["owner"] == "skirt":
                    covered += 1
                    continue
                assert sample["owner"] == "heart", (i, sample)
                rgb = im.getpixel(tuple(int(v) for v in sample["xy"]))
                max_error = max(max_error, max(abs(a-b) for a, b in zip(ref,rgb)))
                clean_samples += 1
        pipe.stdin.close()
        assert pipe.wait() == 0
    page.evaluate("studio.seek(4)")
    loop = diff(first, picture(screenshot(page)))
    assert loop["max_rgb"] == 0, loop
    assert clean_samples > 450 and max_error < 17 and covered_grid > 0, (max_error, clean_samples,covered_grid)
    assert max_seam < 1e-6 and max_angle > .5 and max_velocity > 1
    sheet(out/"poses.jpg", [(s,p) for s,p in zip(("循环起点","右转、闭眼","中间姿态","左转、闭眼"),peak_images)], width=220)
    crops = [im.crop((207,380,421,570)) for im in peak_images]
    sheet(out/"hem-heart.jpg", list(zip(("原位","裙左、腿右","回经中位","裙右、腿左"),crops)), width=210)
    return {"frames": FPS*4, "fps": FPS, "loop": loop, "heart": {"material_probes": clean_samples,
            "covered_by_authored_skirt": covered, "max_visible_rgb_error": max_error,
            "interior_grid_visible":visible_grid,"interior_grid_occluded_by_real_skirt":covered_grid},
            "hair_root_max_local_units": max_seam, "ribbon_peak_inertial_degrees": max_angle,
            "ribbon_peak_speed_deg_s": max_velocity, "seek_plus_readback_median_ms": round(median(timings),1)}, peak_images


def verify_edit(browser, project, base, editor, work):
    page = open_page(browser, editor, SIZE)
    id_ = project["inspection"]["checks"]["heart"]
    cmd = {"op": "style", "id": id_, "name": "fill", "value": "#7445a4"}
    page.evaluate("studio.seek(1)")
    assert diff(base, picture(screenshot(page)))["max_rgb"] == 0
    page.evaluate("c=>studio.dispatch(c)", cmd)
    changed = picture(screenshot(page))
    assert diff(base, changed)["pixels_gt2"] > 40
    saved = work/"saved.json"
    saved.write_text(page.evaluate("JSON.stringify(studio.snapshot())"), encoding="utf-8")
    page.evaluate("studio.dispatch({op:'undo'})")
    assert diff(base, picture(screenshot(page)))["max_rgb"] == 0
    page.evaluate("studio.dispatch({op:'redo'})")
    assert diff(changed, picture(screenshot(page)))["max_rgb"] == 0
    page.close()
    packed = work/"saved-player.html"
    pack(saved, packed)
    fresh = open_page(browser, packed, SIZE)
    fresh.evaluate("studio.seek(1)")
    result = diff(changed, picture(screenshot(fresh)))
    assert not result["max_rgb"], result
    fresh.close()
    return {"same_pose_edited_pixels": diff(base, changed)["pixels_gt2"], "undo_redo_pixels":"identical", "reopened_player":result}


def verify(project_file, out, source):
    out.mkdir(parents=True, exist_ok=True)
    project = json.loads(project_file.read_text(encoding="utf-8"))
    if source:
        assert sha(source) == project["source"]["sha256"]
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
        work = Path(tmp)
        rebuilt = work/"rebuilt.json"
        subprocess.run(["node", str(HERE/"examples/pink-costume.mjs"), str(project_file), str(rebuilt)], check=True)
        assert rebuilt.read_bytes() == project_file.read_bytes()
        editor = work/"editor.html"
        player = work/"player.html"
        pack(project_file, editor, "editor")
        pack(project_file, player)
        p = open_page(browser, player, SIZE)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.evaluate("studio.preview({})")
        neutral = picture(screenshot(p))
        raw = raw_picture(p, source.read_text(encoding="utf-8") if source else None)
        rest = diff(raw, neutral)
        assert rest["max_rgb"] == 0, rest
        p.close()
        p = open_page(browser, player, SIZE)
        p.on("pageerror", lambda e: errors.append(str(e)))
        result, peaks = save_film(p, project, out)
        result["fringe_and_wrist"]=extremity_checks(p)
        result["temporary_hand_bound_foreground"]=extremity_checks(p,hand_bound=True)
        p.evaluate("studio.preview({yaw:12,pitch:7,roll:-3,sway:2,hem:-22.44,thigh:16.83,blink:0})")
        open_eye = picture(screenshot(p)).crop((245,133,330,183))
        p.evaluate("studio.preview({yaw:12,pitch:7,roll:-3,sway:2,hem:-22.44,thigh:16.83,blink:1})")
        shut_eye = picture(screenshot(p)).crop((245,133,330,183))
        eye = diff(open_eye,shut_eye); assert eye["pixels_gt2"] > 90
        sheet(out/"blink.jpg", [("同姿态睁眼",open_eye),("同姿态闭眼",shut_eye)], width=208)
        result.update({"rest":rest, "rest_reference":"independent input SVG" if source else "project editable source SVG",
                       "eye_roi":eye,"edit":verify_edit(browser,project,peaks[1],editor,work),
                       "file_sha256":sha(project_file),"source_sha256":project["source"]["sha256"],
                       "video_sha256":sha(out/"combined.mp4"),"browser":browser.version,"viewport":list(SIZE),"page_errors":errors})
        assert not errors
    (out/"verification.json").write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps(result,ensure_ascii=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out",type=Path)
    parser.add_argument("--project",type=Path,default=HERE/"examples/pink-costume.svgrig.json")
    parser.add_argument("--source",type=Path,help="可选的独立原始 1122×1402 SVG")
    a=parser.parse_args();verify(a.project,a.out,a.source)
