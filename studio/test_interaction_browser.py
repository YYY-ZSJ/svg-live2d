"""断网鼠标、触屏和键盘操作。Phaser 测试可用本机已有的 3.90.0 脚本。"""
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

from observe import HERE, browser_for, sync_playwright

PHASER = Path(os.getenv("SVG_LIVE2D_PHASER", HERE.parent / ".out" / "phaser.min.js"))

BUILD = """
import fs from 'node:fs';
import path from 'node:path';
import {facePlanCommand} from './face-plan.mjs';
import {interactionCommand} from './interaction-plan.mjs';
import {watchScout} from './example-watch.mjs';
const out=name=>path.join(process.argv[1],name);
const cat=out('cat.svgrig.json'),watch=out('watch.svgrig.json');
facePlanCommand('examples/face-plan.svg','examples/face-plan.json',cat);
fs.writeFileSync(watch,JSON.stringify(watchScout()));
interactionCommand(cat,'examples/face-interact.json',out('cat.html'));
interactionCommand(watch,'examples/watch-interact.json',out('watch.html'));
interactionCommand(watch,'examples/watch-interact.json','--sdk',out('sdk'));
interactionCommand('examples/crystal.svgrig.json','examples/crystal-interact.json',out('crystal.html'));
"""


class InteractionBrowserTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.tmp.name)
        subprocess.run(["node", "--input-type=module", "-e", BUILD, cls.root], cwd=HERE, check=True)
        cls.api = sync_playwright().start()
        cls.browser = browser_for(cls.api)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.api.stop()
        cls.tmp.cleanup()

    def page(self, mobile=False):
        viewport = {"width": 390, "height": 844} if mobile else {"width": 1280, "height": 800}
        p = self.browser.new_page(offline=True, has_touch=mobile, viewport=viewport)
        self.addCleanup(p.close)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)[:180]))
        self.addCleanup(self.assertEqual, errors, [])
        return p

    def open(self, name, mobile=False, flags=""):
        p = self.page(mobile)
        requests = []
        p.on("request", lambda r: requests.append(r.url) if r.url.startswith(("http:", "https:")) else None)
        self.addCleanup(self.assertEqual, requests, [])
        p.goto((self.root / (name + ".html")).as_uri() + "?autoplay=0" + flags)
        self.assertTrue(p.evaluate("!!window.svgLive2D?.interact"))
        self.assertEqual(p.evaluate("[document.body.scrollWidth-innerWidth,document.body.scrollHeight-innerHeight]"), [0, 0])
        return p

    def test_greeting_roundtrip(self):
        source = self.root / "cat.svgrig.json"
        idle = self.root / "idle.svgrig.json"
        revised = self.root / "revised.svgrig.json"
        editor = self.root / "editor.html"

        def cli(*args):
            subprocess.run(["node", "cli.mjs", *args], cwd=HERE, check=True, stdout=subprocess.DEVNULL)

        cli("ai", source, "do", "examples/face-performance.json", "--out", idle)
        before = idle.read_bytes()
        cli("ai", idle, "do", "examples/cat-greeting.json", "--out", revised, "--html", editor)
        cli("interact", revised, "examples/cat-interact.json", self.root / "greeting.html")
        self.assertEqual(idle.read_bytes(), before)
        p = self.open("greeting")
        p.evaluate("svgLive2D.seek(0)")
        p.mouse.click(*p.evaluate("svgLive2D.actor.toScreen([175,324])"))
        p.wait_for_function("svgLive2D.interact.events.some(e=>e.name==='你好呀')")
        p.goto(editor.as_uri())
        p.wait_for_function("!!window.studio")
        p.reload()
        p.wait_for_function("!!window.studio")
        counts = p.evaluate("""async()=>{
          studio.pause();
          const snapshot=studio.snapshot();
          await studio.dispatch({op:'undo'});
          const old=studio.snapshot();
          await studio.dispatch({op:'redo'});
          const restored=studio.snapshot();
          const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
          const counts=[snapshot,old,restored].map(m=>m.animation.clips.length);
          return [...counts,same(old.rig,snapshot.rig),same(old.animation.layers,snapshot.animation.layers),
            same(snapshot.source,restored.source),same(snapshot.animation,restored.animation)];
        }""")
        self.assertEqual(counts, [9, 6, 9, True, True, True, True])

    def test_mouse_eye_and_gaze(self):
        p = self.open("crystal", flags="&render=webgl")
        self.assertEqual(p.locator("#engine").inner_text(), "SVG")
        p.mouse.click(*p.evaluate("svgLive2D.actor.toScreen([100,116])"))
        self.assertEqual(p.locator("output").inner_text(), "眨眼")
        p.mouse.move(*p.evaluate("svgLive2D.actor.toScreen([248,128])"))
        value = p.evaluate("""()=>{
          const p=svgLive2D;
          p.pause();p.actor.update(.25);
          return p.interact.sample(['yaw']).values.yaw;
        }""")
        self.assertGreater(value, 14)
        p.mouse.move(0, 0)
        self.assertTrue(p.evaluate("""()=>{
          const p=svgLive2D;p.actor.update(2);
          const v=p.interact.sample(['yaw']).values.yaw;
          p.seek(p.actor.time);return Math.abs(p.actor.observe().pose.yaw-v)<1e-6;
        }"""))

    def test_touch_eye_and_input(self):
        p = self.open("cat", mobile=True)
        p.touchscreen.tap(*p.evaluate("svgLive2D.actor.toScreen([185,268])"))
        self.assertEqual(p.locator("output").inner_text(), "眨眼")
        pose = p.evaluate("""()=>{
          const p=svgLive2D;p.pause();p.actor.update(.07);p.render();
          return p.interact.sample(['blink','gazeX']).values;
        }""")
        self.assertEqual(pose["blink"], 1)
        self.assertLess(pose["gazeX"], -.25)
        p.locator("#interactionBar input").press("End")
        self.assertEqual(p.evaluate("""()=>{
          const p=svgLive2D;p.pause();p.actor.update(.04);
          return p.interact.sample(['open']).values.open;
        }"""), 1)
        p.evaluate("svgLive2D.seek(0)")
        self.assertEqual(p.locator("#interactionBar input").input_value(), "0")

    def test_touch_bounds_compare_marker_and_dispose(self):
        p = self.open("watch", mobile=True)
        p.touchscreen.tap(*p.evaluate("svgLive2D.actor.toScreen([175,100])"))
        self.assertEqual(p.evaluate("svgLive2D.interact.events[0].clip"), "smile")
        p.get_by_role("button", name="冰刃", exact=True).tap()
        p.get_by_role("button", name="挥剑", exact=True).tap()
        result = p.evaluate("""()=>{
          const p=svgLive2D,a=p.actor,b=p.interact.reference;
          p.pause();a.update(.35);p.render();
          const r=document.querySelector('.marker').getBoundingClientRect();
          const [x,y]=a.attachment('blade',{screen:true}).point;
          const error=Math.hypot(r.x+r.width/2-x,r.y+r.height/2-y);
          return [a.time-b.time,p.interact.sample().wear,b.previewWear().stack,error,
            p.interact.events.filter(e=>e.name==='hit').length];
        }""")
        self.assertAlmostEqual(result[0], 0, places=6)
        self.assertEqual(result[1:3], [["crimson", "frost"], ["steel"]])
        self.assertLess(result[3], .5)
        self.assertEqual(result[4], 1)
        self.check_events(p, 'svgLive2D.interact')
        p.get_by_role("button", name="卸下", exact=True).tap()
        self.assertTrue(p.locator(".marker").is_hidden())
        self.assertEqual(p.evaluate("""()=>{
          const p=svgLive2D,r=p.interact.reference;
          p.seek(.4);
          const state=[r.time,p.interact.events.length];
          p.dispose();p.dispose();
          return [...state,!!r.svg,!!p.interact,document.getElementById('stage').childElementCount];
        }"""), [.4, 0, False, False, 0])

    def test_mirror_clean_and_interrupt(self):
        p = self.open("watch", flags="&clean=1")
        self.assertTrue(p.locator("#interactionBar").is_hidden())
        p.evaluate("document.querySelector('#stage>:first-child').style.transform='scaleX(-1)'")
        p.mouse.click(*p.evaluate("svgLive2D.actor.toScreen([175,100])"))
        self.assertEqual(p.evaluate("svgLive2D.interact.events[0].clip"), "smile")
        self.assertEqual(p.evaluate("""()=>{
          const p=svgLive2D,c=p.interact;
          p.seek(0);c.trigger('挥剑');p.actor.update(.29);c.trigger('受击');
          p.actor.update(.4);p.pause();p.render();
          return c.events.map(e=>e.type);
        }"""), ["start", "interrupt", "start"])

    def check_events(self, page, source):
        events = page.evaluate(source + """.events.filter(e=>['start','event'].includes(e.type))
          .map(e=>[e.type,e.track,e.clip,e.name])""")
        self.assertEqual(events, [["start", 2, "smile", None], ["start", 1, "slash", None], ["event", 1, "slash", "hit"]])

    @unittest.skipUnless(PHASER.is_file(), "本机未提供 Phaser 3 脚本")
    def test_phaser_dom(self):
        p = self.page()
        files = {f.name: f for f in (self.root / "sdk").iterdir()}
        files["phaser.min.js"] = PHASER
        def serve(route):
            name = route.request.url.split("/")[-1]
            if not name:
                route.fulfill(content_type="text/html", body=PHASER_PAGE)
            elif name in files:
                mime = "application/json" if name.endswith(".json") else "text/javascript"
                route.fulfill(path=files[name], content_type=mime)
            elif name == "favicon.ico":
                route.fulfill(status=204)
            else:
                route.abort()
        p.route("https://local.invalid/**", serve)
        p.goto("https://local.invalid/")
        p.wait_for_function("window.session?.actor.elapsed>0", timeout=12000)
        x, y = p.evaluate("session.actor.toScreen([175,100])")
        p.mouse.click(x, y)
        p.wait_for_function("session.events[0]?.clip==='smile'", timeout=3000)
        p.evaluate("session.control.trigger('冰刃');session.control.trigger('挥剑')")
        p.wait_for_function("session.events.some(e=>e.name==='hit')")
        self.check_events(p, 'session')
        result = p.evaluate("""()=>{
          const {actor,object,control,scene}=session;
          const stack=control.sample().wear;
          object.destroy();
          return [Phaser.VERSION,stack,!!actor.svg,scene.input.listenerCount('pointerdown')];
        }""")
        self.assertEqual(result, ["3.90.0", ["crimson", "frost"], False, 0])


PHASER_PAGE = """
<!doctype html><meta charset="utf-8">
<div id="game"></div>
<script src="phaser.min.js"></script>
<script type="module">
import {loadModel} from './web-runtime.mjs';
import {addActor} from './phaser-actor.mjs';
import {interactionController} from './interaction-runtime.mjs';
const model=loadModel(await (await fetch('model.json')).json());
const config=await (await fetch('interaction.json')).json();
new Phaser.Game({
  type:Phaser.CANVAS,parent:'game',dom:{createContainer:true},audio:{noAudio:true},
  width:720,height:480,scene:{create(){
    const events=[];
    const {actor,object}=addActor(this,model,{x:360,y:240,width:432,height:360,onEvent:e=>events.push(e)});
    const control=interactionController(actor,config);
    const down=pointer=>{
      const box=this.game.canvas.getBoundingClientRect();
      const screen=[box.left+pointer.x*box.width/this.scale.width,box.top+pointer.y*box.height/this.scale.height];
      control.move(screen);
      const name=control.pick(screen);
      if(name)control.trigger(name);
    };
    this.input.on('pointerdown',down);
    object.once('destroy',()=>this.input.off('pointerdown',down));
    window.session={scene:this,actor,object,events,control};
  }}
});
</script>
"""
