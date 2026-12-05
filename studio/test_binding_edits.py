"""Mouse-ear source edits, stale-anchor control, transformed SVG parent and offline player regression."""
import argparse
import copy
import hashlib
import io
import json
import re
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright

from observe import HERE, browser_for, open_page, pack, screenshot
from verify_head import diff, picture, sheet

MOUSE = HERE / "examples/mouse-head.svgrig.json"
TIMES = [0, .85, 1.02, 1.2, 3.55, 5]
EYE, STRAND = "eyeL", "hair_back_L1"
APERTURE, LASH, HAIR = "native-path-1105", "native-path-1149", "native-path-366"
COMMANDS = [
    {"op": "point", "id": APERTURE, "index": 19, "x": 247.1, "y": 426.2},
    {"op": "point", "id": LASH, "index": 9, "x": 261.3, "y": 386.1},
    {"op": "point", "id": HAIR, "index": 0, "x": 284, "y": 328},
    {"op": "point", "id": HAIR, "index": 141, "x": 86, "y": 387},
]


def put(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return path


def drawing(browser, folder, name, data, size, mode="player"):
    src = data if isinstance(data, Path) else put(folder / (name + ".json"), data)
    html = folder / (name + ".html")
    pack(src, html, mode)
    return open_page(browser, html, size)


def capture(page, time):
    page.evaluate("t=>studio.seek(t)", time)
    return picture(screenshot(page))


def local_rect(page, target, size):
    if target == STRAND:
        x,y = page.evaluate("""id=>{const el=document.querySelector('#drawing svg').getElementById(id);
          const s=studio.snapshot().rig.strands.find(s=>s.target===id);
          const p=new DOMPoint(...s.tip).matrixTransform(el.getScreenCTM());return [p.x,p.y];}""", target)
        return (max(0,int(x)-25),max(0,int(y)-28),min(size[0],int(x)+90),min(size[1],int(y)+50))
    box = page.locator("#drawing [id='" + target + "']").bounding_box()
    return (max(0, int(box["x"]) - 14), max(0, int(box["y"]) - 14),
            min(size[0], int(box["x"] + box["width"]) + 15), min(size[1], int(box["y"] + box["height"]) + 15))


def anchors(page):
    return page.evaluate("""async()=>{const {sourceSpaces,resolveRest}=await import('studio/binding-anchors.mjs');
        const {indexTree}=await import('studio/model.mjs'),m=studio.snapshot(),s=sourceSpaces(m.source.svg),i=indexTree(m.source.svg);
        const eye=resolveRest('eye',m.rig.eyes[0],i,s),strand=resolveRest('strand',m.rig.strands[0],i,s);
        return {upper:eye.restUpper[4],closed:eye.closedAnchors[1],root:strand.root,tip:strand.tip};}""")


def nested_copy(model):
    doc = copy.deepcopy(model)
    members = doc["rig"]["eyes"][0]["members"]
    wrapped = set(members["upper"] + members["iris"])

    def visit(node):
        for pos, child in enumerate(node[2:], 2):
            if not isinstance(child, list):
                continue
            if child[1].get("id") in wrapped:
                child[1]["transform"] = "scale(0.5 0.5) " + child[1].get("transform", "")
                node[pos] = ["g", {"transform": "scale(2 2)"}, child]
            else:
                visit(child)
    visit(doc["source"]["svg"])
    return doc


def reject(page, command, expected):
    observed = page.evaluate("""cmd=>{const before=studio.snapshot().revision;
      try{studio.dispatch(cmd);return null;}catch(e){return {sameRevision:before===studio.snapshot().revision,message:e.message};}}""", command)
    assert observed and observed["sameRevision"] and expected in observed["message"], observed
    return observed["message"]


def historical_player(browser, tmp, revision, size):
    if not re.fullmatch("[a-f0-9]{7,40}", revision):
        raise ValueError("需要完整或缩短的 Git 提交哈希")
    repo = HERE.parent
    files = subprocess.check_output(["git", "ls-tree", "-r", "--name-only", revision, "studio"], cwd=repo, encoding="utf-8").splitlines()
    entries = [f for f in files if f.count("/") == 1 and f.endswith((".mjs", ".html", ".css"))]
    archive = subprocess.check_output(["git", "archive", "--format=zip", revision, *entries], cwd=repo)
    old = tmp / "baseline-code"
    with zipfile.ZipFile(io.BytesIO(archive)) as bundle:
        bundle.extractall(old)
    path = tmp / "historical.html"
    subprocess.run(["node", old/"studio/cli.mjs", "pack", tmp/"nested.json", path, "player"], check=True, stdout=subprocess.DEVNULL)
    return open_page(browser,path,size)


def topology(page, source_anchor):
    path = page.evaluate("id=>document.querySelector('#drawing svg').getElementById(id).getAttribute('d')", HAIR)
    edit = {"op":"attr", "id":HAIR, "name":"d", "value":path+" M86 387 l6 -1 -2 3 z"}
    error = reject(page, edit, "binding.rebind")
    assert page.evaluate("id=>document.querySelector('#drawing svg').getElementById(id).getAttribute('d')", HAIR) == path
    wrong = reject(page, {"op":"binding.rebind","kind":"strand","id":STRAND,"sourceIds":[APERTURE]}, "所属")
    page.evaluate("c=>studio.dispatch(c)", {"op":"batch","commands":[edit,{"op":"binding.rebind","kind":"strand",
        "id":STRAND,"sourceIds":[HAIR],"rest":{"root":source_anchor["root"],"tip":source_anchor["tip"]}}]})
    assert anchors(page)["tip"] == source_anchor["tip"]
    remove = reject(page, {"op":"delete","id":HAIR}, "绑定")
    return {"topologyRejected":error, "wrongOwnerRejected":wrong, "deleteRejected":remove, "transactionRebound":True}


def legacy_changes(page, original):
    # These are alternative normal editing entry points for the same source geometry.
    path=page.evaluate("id=>document.querySelector('#drawing svg').getElementById(id).getAttribute('d')", HAIR)
    updated=re.sub(r"^\s*M\s*281(?:\.0+)?[\s,]+330(?:\.0+)?", "M283 334", path, count=1)
    assert updated!=path
    for command,delta in [({"op":"attr","id":HAIR,"name":"d","value":updated},[2,4]),
                          ({"op":"transform","id":HAIR,"value":"translate(1 2)"},[1,2])]:
        page.evaluate("c=>studio.dispatch(c)",command)
        p=anchors(page)["root"]
        assert [v-u for v,u in zip(p,original["root"])]==delta
        page.evaluate("studio.dispatch({op:'undo'})")
        assert anchors(page)==original


def check(out=None, baseline_rev=None):
    m = json.loads(MOUSE.read_text(encoding="utf-8"))
    size = tuple(m["view"][2:])
    result = {"sourceProjectSHA256": hashlib.sha256(MOUSE.read_bytes()).hexdigest(), "view": m["view"], "commands": COMMANDS}
    if out:
        out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as api, browser_for(api) as browser:
        temp = Path(temp)
        baseline = drawing(browser,temp,"before",MOUSE,size)
        editor = drawing(browser,temp,"edit",MOUSE,size,"editor")
        start = anchors(baseline)
        legacy_changes(baseline,start)
        result["legacyFirstEdit"]={"wholePathAttribute":True,"localTransform":True}
        editor.evaluate("commands=>studio.dispatch({op:'batch',commands})", COMMANDS)
        current = anchors(editor)
        assert [b-a for a,b in zip(start["root"],current["root"])] == [3,-2]
        assert [b-a for a,b in zip(start["tip"],current["tip"])] == [0,10]
        assert abs(current["upper"][1]-start["upper"][1]+6)<1e-8
        assert abs(current["closed"][2]-start["closed"][2]-7)<1e-8
        result["anchors"] = {"before":start,"after":current}
        with editor.expect_download() as download:
            editor.locator("#save").evaluate("el=>el.click()")
        saved = temp / "saved.json"
        download.value.save_as(saved)
        reopened = drawing(browser,temp,"reopened",saved,size)
        stale = json.loads(saved.read_text(encoding="utf-8"))
        del stale["rig"]["eyes"][0]["anchors"], stale["rig"]["strands"][0]["anchors"]
        frozen = drawing(browser,temp,"frozen",stale,size)
        scores, evidence = {}, {}
        for t in TIMES:
            original, authored, old = capture(baseline,t),capture(reopened,t),capture(frozen,t)
            assert diff(authored,capture(editor,t))["max_rgb"] == 0
            row = {}
            for label, target in [("eyelid",APERTURE),("strand",STRAND)]:
                rect = local_rect(baseline,target,size)
                crops = [img.crop(rect) for img in (original,old,authored)]
                impact = diff(crops[1],crops[2])["pixels_gt2"]
                row[label] = {"roi":rect,"sourceEdit":diff(crops[0],crops[2]),"staleVsRebound":impact}
                if label not in evidence or impact > evidence[label][0]:
                    evidence[label]=(impact,t,crops)
            scores[str(t)] = row
        result["keyframes"] = scores
        assert all(e[0] > 10 for e in evidence.values()), {label:e[:2] for label,e in evidence.items()}
        if out:
            for label,(_,t,crops) in evidence.items():
                sheet(out/(label+".png"),[(title+" "+str(t)+" s",im) for title,im in zip(("原稿","改稿 · 旧锚","改稿 · 新锚"),crops)],245)
        again = drawing(browser,temp,"history",saved,size,"editor")
        for op, reference in [("undo",baseline),("redo",reopened)]:
            again.evaluate("op=>studio.dispatch({op})", op)
            assert diff(capture(again,1.2),capture(reference,1.2))["max_rgb"] == 0
        result["topology"] = topology(again,current)
        result["reopenedEditorPlayerExact"] = True
        nested = drawing(browser,temp,"nested",nested_copy(m),size)
        historic = historical_player(browser,temp,baseline_rev,size) if baseline_rev else None
        nested_scores,old_scores = {},{}
        for k in [0,.6,1]:
            for page in (baseline,nested,historic) if historic else (baseline,nested):
                page.evaluate("blink=>studio.preview({blink,yaw:12,pitch:-5})",k)
            neutral,now=picture(screenshot(baseline)),picture(screenshot(nested))
            nested_scores[str(k)]=diff(neutral,now)
            if historic:
                previous=picture(screenshot(historic))
                old_scores[str(k)]=diff(neutral,previous)
                if k==.6 and out:
                    roi=local_rect(baseline,APERTURE,size)
                    sheet(out/"nested-eye.png",[("等价原图",neutral.crop(roi)),("旧版",previous.crop(roi)),("修订版",now.crop(roi))],245)
        limit = nested_scores["0"]["pixels_gt2"]+65
        assert all(row["pixels_gt2"]<=limit for row in nested_scores.values()),nested_scores
        result["equivalentSvgTransform"] = nested_scores
        if historic:
            result["baseline"]={"commit":baseline_rev,"equivalentSvgTransform":old_scores}
        if out:
            (out/"results.json").write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding="utf-8")
    return result


class BindingEditTests(unittest.TestCase):
    def test_mouse_edits(self):
        check()


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--evidence",type=Path)
    parser.add_argument("--baseline-rev",help="用指定旧提交独立打包并比较等价嵌套眼部")
    args=parser.parse_args()
    print(json.dumps(check(args.evidence,args.baseline_rev),ensure_ascii=False,indent=2))
