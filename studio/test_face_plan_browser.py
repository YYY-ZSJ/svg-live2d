"""从公开分层稿搭建头像，核对几何、试算、调参与撤销。"""
import base64
import io
import json
import wave
import subprocess
import tempfile
import unittest
from pathlib import Path

from observe import HERE, browser_for, open_page, pack, sync_playwright


class FacePlanBrowserTest(unittest.TestCase):
    def test_retrofit_eyes(self):
        request = json.loads((HERE / "examples/amber-eyes.json").read_bytes())
        with tempfile.TemporaryDirectory() as folder, sync_playwright() as api, browser_for(api) as browser:
            source = Path(folder) / "amber.json"
            subprocess.run(["node", "--input-type=module", "-e", """
              import {writeFileSync} from 'node:fs';
              import {expressionLesson} from './example-expression.mjs';
              writeFileSync(process.argv[1],JSON.stringify(expressionLesson(undefined,{gold:true})));
            """, str(source)], cwd=HERE, check=True)
            page_file = source.with_suffix(".html")
            pack(source, page_file, "editor")
            p = open_page(browser, page_file, (1280, 860), False)
            p.context.set_offline(True)
            state = p.evaluate("""async request=>{
              const {ai}=studio,q={parts:'eye0',unnamed:true},before=studio.snapshot();
              const proposal=ai.preview(request);
              const ids=[ai.find(q).total,ai.find(q,true).total];
              const live=ai.find({forms:'lid0',at:.75},true);
              const clean=studio.snapshot().revision===before.revision;
              await ai.apply(request);
              const eyes=[...document.querySelectorAll('select[data-eye] option')].map(o=>o.value);
              const after=studio.snapshot();
              await studio.dispatch({op:'undo'});
              const reverted=studio.snapshot();
              await studio.dispatch({op:'redo'});
              return {eyes,ids,clean,pose:live.forms[0].keys[0],summary:proposal.forms,
                undo:JSON.stringify(reverted.source)===JSON.stringify(before.source),
                redo:JSON.stringify(studio.snapshot().rig)===JSON.stringify(after.rig)};
            }""", request)
            self.assertEqual(state["ids"], [2, 0])
            self.assertEqual(state["eyes"], ["eye0", "eye1"])
            self.assertEqual(state["pose"][1]["move"], [0, -1.6])
            self.assertEqual(state["summary"], {"count": 4, "keys": 20})
            self.assertTrue(state["clean"] and state["undo"] and state["redo"])

    def test_editable_pose(self):
        with tempfile.TemporaryDirectory() as folder, sync_playwright() as api, browser_for(api) as browser:
            source = Path(folder) / "cat.svgrig.json"
            page_file = Path(folder) / "cat.html"
            subprocess.run(["node", "--input-type=module", "-e", """
              import {facePlanHelp,facePlanCommand} from './face-plan.mjs';
              facePlanCommand('examples/face-plan.svg',JSON.stringify(facePlanHelp.examples[0]),process.argv[1]);
            """, str(source)], cwd=HERE, check=True)
            pack(source, page_file, "editor")
            p = open_page(browser, page_file, (1280, 860), False)
            p.context.set_offline(True)
            self.compare_geometry(p)
            result = p.evaluate("""async()=>{
              const before=studio.snapshot();
              const request={cues:[{at:.7,face:{yaw:.5,blink:1,mouth:.8}}]};
              const query={times:[0,.7],params:['yaw','blink','open']};
              const draft=studio.ai.preview(request);
              const preview=studio.ai.sample(query,true);
              const clean=studio.snapshot().revision===before.revision;
              const applied=await studio.ai.apply(request),after=studio.ai.sample(query);
              await studio.dispatch({op:'undo'});
              const compositionUndo=studio.ai.sample(query);
              await studio.dispatch({op:'undo'});
              const naked=studio.snapshot();
              await studio.dispatch({op:'redo'});
              const redo=studio.snapshot();
              return {clean,preview,after,compositionUndo,rev:applied.revision,
                empty:[naked.rig.forms?.length??0,naked.rig.eyes.length],
                restored:JSON.stringify(redo.rig)===JSON.stringify(before.rig),
                source:JSON.stringify(redo.source)===JSON.stringify(before.source)};
            }""")
            self.assertTrue(result["clean"] and result["restored"] and result["source"])
            self.assertEqual(result["empty"], [0, 0])
            self.assertEqual(result["preview"]["rows"], result["after"]["rows"])
            self.assertEqual(result["after"]["rows"][1], [.7, .5, 1, .8])
            self.assertEqual(result["compositionUndo"]["rows"][1], [.7, 0, 0, 0])
            self.compare_performance(p)

    def compare_performance(self, page):
        folder = HERE / "examples"
        act = json.loads((folder / "face-performance.json").read_bytes())
        request = json.loads((folder / "face-recording.json").read_bytes())
        performance = request["performance"]
        recording, mouth = performance["recording"], performance["mouth"]
        recording["frames"] = json.loads((folder / recording.pop("file")).read_bytes())
        mouth["cues"] = (folder / mouth.pop("file")).read_text(encoding="utf-8")
        # A silent WAV verifies the clip clock without microphone or speaker input.
        raw = io.BytesIO()
        with wave.open(raw, "wb") as wav:
            wav.setparams((1, 2, 8000, 0, "NONE", ""))
            wav.writeframes(bytes(round(mouth["duration"] * 8000) * 2))
        performance["voice"] = {"data": base64.b64encode(raw.getvalue()).decode()}
        result = page.evaluate("""async ([act,request])=>{
          await studio.ai.apply(act);
          const before=studio.snapshot();
          const query={times:[1.88,3.3],params:['open','blink','roll']};
          const draft=studio.ai.preview(request);
          const sample=studio.ai.sample(query,true);
          const clean=studio.snapshot().revision===before.revision;
          const edit=await studio.ai.apply(request),final=studio.ai.sample(query);
          const {animation}=studio.snapshot();
          await studio.dispatch({op:'undo'});
          const restored=studio.snapshot();
          return {clean,sample,final,stats:edit.performance,verified:draft.verified,
            voiceLayers:animation.layers.filter(l=>l.clip==='talk').length,
            undo:JSON.stringify(before.animation)===JSON.stringify(restored.animation)&&
              JSON.stringify(before.resources)===JSON.stringify(restored.resources)};
        }""", [act, request])
        self.assertTrue(result["clean"] and result["undo"])
        self.assertEqual(result["sample"]["rows"], result["final"]["rows"])
        self.assertEqual(result["stats"]["recording"]["keys"], 31)
        self.assertEqual(result["verified"], 3)
        self.assertEqual(result["voiceLayers"], 1)
        self.assertEqual(result["final"]["rows"][0][1:3], [.8, 1])
        self.assertEqual(result["final"]["rows"][1][-1], 24)

    def compare_geometry(self, page):
        data = page.evaluate("""async()=>{
          const {measureSources}=await import('studio/source-measure.mjs');
          const m=studio.snapshot(),ids=['portrait','face','whiteL','fringe','nose'];
          return {rows:Object.fromEntries(measureSources(m,ids)),model:m,ids};
        }""")
        actual = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", """
          import fs from 'node:fs';
          import {measureFace} from './face-layout.mjs';
          const {model,ids}=JSON.parse(fs.readFileSync(0,'utf8'));
          console.log(JSON.stringify(Object.fromEntries(measureFace(model,ids))));
        """], cwd=HERE, input=json.dumps(data).encode()))
        for key, row in data["rows"].items():
            self.assertEqual(actual[key]["ancestors"], row["ancestors"])
            for field in ("localToRoot", "center", "size"):
                for a, b in zip(actual[key][field], row[field], strict=True):
                    self.assertAlmostEqual(a, b, delta=.025, msg=f"{key}.{field}")


if __name__ == "__main__":
    unittest.main()
