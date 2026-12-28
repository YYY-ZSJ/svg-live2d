"""Measure a local review on the frozen visible points, excluding every point owned by a seed."""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE, browser_for, open_page, pack
from verify_structure import command, visible_scores, write
from vision_capture import grab

# Selected on the source image: hair, face, forearm and flower. These are local confirmations.
SEEDS=[(315,91,"hair"),(272,199,"face"),(477,438,"skin"),(58,254,"accessory")]


def evaluate(structure,codes,ids,ref,seeds):
    rows=visible_scores(structure,codes,ids,ref)["points"]
    subset=[r for r in rows if r["target"] not in seeds]
    correct=sum(r["prediction"]==r["reference"] for r in subset)
    unknown=sum(r["prediction"]=="unknown" for r in subset)
    return {"total":len(subset),"correct":correct,"wrong":len(subset)-correct-unknown,"abstained":unknown,"points":subset}


def edit_in_studio(project,work,expected):
    cli=["node",str(HERE/"cli.mjs")]
    process=subprocess.Popen([*cli,"serve",str(project),"0"],stdout=subprocess.PIPE,encoding="utf8")
    try:
        base=process.stdout.readline().strip()
        with sync_playwright() as api,browser_for(api) as browser:
            page=browser.new_page(accept_downloads=True);page.goto(base)
            page.wait_for_function("!!window.studio")
            before=page.evaluate("studio.snapshot()");revision=before["revision"]
            button=page.get_by_role("button",name="生成建议",include_hidden=True,exact=True)
            button.evaluate("el=>{el.closest('details').open=true;el.click()}")
            panel=button.locator('..');boxes=panel.locator('fieldset input')
            assert expected["localAppearanceReview"]["candidateCount"]>0
            boxes.first.wait_for(state="attached",timeout=120_000)
            assert page.evaluate("studio.snapshot().revision")==revision
            for box in boxes.all():box.evaluate('el=>el.click()')
            panel.locator('[data-apply]').evaluate('el=>el.click()')
            page.wait_for_function("n=>studio.snapshot().revision===n",arg=revision+1,timeout=20_000)
            after=page.evaluate("studio.snapshot().structure")
            suggestions=lambda s:{p["id"]:{k:v for k,v in p["appearanceSuggestion"].items() if k!='method'} for p in s["parts"] if "appearanceSuggestion" in p}
            assert suggestions(after)==suggestions(expected)
            for op,wanted in [("undo",before["structure"]),("redo",after)]:
                page.evaluate("op=>studio.dispatch({op})",op)
                assert page.evaluate("studio.snapshot().structure")==wanted
            with page.expect_download() as download:page.locator("#save").evaluate("el=>el.click()")
            saved=work/"reopened.json";download.value.save_as(saved);page.close()
            html=work/"reopened.html";pack(saved,html,"editor");reopened=open_page(browser,html,(640,560))
            assert reopened.evaluate("studio.snapshot().structure")==after
        return after
    finally:
        process.terminate();process.wait(timeout=10)


def verify(case):
    ref=json.loads((case/"reference.json").read_text("utf8"))
    model=import_project(case/"Magicgirl.svg");assert model["source"]["sha256"]==ref["sourceSha256"]
    cli=["node",str(HERE/"cli.mjs")]
    with tempfile.TemporaryDirectory() as tmp:
        work=Path(tmp);project=work/"source.json";write(project,model)
        out=work/"inferred.json"
        subprocess.run([*cli,"analyze",str(project),str(out)],check=True,stdout=subprocess.DEVNULL)
        initial=json.loads(out.read_text("utf8"))
        _,codes,ids=grab(project,model["view"],max(ref["rasterSize"]))
        frozen=json.loads((case/"score.json").read_text("utf8"))["methods"]["consensus"]["points"]
        assert visible_scores(initial,codes,ids,ref)["points"]==frozen
        reviewed=[{"xy":[x,y],"target":ids[int(codes[y,x])],"kind":kind} for x,y,kind in SEEDS]
        targets={r["target"] for r in reviewed}
        assert len(targets)==len(SEEDS)
        command(project,[{"op":"structure.import","value":initial}])
        command(project,[{"op":"structure.confirm","id":r["target"],"value":{"kind":r["kind"]},
                          "note":"局部判读原图的实色区域"} for r in reviewed])
        seed_model=json.loads(project.read_text("utf8"))["structure"]
        candidate=work/"assisted.json"
        subprocess.run([*cli,"review-paint",str(project),str(candidate)],check=True)
        expected=json.loads(candidate.read_text("utf8"));actual=edit_in_studio(project,work,expected)
        for p in actual["parts"]:
            if "appearanceSuggestion" in p:assert p["status"]=="candidate" and p["appearanceSuggestion"]["seed"] in targets
        baseline=evaluate(initial,codes,ids,ref,targets)
        assert evaluate(seed_model,codes,ids,ref,targets)==baseline
        result=evaluate(actual,codes,ids,ref,targets)
    return {"mode":"post-hoc assisted local review; no blind claim","sourceSha256":ref["sourceSha256"],
            "seeds":reviewed,"excludedPoints":len(frozen)-baseline["total"],"localReview":expected["localAppearanceReview"],
            "unassisted":baseline,"assisted":result,"confirmedBy":"Codex visual review","humanCorrectionSeconds":None,
            "uiAndCliAgree":True,"undoRedoAndReopen":True}


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("case",type=Path);args=parser.parse_args()
    report=verify(args.case);out=args.case/"assisted-results.json"
    out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf8",newline="\n")
    print({key:{k:v for k,v in report[key].items() if k!="points"} for key in ("unassisted","assisted")})
