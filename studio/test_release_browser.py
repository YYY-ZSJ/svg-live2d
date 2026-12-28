"""断网发布，核对独立播放器、编辑器主轴与换装打断。只播放合成的静音 WAV。"""
import io
import json
import os
import subprocess
import tempfile
import unittest
import wave
from pathlib import Path

from PIL import Image, ImageChops

from observe import HERE, browser_for, open_page, pack, screenshot, sync_playwright

BUILD = """
import fs from 'node:fs';
import path from 'node:path';
import {pack} from './storage.mjs';
import {garb} from './example-garb.mjs';
import {cape} from './example-cape.mjs';
import {fox} from './example-fox.mjs';
import {scout} from './example-scout.mjs';
const root=process.argv[1],save=(name,s)=>fs.writeFileSync(path.join(root,name),s);
const m=cape();
save('cape.svgrig.json',JSON.stringify(m));
save('editor.html',pack(m,'editor'));
save('resume.html',pack({...m,workspace:{...m.workspace,mode:'animation',playing:true,time:.123}},'editor'));
save('preview.html',pack(m,'player'));
save('game.html',pack(scout(),'release'));
save('garb.html',pack(garb(),'release'));
const voice=fox(fs.readFileSync(path.join(root,'silent.wav')));
save('voice.html',pack(voice,'release'));
save('voice-preview.html',pack({...voice,workspace:{mode:'animation',playing:true,time:.125}},'player'));
"""


class ReleaseTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.out = Path(cls.tmp.name)
        with wave.open(str(cls.out / "silent.wav"), "wb") as wav:
            wav.setparams((1, 2, 16000, 0, "NONE", ""))
            wav.writeframes(bytes(4 * 16000 * 2))
        subprocess.run(["node", "--input-type=module", "-e", BUILD, cls.out], cwd=HERE, check=True)
        pack(cls.out / "cape.svgrig.json", cls.out / "release.html", "release")
        cls.api = sync_playwright().start()
        cls.browser = browser_for(cls.api)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.api.stop()
        cls.tmp.cleanup()

    def setUp(self):
        self.errors = []
        self.context = self.browser.new_context(offline=True, viewport={"width": 1280, "height": 800})
        self.context.on("request", lambda r: self.errors.append(r.url) if r.url.startswith(("http:", "https:")) else None)
        self.context.on("weberror", lambda e: self.errors.append(str(e.error)[:240]))
        self.page = self.context.new_page()

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [])

    def shot(self, name):
        dest = os.getenv("RELEASE_SHOTS")
        if dest:
            Path(dest).mkdir(parents=True, exist_ok=True)
            self.page.screenshot(path=Path(dest) / f"{name}.png")

    def playpage(self, name, flags="autoplay=0"):
        page = self.page
        page.goto((self.out / (name + ".html")).as_uri() + "?" + flags)
        page.wait_for_function("!!window.svgLive2D")
        self.assertTrue(page.evaluate("!window.studio && !('history' in svgLive2D.model)"))
        return page

    def test_open_at_and_reopen(self):
        p = self.page
        src = json.loads((self.out / 'cape.svgrig.json').read_bytes())
        t = 7/30
        end = src['animation']['duration']
        for filename in ['resume', 'preview']:
            p.goto((self.out / (filename+'.html')).as_uri() + '?time=' + str(t))
            p.wait_for_function('!!window.studio')
            data = p.evaluate('studio.snapshot()')
            w = data['workspace']
            self.assertEqual((w['mode'], w['time'], w['playing']), ('animation', t, False))
            for key in ('animation', 'pose', 'history', 'revision'):
                self.assertEqual(data.get(key), src.get(key))
        url = (self.out / 'resume.html').as_uri()
        for query in ['', '?time=', '?time=1&time=0', '?time=2s', '?time=-1', '?time=0x0',
                      '?time=Infinity', '?time=%200', '?time=' + str(end + 1)]:
            p.goto(url + query)
            p.wait_for_function('!!window.studio')
            self.assertTrue(p.evaluate('studio.snapshot().workspace.playing'), query)
        p.goto(url + '?time=0')
        p.wait_for_function('!!window.studio')
        self.assertEqual(p.evaluate('studio.snapshot().workspace.time'), 0)
        src.update(title='重开位置', workspace={'time':.123, 'mode':'animation', 'playing':False})
        file = self.out / 'reopen.svgrig.json'
        file.write_text(json.dumps(src), encoding='utf-8')
        p.locator('#file').set_input_files(file)
        p.wait_for_function("studio.snapshot().title==='重开位置'")
        self.assertEqual(p.evaluate('studio.snapshot().workspace.time'), .123)
        for number in [0, 1e-7, t, end]:
            self.playpage('release', 'time=' + str(number))
            self.assertEqual(p.evaluate('[svgLive2D.playing, svgLive2D.actor.time]'), [False, number])
        for flags in ['time=.125&autoplay=1', 'time=NaN', 'time=2&time=1', 'time=']:
            self.playpage('release', flags)
            self.assertTrue(p.evaluate('svgLive2D.playing'), flags)

    def test_editor_and_pixels(self):
        p = self.page
        p.goto((self.out / "editor.html").as_uri())
        p.wait_for_function("!!window.studio")
        p.evaluate("studio.pause()")
        p.locator("#openExport").click()
        self.shot("export")
        with p.expect_download() as dl:
            p.locator("[data-ex=release]").click()
        self.assertEqual(dl.value.path().read_bytes(), (self.out / "release.html").read_bytes())
        self.playpage("release", "clean=1&autoplay=0")
        p.set_viewport_size({"width": 560, "height": 480})
        self.assertTrue(p.evaluate("!document.querySelector('footer').offsetHeight"))
        image = Image.open(io.BytesIO(p.screenshot(omit_background=True)))
        self.assertEqual(image.getchannel("A").getextrema(), (0, 255))
        # The preview board is white. Transparent dark-scheme tabs otherwise composite on #121212.
        p.add_style_tag(content="body.clean { background: white }")
        other = open_page(self.browser, self.out / "preview.html", (560, 480))
        try:
            for t in [0, 1.6, 1.87, 3.65, 8.01, 10, .225]:
                other.evaluate("t=>void studio.seek(t)", t)
                p.evaluate("t=>svgLive2D.seek(t)", t)
                a, b = [Image.open(io.BytesIO(screenshot(tab))).convert("RGB") for tab in [p, other]]
                self.assertIsNone(ImageChops.difference(a, b).getbbox(), t)
        finally:
            other.close()

    def test_opening_clock(self):
        p = self.page
        # Let real frames render, but hold the browser's first content receipt.
        p.add_init_script("""(()=>{
          const entries=performance.getEntriesByName.bind(performance);
          window.checks=0;
          performance.getEntriesByName=(name,type)=>{
            const found=entries(name,type);
            if(name==='first-contentful-paint'&&!window.reveal){
              if(found.length)window.checks++;
              return [];
            }
            return found;
          };
        })()""")
        for name in ['voice-preview', 'voice']:
            for action in ['pause', 'seek', 'play', 'reopen' if name == 'voice-preview' else 'dispose']:
                with self.subTest(name=name, action=action):
                    self.check_opening_action(name, action)

    def check_opening_action(self, name, action):
        p = self.page
        flags = '?time=.125&autoplay=1' if name == 'voice' else ''
        p.goto((self.out / (name+'.html')).as_uri() + flags)
        p.wait_for_function('window.checks>=3', timeout=5000)
        p.evaluate("""()=>{
          const api=window.studio??window.svgLive2D;
          window.transport=api;
          window.state=()=>{
            const w=api.snapshot?.().workspace;
            return [w?.time??api.actor.time,w?.playing??api.playing,api.audioState().enabled];
          };
        }""")
        if name == 'voice':
            p.locator('#sound').click()
        self.assertEqual(p.evaluate('state()'), [.125, True, False])
        if action == 'pause':
            p.locator('#play').click()
        elif action == 'seek':
            p.locator('#time,#position').evaluate("r=>{r.value=.4;r.dispatchEvent(new Event('input'))}")
        elif action == 'reopen':
            p.evaluate("""()=>{
              const m=studio.snapshot();
              m.workspace={mode:'animation',time:.35,playing:false};
              studio.load(m);
            }""")
        elif action == 'dispose':
            p.evaluate('transport.dispose()')
        p.evaluate('window.reveal=true')
        if action == 'play':
            p.wait_for_function('state()[0]>.18 && transport.audioState().voices.length===1')
            seconds, elapsed = p.evaluate('[state()[0],transport.audioState().elapsed]')
            self.assertAlmostEqual(seconds, elapsed)
            p.evaluate('transport.pause()')
            return
        p.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        if action == 'dispose':
            self.assertTrue(p.evaluate('!window.svgLive2D&&!transport.audioState().enabled'))
        else:
            position = {'pause': .125, 'seek': .4, 'reopen': .35}[action]
            self.assertEqual(p.evaluate('state()'), [position, False, False])

    def test_missing_paint_receipt(self):
        p = self.page
        p.add_init_script("""(()=>{
          if(location.search.includes('no-api'))window.PerformanceObserver=undefined;
          performance.getEntriesByName=()=>[];
        })()""")
        for flags in ['clean=1&no-api', 'clean=1']:
            self.playpage('release', flags)
            p.wait_for_function('svgLive2D.actor.time>0', timeout=6000)

    def test_bracer_wardrobe(self):
        for renderer in ["svg", "webgl"]:
            p = self.playpage("garb", f"render={renderer}&autoplay=0")
            if renderer == "webgl":
                self.assertEqual(p.locator("#engine").inner_text(), "WebGL 2")
            p.evaluate("svgLive2D.seek(.42)")
            image = lambda: Image.open(io.BytesIO(p.locator("#stage").screenshot())).convert("RGB")
            setup = image()
            for text, sleeve in [("赤焰绢袖", "scarlet"), ("赤焰绢袖", "steel"), ("翠羽护臂", "jade")]:
                p.locator("#tools").click()
                p.get_by_role("button", name=text).click()
                p.keyboard.press("Escape")
                self.assertAlmostEqual(p.evaluate("svgLive2D.actor.time"), .42)
                self.assertEqual(p.evaluate("svgLive2D.actor.observe().modeling.slots.armor"), sleeve)
                diff = ImageChops.difference(setup, image()).convert("L")
                if sleeve == "jade":
                    self.assertIsNone(diff.getbbox())
                else:
                    self.assertGreater(sum(diff.histogram()[12:]), 1800)
                self.shot("armor-" + renderer + "-" + sleeve)
            p.locator("#tools").click()
            p.get_by_role("button", name="绯红长披风").click()
            p.get_by_role("button", name="霜刃").click()
            self.assertEqual(p.evaluate("svgLive2D.actor.previewWear().stack"), ["jade", "frost"])
            self.assertNotIn("cloth1", p.evaluate("svgLive2D.actor.previewWear().activeBones"))

    def test_actions_and_layout(self):
        p = self.playpage("game", "render=webgl&autoplay=0")
        self.assertEqual(p.locator("#engine").inner_text(), "WebGL 2")
        self.assertEqual(p.evaluate("svgLive2D.stats.count"), 1)
        self.shot("stage")
        for w, h in [(320, 568), (568, 320), (390, 844), (1280, 800)]:
            p.set_viewport_size({"width": w, "height": h})
            p.locator("#tools").click()
            self.assertTrue(p.evaluate("""()=>{
              const rect=document.getElementById("options").getBoundingClientRect();
              return rect.left>=0&&rect.top>=0&&rect.right<=innerWidth&&rect.bottom<=innerHeight
                &&document.body.scrollWidth<=innerWidth&&document.getElementById('position').getBoundingClientRect().width>=40
            }"""))
            self.shot("choices-" + str(w))
            p.keyboard.press("Escape")
        p.locator("#tools").click()
        p.locator("#outfits button").first.click()
        self.assertEqual(p.evaluate("svgLive2D.actor.previewWear().stack"), ["crimson"])
        p.locator('button[data-bg=dark]').click()
        self.assertEqual(p.get_attribute("body", "data-bg"), "dark")
        p.evaluate("""()=>{window.hits=[];document.addEventListener('motion',e=>hits.push(e.detail));}""")
        p.get_by_role("button", name="挥剑").click()
        p.wait_for_function("hits.some(e=>e.name==='hit')")
        p.locator("#play").click()
        self.assertFalse(p.evaluate("svgLive2D.playing"))
        p.locator("#position").evaluate("r=>{r.value=.4;r.dispatchEvent(new Event('input'))}")
        p.keyboard.press("ArrowLeft")
        self.assertAlmostEqual(p.evaluate("svgLive2D.actor.time"), .4-1/30)
        p.keyboard.press("ArrowRight")
        self.assertAlmostEqual(p.evaluate("svgLive2D.actor.time"), .4)
        p.locator("#tools").click()
        p.locator("#repeat").click()
        p.keyboard.press("Escape")
        p.locator("#play").click()
        p.wait_for_function("!svgLive2D.playing && svgLive2D.actor.time===svgLive2D.model.animation.duration")
        self.assertEqual(p.evaluate("hits.filter(e=>e.name==='hit').length"), 1)
        p.evaluate("svgLive2D.dispose()")
        self.assertEqual(p.locator("#stage > *").count(), 0)
        self.assertIsNone(p.evaluate("window.svgLive2D"))

    def test_sound_and_fallback(self):
        p = self.page
        p.add_init_script("""const get=HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext=function(type,...args){
              return type==='webgl2'?null:get.call(this,type,...args);
            }""")
        self.playpage("voice", "render=webgl&transparent=1")
        self.assertTrue(p.evaluate("svgLive2D.playing"))
        self.assertEqual(p.get_attribute("body", "data-bg"), "transparent")
        self.assertEqual(p.locator("#engine").inner_text(), "SVG")
        self.assertFalse(p.evaluate("svgLive2D.audioState().enabled"))
        p.locator("#sound").click()
        p.wait_for_function("svgLive2D.audioState().voices.length===1")
        p.locator("#play").click()
        self.assertFalse(p.evaluate("svgLive2D.audioState().enabled"))
        self.shot("audio")
        p.evaluate("svgLive2D.seek(.8)")
        p.locator("#position").focus()
        p.keyboard.press("Space")
        p.wait_for_function("svgLive2D.audioState().voices.some(v=>v.audioTime>=.8)")
        p.evaluate("svgLive2D.dispose()")
        self.assertEqual(p.locator("#stage > *").count(), 0)


if __name__ == "__main__":
    unittest.main()
