"""Independent raw SVG import, draft preview and live editor/CLI contract on the crystal character."""
import argparse
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError

from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,open_page,pack,screenshot
from verify_head import picture,diff,raw_svg
from import_svg import import_project

def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);args=ap.parse_args()
    out=args.output;out.mkdir(parents=True,exist_ok=True)
    source=HERE.parent/'toolkit/example/character.svg';template=HERE/'examples/crystal.svgrig.json'
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        work=Path(tmp);project=work/'crystal.json';project.write_bytes(template.read_bytes())
        m=json.loads(project.read_text('utf8'));html=work/'editor.html';pack(project,html,'editor')
        p=open_page(browser,html,(256,256));raw=browser.new_page(viewport={"width":256,"height":256})
        original=raw_svg(raw,source,m["view"]);neutral=diff(original,picture(screenshot(p)));assert neutral["max_rgb"]==0
        before=p.evaluate('studio.snapshot()')
        proposal={"op":"pose","values":{"yaw":14,"pitch":8,"blink":.83}}
        p.evaluate("(c)=>studio.previewCommand(c)",proposal)
        posed=screenshot(p);draft_delta=diff(original,picture(posed));assert draft_delta['pixels_gt2']>50
        assert p.evaluate('studio.snapshot().revision')==before['revision']
        p.evaluate('studio.discardPreview()');assert diff(original,picture(screenshot(p)))['max_rgb']==0
        p.evaluate('(c)=>studio.dispatch(c)',proposal);assert screenshot(p)==posed
        p.evaluate("studio.dispatch({op:'undo'})");assert diff(original,picture(screenshot(p)))['max_rgb']==0
        p.evaluate("studio.dispatch({op:'redo'})");assert screenshot(p)==posed
        Path(out/'mixed-pose.png').write_bytes(posed)
        with p.expect_download() as download:p.locator('#save').evaluate("el=>el.click()")
        saved=work/'edited.json';download.value.save_as(saved)
        p.locator('#file').set_input_files(source)
        p.wait_for_function("studio.snapshot().title==='character'")
        imported=p.evaluate('studio.snapshot()');python_model=import_project(source)
        assert imported['source']==python_model['source'] and imported['view']==python_model['view']
        assert diff(original,picture(screenshot(p)))['max_rgb']==0
        p.evaluate("studio.dispatch({op:'structure.analyze'})");candidate=p.evaluate("studio.snapshot().structure.parts.find(p=>p.id==='back_hair_R1')")
        assert candidate['axis']['basis']=='source-centerline'
        p.evaluate("""()=>studio.dispatch({op:'batch',commands:[{op:'structure.confirm',id:'back_hair_R1',value:{kind:'hair'},note:'test-local-review'},
            {op:'structure.bind',id:'back_hair_R1',parameter:'testSwing'},{op:'pose',values:{testSwing:12}}]})""")
        assert p.evaluate("studio.observe().modeling.bones['auto/back_hair_R1'].every(Number.isFinite)")
        p.locator('#file').set_input_files(saved);p.wait_for_function("studio.snapshot().title==='水晶精灵'")
        assert screenshot(p)==posed
        p.close();raw.close()
        process=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(project),'0'],stdout=subprocess.PIPE,encoding='utf8')
        try:
            base=process.stdout.readline().strip()
            def get(route):return json.load(urlopen(base+route,timeout=10))
            def post(route,data):return json.load(urlopen(Request(base+route,data=json.dumps(data).encode(),headers={'Content-Type':'application/json'}),timeout=20))
            start=get('/api/state')['revision'];ids=get('/api/object?id=back_hair_R1')
            assert ids['id']=='back_hair_R1' and ids['children']
            draft=post('/api/preview',{**proposal,'expectRevision':start});assert draft['model']['pose']['blink']==.83 and get('/api/state')['revision']==start
            post('/api/command',{**proposal,'expectRevision':start})
            try:post('/api/command',{**proposal,'expectRevision':start});raise AssertionError('accepted stale transaction')
            except HTTPError as e:assert e.code==409
        finally:process.terminate();process.wait(timeout=10)
        report={"sourceSha256":hashlib.sha256(source.read_bytes()).hexdigest(),"rawImportMatchesPythonTree":True,"neutral":neutral,"draftDelta":draft_delta,
                "offlineDraftPixelMatchesCommit":True,"reopenUndoRedo":True,"confirmedCandidateBinding":"back_hair_R1","httpObject":True,"staleHttp":409,
                "derivedEyes":len(m['rig']['eyes']),"eyeFit":m['rig']['eyes'][0]['fit']}
    (out/'results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps(report,ensure_ascii=False))
if __name__=='__main__':main()
