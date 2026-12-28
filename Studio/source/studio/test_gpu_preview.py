"""断网检查编辑器 GPU 预览、原画暂停、信号与回退。测试声音为程序合成的踏板音。"""
import base64
import io
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageChops, ImageStat

from observe import CHROME_FLAGS, pack, sync_playwright
from rig_browser import fixture, snapshot
from test_crossing_order import prepare


CAPTURE = """async t => {
  studio.seek(t);studio.play();
  await new Promise(r=>requestAnimationFrame(r));
  const {pose,modeling,physics}=studio.observe(),state=studio.rendererState();
  const time=studio.snapshot().workspace.time;
  const canvas=document.querySelector('#playbackCanvas canvas'),png=canvas.toDataURL().split(',')[1];
  studio.pause();
  const paused=studio.observe(),surface=document.querySelector('#drawing>svg');
  const delta=(a,b)=>Math.max(0,...Object.keys(a).map(k=>Math.abs(a[k]-b[k])));
  return {time,active:state.active,png,pose:delta(pose,paused.pose),
    bones:Math.max(0,...Object.keys(modeling.bones).map(k=>delta(modeling.bones[k],paused.modeling.bones[k]))),
    physics:JSON.stringify(physics)===JSON.stringify(paused.physics),
    ready:studio.rendererState().ready,paused:!studio.rendererState().active&&getComputedStyle(surface.parentElement).opacity==='1'};
}"""


def painted(data):
    image = Image.open(io.BytesIO(data)).convert('RGBA')
    paper = Image.new('RGBA', image.size, 'white')
    return Image.alpha_composite(paper, image).convert('RGB')


