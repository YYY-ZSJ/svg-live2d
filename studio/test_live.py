"""Exercise two browser clients and the CLI against a temporary copy of a real project."""
import argparse
import json
import shutil
import subprocess
import tempfile
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from playwright.sync_api import sync_playwright
from observe import HERE, browser_for


def verify(project, output):
    example = json.loads((HERE/"examples/ear-edit.json").read_text(encoding="utf-8"))
    with tempfile.TemporaryDirectory() as tmp:
        working = Path(tmp)/"character.json"
        shutil.copyfile(project,working)
        server = subprocess.Popen(["node",str(HERE/"cli.mjs"),"serve",str(working),"0"],
                                  stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding="utf-8")
        try:
            url=server.stdout.readline().strip()
            if not url.startswith("http://127.0.0.1:"):
                raise RuntimeError(server.stderr.readline() or url)
            def send(command):
                result=subprocess.run(["node",str(HERE/"cli.mjs"),"live",url,"-"],input=json.dumps(command),
                                      capture_output=True,text=True,encoding="utf-8",check=True)
                return json.loads(result.stdout)
            with sync_playwright() as api, browser_for(api) as browser:
                ui=browser.new_page(); player=browser.new_page()
                ui.goto(url);player.goto(url+"/player")
                send(example)
                for p in [ui,player]:p.wait_for_function("studio.snapshot().revision===1")
                assert ui.locator("#fill").input_value()==example["commands"][1]["value"]
                ui.locator("#undo").click()
                for p in [ui,player]:p.wait_for_function("studio.snapshot().revision===2")
                assert json.loads(working.read_text(encoding="utf-8"))["history"]["cursor"]==0
                send({"op":"redo"})
                for p in [ui,player]:p.wait_for_function("studio.snapshot().revision===3")
                send({"op":"pose","values":{"yaw":12,"pitch":-4,"blink":.6}})
                for p in [ui,player]:p.wait_for_function("studio.observe().pose.yaw===12 && studio.observe().pose.blink===.6")
                send({"op":"transport","time":1.02,"playing":False})
                for p in [ui,player]:p.wait_for_function("studio.observe().pose.blink===1")
                assert ui.evaluate("studio.observe()")==player.evaluate("studio.observe()")
                send({"op":"transport","time":0,"playing":True})
                for p in [ui,player]:p.wait_for_function("document.getElementById('play').getAttribute('aria-label')==='暂停' && studio.observe().pose.yaw>0")
                send({"op":"transport","time":2,"playing":False})
                for p in [ui,player]:p.wait_for_function("document.getElementById('current').textContent==='2.00'")
                stale = Request(url+"/api/command",data=json.dumps({"op":"undo","expectRevision":0}).encode(),
                                headers={"Content-Type":"application/json"},method="POST")
                try:
                    urlopen(stale)
                    raise AssertionError("旧版本命令应冲突")
                except HTTPError as e:
                    assert e.code==409
                # The ordinary file CLI also notifies both tabs through the project revision.
                subprocess.run(["node",str(HERE/"cli.mjs"),"undo",str(working)],check=True,stdout=subprocess.DEVNULL)
                for p in [ui,player]:p.wait_for_function("studio.snapshot().revision===5")
                fresh=browser.new_page();fresh.goto(url+"/player")
                for p in [ui,player,fresh]:p.wait_for_function("studio.observe().pose.yaw===0 && studio.observe().pose.blink===0")
                final=json.loads(working.read_text(encoding="utf-8"))
                result={"clients":2,"cli_batch":True,"ui_undo":True,"cli_redo":True,
                        "shared_pose":True,"shared_seek_play_pause":True,"stale_revision_http":409,
                        "file_cli_observed":True,"late_join_matches":True,"saved_revision":final["revision"],"cursor":final["history"]["cursor"]}
        finally:
            server.terminate();server.wait(timeout=8)
    output.write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding="utf-8")
    print(json.dumps(result))


if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("project",type=Path);ap.add_argument("output",type=Path)
    args=ap.parse_args();verify(args.project,args.output)