class Preview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.root = root = Path(cls.tmp.name)
        for name in ('cape', 'collar', 'step'):
            fixture(root, name, **({'fixed': True} if name == 'step' else {}))
            (root/'editor.html').rename(root/(name+'.html'))
        pack(root/'collar.svgrig.json', root/'player.html')
        _, old, _ = prepare(root)
        pack(old, root/'matte.html', 'editor')
        cls.api = sync_playwright().start()
        flags = [f for f in CHROME_FLAGS if f != '--disable-gpu']
        cls.browser = cls.api.chromium.launch(channel='chrome', args=flags)
        # Stable SVG antialiasing for exact pixel comparison. WebGL remains enabled.
        cls.reference = cls.api.chromium.launch(channel='chrome', args=[*flags, '--disable-gpu-rasterization'])

    @classmethod
    def tearDownClass(cls):
        cls.reference.close()
        cls.browser.close()
        cls.api.stop()
        cls.tmp.cleanup()

    def setUp(self):
        self.errors = []
        self.exact = self.id().endswith('test_reference_raster')
        browser = self.reference if self.exact else self.browser
        self.ctx = browser.new_context(offline=True, viewport={'width': 1440, 'height': 900})
        self.ctx.on('weberror', lambda e: self.errors.append(str(e.error)[:200]))
        self.ctx.on('request', lambda r: self.errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
        self.p = self.ctx.new_page()

    def tearDown(self):
        self.ctx.close()
        self.assertEqual(self.errors, [])

    def load(self, name, params=''):
        self.p.goto((self.root/(name+'.html')).as_uri()+params)
        self.p.wait_for_function('!!window.studio')
        self.p.evaluate('studio.pause()')
        return self.p

    def test_pose_and_pixels(self):
        self.compare_frames()

    def test_reference_raster(self):
        self.compare_frames()

    def compare_frames(self):
        for name, size, times in [('cape', (1000, 600), [.23, 3.65, 4, 5.28, 9.81]),
                                  ('collar', (800, 936), [.03, .76, 1.49, 2.53, 3.26]),
                                  ('matte', (720, 480), [0, .21, .5, .84, 1, 1.5, 1.91])]:
            p = self.load(name)
            p.set_viewport_size({'width': size[0], 'height': size[1]})
            p.add_style_tag(content='#board{position:fixed;inset:0;width:100vw;height:100vh;z-index:9;box-shadow:none}#handles{display:none}')
            self.assertTrue(p.evaluate('studio.setAcceleration(true)')['ready'])
            errors = []
            for t in times:
                result = p.evaluate(CAPTURE, t)
                self.assertTrue(result['active'] and result['paused'] and result['ready'])
                self.assertEqual(result['pose'], 0)
                self.assertLess(result['bones'], 1e-7)
                self.assertTrue(result['physics'])
                gpu = painted(base64.b64decode(result['png']))
                paused = painted(p.screenshot())
                self.assertEqual(gpu.size, size)
                source = p.locator('#board>#drawing>svg')
                original = source.evaluate('s=>s.outerHTML')
                diff = ImageChops.difference(paused, painted(self.seek_and_shoot(result['time'])))
                self.assertTrue(source.evaluate('(s,original)=>s.outerHTML===original', original))
                if self.exact:
                    self.assertIsNone(diff.getbbox())
                else:
                    self.assertLess(max(ImageStat.Stat(diff).mean), .01)
                errors.append(max(ImageStat.Stat(ImageChops.difference(gpu, paused)).mean))
            print('preview', name, 'peak mean channel error', max(errors))
            self.assertLess(max(errors), 2)

    def seek_and_shoot(self, t):
        self.p.evaluate('t=>studio.seek(t)', t)
        return self.p.screenshot()

    def test_controls_and_events(self):
        p = self.load('step')
        p.locator('#accelerate').click()
        p.wait_for_function('studio.rendererState().ready')
        p.evaluate("""()=>{window.hits=[];window.takes=[];
          addEventListener('studio-motion-event',e=>hits.push(e.detail.name));
          function track(){
            if(studio.rendererState().active&&studio.audioState().voices.length)takes.push(studio.audioState().elapsed);
            window.tracker=requestAnimationFrame(track);
          }track();
        }""")
        p.locator('#play').click()
        p.wait_for_function('studio.rendererState().active')
        snapshot(p, 'accelerated')
        p.wait_for_function('studio.snapshot().workspace.time===2&&!studio.rendererState().active')
        self.assertEqual(p.evaluate('hits'), ['踏板'])
        self.assertGreater(p.evaluate('takes.length'), 0)
        self.assertFalse(p.evaluate('studio.audioState().enabled'))
        p.evaluate("""()=>{cancelAnimationFrame(tracker);hits.length=0;studio.seek(.3);
          studio.play({from:.3,until:.78,includeStart:true});}""")
        p.wait_for_function('hits.length>=3')
        p.evaluate("studio.pause()")
        self.assertTrue(all(x == '踏板' for x in p.evaluate("hits")))
        self.assertTrue(.3 <= p.evaluate('studio.snapshot().workspace.time') < .78)
        p.locator('#play').click()
        p.wait_for_function('studio.rendererState().active')
        p.locator('#accelerate').click()
        self.assertFalse(p.evaluate('studio.rendererState().active'))
        self.assertTrue(p.evaluate('studio.snapshot().workspace.playing'))
        p.locator('#play').click()
        self.assertEqual(p.locator('#playbackCanvas canvas').count(), 0)
        self.assertEqual(p.locator('#board>#drawing').evaluate('e=>getComputedStyle(e).opacity'), '1')

    def test_draft_revision_and_races(self):
        p = self.load('collar')
        p.evaluate("""()=>{window.raw=studio.snapshot();window.edit={op:'pose',values:{pitch:-.4}};
          studio.setAcceleration(true);studio.load(structuredClone(raw));studio.setAcceleration(true);
          studio.setAcceleration(false);studio.setAcceleration(true);}""")
        p.wait_for_function('studio.rendererState().ready')
        self.assertEqual(p.locator('#playbackCanvas canvas').count(), 1)
        rev = p.evaluate('raw.revision')
        self.assertEqual(p.evaluate('studio.previewCommand(edit,2).revision'), rev+1)
        self.assertFalse(p.evaluate('studio.rendererState().ready'))
        p.evaluate('studio.play()')
        p.wait_for_function('studio.rendererState().active')
        self.assertEqual(p.evaluate('studio.rendererState().revision'), rev+1)
        p.evaluate('studio.discardPreview()')
        self.assertEqual(p.evaluate('studio.snapshot().revision'), rev)
        p.evaluate('studio.dispatch(edit)')
        p.evaluate('studio.play()')
        p.wait_for_function('studio.rendererState().active')
        self.assertEqual(p.evaluate('studio.rendererState().revision'), rev+1)
        p.evaluate("studio.dispatch({op:'undo'})")
        p.wait_for_function('studio.rendererState().active')
        self.assertEqual(p.evaluate('studio.rendererState().revision'), rev+2)
        self.assertEqual(p.locator('#playbackCanvas canvas').count(), 1)
        p.evaluate('studio.pause()')
        self.assertTrue(p.evaluate('JSON.stringify(raw.pose)===JSON.stringify(studio.snapshot().pose)'))

    def test_context_loss_and_measurement(self):
        p = self.load('player', '?render=webgl')
        p.wait_for_function('studio.rendererState().ready')
        p.evaluate('studio.seek(1.27)')
        for key in ('svg', 'webgl'):
            result = p.evaluate('renderer=>studio.benchmark({renderer,warmup:3,frames:12})', key)
            self.assertEqual(result['renderer'], key)
            self.assertEqual(result['frameInterval']['samples'], 12)
            self.assertEqual(p.evaluate('studio.snapshot().workspace.time'), 1.27)
            self.assertFalse(p.evaluate('studio.rendererState().active'))
        p.evaluate('studio.play()')
        p.wait_for_function('studio.rendererState().active')
        p.evaluate("document.querySelector('#playbackCanvas canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()")
        p.wait_for_function('!!studio.rendererState().issue')
        self.assertIn('设备', p.evaluate('studio.rendererState().issue'))
        self.assertEqual(p.locator('#playbackCanvas canvas').count(), 0)
        self.assertTrue(p.evaluate('studio.snapshot().workspace.playing'))
        self.assertTrue(p.evaluate('studio.setAcceleration(true)')['ready'])
        p.wait_for_function('studio.rendererState().active')
        p.evaluate('studio.pause()')

    def test_screen_query_and_reentrant_event(self):
        p = self.load('step')
        self.assertTrue(p.evaluate('studio.setAcceleration(true)')['ready'])
        p.evaluate("""()=>{
          const play=()=>{studio.pause();studio.seek(.12);studio.play();window.resumed=true;};
          addEventListener('studio-motion-event',play,{once:true});studio.play();
        }""")
        p.wait_for_function("window.resumed&&studio.rendererState().active")
        state = p.evaluate("""async()=>{
          const next=()=>new Promise(requestAnimationFrame);
          const {view:[x,y,w,h]}=studio.snapshot();
          const start=studio.rendererState().frames;
          let err=0,reverse=0;
          for(let i=0;i<18;i++){
            await next();
            const c=document.querySelector('#playbackCanvas canvas'),box=c.getBoundingClientRect();
            const point=studio.attachment('blade').point,[ax,ay]=studio.attachment('blade',{screen:true}).point;
            const scale=Math.min(c.width/w,c.height/h);
            const ex=box.left+box.width*(.5+(point[0]-x-w/2)*scale/c.width);
            const ey=box.top+box.height*(.5+(point[1]-y-h/2)*scale/c.height);
            err=Math.max(err,Math.hypot(ax-ex,ay-ey));
            const [tx,ty]=studio.toLocal([ax,ay]);
            reverse=Math.max(reverse,Math.hypot(tx-point[0],ty-point[1]));
          }
          studio.pause();
          return [err,reverse,studio.rendererState().frames-start];
        }""")
        self.assertLess(state[0], .02)
        self.assertLess(state[1], 1e-8)
        self.assertEqual(state[2], 18)

    def test_cropped_viewport(self):
        p = self.load('step')
        board = p.locator('#board')
        stage = p.locator('.canvas').first
        for _ in range(6):
            board.press('=')
        self.assertEqual(p.locator('[data-view=fit]').inner_text(), '800%')
        self.assertTrue(p.evaluate('studio.setAcceleration(true)')['ready'])
        p.evaluate("studio.play()")
        p.wait_for_function("studio.rendererState().active")
        for width, height in [(1440, 900), (1137, 735), (1522, 804)]:
            p.set_viewport_size({"width": width, "height": height})
            r = stage.bounding_box()
            p.mouse.move(r['x']+r['width']/2, r['y']+r['height']/2)
            p.mouse.down(button="middle")
            p.mouse.move(r['x']+r['width']*.68, r['y']+r['height']*.34, steps=4)
            p.mouse.up(button="middle")
            result = p.evaluate("""async()=>{
              const {view:[x,y,w,h]}=studio.snapshot();
              let err=0,reverse=0;
              for(let i=0;i<12;i++){
                await new Promise(requestAnimationFrame);
                const b=document.getElementById('board').getBoundingClientRect();
                const [u,v]=studio.attachment('blade').point,[ax,ay]=studio.attachment('blade',{screen:true}).point;
                const expected=[b.left+(u-x)*b.width/w,b.top+(v-y)*b.height/h];
                err=Math.max(err,Math.hypot(ax-expected[0],ay-expected[1]));
                const [tx,ty]=studio.toLocal([ax,ay]);
                reverse=Math.max(reverse,Math.hypot(tx-u,ty-v));
              }
              const {width,height}=studio.rendererState().stats;
              return [err,reverse,width,height];
            }""")
            self.assertLess(result[0], .08, result)
            self.assertLess(result[1], 1e-8)
            self.assertAlmostEqual(result[2], r['width'], delta=1)
            self.assertAlmostEqual(result[3], r['height'], delta=1)
        self.assertTrue(p.evaluate("studio.rendererState().active"))
        board.press('0')
        p.wait_for_function("studio.rendererState().stats.width===document.getElementById('board').clientWidth")
        p.evaluate("studio.pause()")

    def drag(self, selector, low=.15, high=.69):
        p = self.p
        control = p.locator(selector)
        control.scroll_into_view_if_needed()
        box = control.bounding_box()
        x, y, w = box['x'], box['y']+box['height']/2, box['width']
        p.mouse.move(x+w*low, y)
        p.mouse.down()
        try:
            p.mouse.move(x+w*high, y, steps=13)
            state = p.evaluate("""()=>({render:studio.rendererState(),pose:studio.observe().pose,
                voice:studio.audioState().enabled,playing:studio.snapshot().workspace.playing})""")
            self.assertTrue(state['render']['active'], (selector, state['render']))
            self.assertFalse(state['voice'] or state['playing'])
        finally:
            p.mouse.up()
        self.assertFalse(p.evaluate('studio.rendererState().active'))
        return state

    def test_scrub_and_automatic_key(self):
        p = self.load('step')
        p.evaluate("()=>{window.hits=[];addEventListener('studio-motion-event',e=>hits.push(e.detail.name))}")
        self.assertTrue(p.evaluate('studio.setAcceleration(true)')['ready'])
        revision = p.evaluate('studio.snapshot().revision')
        main = self.drag('#time')
        self.assertEqual(main['pose'], p.evaluate('studio.observe().pose'))
        self.assertGreater(main['render']['time'], 1.1)
        self.assertEqual(p.evaluate('hits'), [])
        self.assertEqual(p.evaluate('studio.snapshot().revision'), revision)
        panel = p.locator('.motion-sheet')
        panel.locator('summary').click()
        panel.locator('[data-wide]').click()
        p.wait_for_function("document.querySelector('.motion-sheet [data-ruler]').clientWidth>400")
        for clip in ['', 'power-up']:
            panel.locator('[data-clip]').select_option(clip)
            state = self.drag('.motion-sheet [data-ruler]', .1, .42)
            self.assertEqual(state['pose'], p.evaluate('studio.observe().pose'))
            self.assertIsNotNone(state['render']['time'])
        panel.locator('[data-clip]').select_option('')
        panel.locator('[data-wide]').click()
        panel.locator('[data-auto]').check()
        state = self.drag('#param-bias')
        self.assertGreater(state['pose']['bias'], 0)
        current = p.evaluate('studio.snapshot()')
        keys = current['animation']['tracks']['bias']
        self.assertEqual(len(keys), 1)
        self.assertAlmostEqual(keys[0][0], current['workspace']['time'])
        self.assertAlmostEqual(keys[0][1], state['pose']['bias'])
        self.assertEqual(current['revision'], revision+1)
        self.assertEqual(p.evaluate('hits'), [])
        p.locator('#undo').click()
        self.assertNotIn('bias', p.evaluate('studio.snapshot().animation.tracks'))

    def test_transport_sizes(self):
        p = self.load('step')
        for w, h in [(320, 568), (390, 844), (680, 480), (761, 500), (1024, 768), (1280, 800)]:
            p.set_viewport_size({'width': w, 'height': h})
            free = p.locator('.transport').evaluate("""t=>{
              const r=t.getBoundingClientRect(), buttons=[...t.querySelectorAll('button')];
              return [document.querySelector('#time').clientWidth,
                buttons.every(b=>b.getBoundingClientRect().right<=r.right+.5&&b.getBoundingClientRect().left>=r.left-.5)]
            }""")
            self.assertTrue(free[1], (w, h, free))
            self.assertGreaterEqual(free[0], 40, (w, h, free))

    def test_fallback(self):
        p = self.load('matte')
        p.evaluate("""studio.dispatch({op:'binding.set',kind:'crossing',value:{id:'swap',lower:'lock',
            upper:'sleeve',parent:'scene',parameter:'turn',range:[.25,1],region:[0,0,120,160]}})""")
        state = p.evaluate('studio.setAcceleration(true)')
        self.assertIn('遮挡前景包含交叉区', state['issue'])
        self.assertFalse(state['enabled'])
        p.add_init_script("""const original=HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext=function(id,...args){
            return id==='webgl2'?null:original.call(this,id,...args)
          }""")
        self.load('collar', '?render=webgl')
        p.wait_for_function('!!studio.rendererState().issue')
        self.assertIn('WebGL 2', p.evaluate('studio.rendererState().issue'))
        self.assertFalse(p.evaluate('studio.rendererState().enabled'))
        self.assertEqual(p.locator('#playbackCanvas canvas').count(), 0)
        p.locator('#play').click()
        p.wait_for_function('studio.snapshot().workspace.time>.15')
        self.assertEqual(p.locator('#board>#drawing').evaluate('e=>getComputedStyle(e).opacity'), '1')
        p.evaluate('studio.pause()')
        with self.assertRaisesRegex(Exception, 'WebGL 2'):
            p.evaluate("studio.benchmark({renderer:'webgl',frames:3,warmup:1})")


if __name__ == '__main__':
    unittest.main()
