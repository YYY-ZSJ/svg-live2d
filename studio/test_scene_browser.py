"""Local scene editor tests: linked rigs, key editing, media, history and video decoding."""
import json
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path

from observe import HERE, browser_for, sync_playwright


FIXTURE = """import fs from 'node:fs';
import {scout} from './example-scout.mjs';
import {newFilm,newShot,newActor} from './scene-model.mjs';
import {landscape} from './scene-landscape.mjs';
import {stereoPcm} from './export-wave.mjs';
const path=process.argv[1]+'/',m=scout(),f=newFilm(m,{fps:24,width:480,height:270});
f.shots[0].frames=f.shots[0].actors[0].end=24;
const second=newShot(f,'次幕',24);second.actors.push({...newActor(f,second,'m1'),clip:'slash'});
second.camera[0][1].scale=1.1;f.shots.push(second);
f.groups=[{...landscape(),id:'evening'}];f.shots.forEach(s=>s.background='evening');
const a=new Float32Array(2*48000);
for(let i=0;i<48000;i++){
  const t=(i/48000-.12);
  a[i*2]=a[i*2+1]=t<=0?0:.6*Math.sin(t*3210)*Math.exp(-10*t);
}
const wav=Buffer.from(stereoPcm(a));fs.writeFileSync(path+'accent.wav',wav);
f.sounds=[{id:'tone',mime:'audio/wav',name:'accent.wav',data:wav.toString('base64')}];
for(const s of f.shots)s.audio=[{sound:'tone',start:0,end:24,offset:0,rate:1,volume:1,pan:0,fadeIn:0,fadeOut:0,loop:false}];
fs.writeFileSync(path+'film.json',JSON.stringify(f));
m.rig.bones[0].x+=11;m.revision++;fs.writeFileSync(path+'changed.json',JSON.stringify(m));"""


def make_scene(folder):
    subprocess.run(['node', '--input-type=module', '-e', FIXTURE, str(folder)], cwd=HERE, check=True)
    subprocess.run(['node', 'cli.mjs', 'scene', folder/'film.json', folder/'index.html'], cwd=HERE,
                   check=True, stdout=subprocess.DEVNULL)


def choose(page, button, path):
    with page.expect_file_chooser() as chooser:
        page.click(button)
    chooser.value.set_files(path)


def download(page, button, path):
    with page.expect_download(timeout=60000) as promise:
        page.click(button)
    promise.value.save_as(path)


class SceneBrowserFixture(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.folder = Path(cls.temp.name)
        make_scene(cls.folder)
        cls.api = sync_playwright().start()
        cls.browser = browser_for(cls.api)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.api.stop()
        cls.temp.cleanup()

    def setUp(self):
        self.page = p = self.browser.new_page(viewport={'width': 1320, 'height': 800})
        self.errors = []
        p.on('pageerror', lambda e: self.errors.append(str(e)[:150]))
        p.set_default_timeout(9000)
        p.goto((self.folder / 'index.html').as_uri())
        p.locator('#shots button').first.wait_for()

    def tearDown(self):
        self.page.close()
        self.assertEqual(self.errors, [])


class SceneBrowserTest(SceneBrowserFixture):
    def test_first_open_frame_does_not_follow_replacement_film(self):
        p = self.page
        url = p.url
        for value, expected in [('47', 47), ('48', 0), ('1.4', 0), ('2&frame=3', 0), ('27', 27)]:
            p.goto(url + '?frame=' + value)
            p.locator('#shots button').first.wait_for()
            self.assertEqual(p.evaluate('sceneDesk.observe().frame'), expected)
        self.assertEqual(p.evaluate('sceneDesk.observe().index'), 1)
        choose(p, '#open', self.folder / 'film.json')
        p.locator('#shots button:first-child.active').wait_for()
        self.assertEqual(p.evaluate('sceneDesk.observe().frame'), 0)

    def test_master_overlay(self):
        p = self.page
        def sample(frame):
            return p.evaluate("""frame=>{
                sceneDesk.seek(frame);
                const {pose,bones,time}=sceneDesk.observe().actors[0];
                return {time,stride:pose.stride,arm:bones.arm,hips:bones.hip};
            }""", frame)
        idle, running = sample(2), sample(8)
        p.select_option('#clip', 'slash')
        p.check('#keepMaster')
        opts = {'start':.125, 'end':.75, 'offset':.04, 'rate':.87, 'weight':.68, 'fadeIn':.03, 'fadeOut':.04}
        for name, value in opts.items():
            p.fill('#layer-' + name, str(value))
        p.check('#layer-loop')
        self.assertTrue(p.is_checked('#layer-drivePendulums'))
        p.click('#applyActor')
        current = 'sceneDesk.snapshot().shots[0].actors[0].overlay'
        self.assertEqual(p.evaluate(current), {**opts, 'loop':True})
        self.assertEqual(sample(2), idle)
        active = sample(8)
        self.assertEqual(active['hips'], running['hips'])
        self.assertEqual(active['stride'], running['stride'])
        self.assertNotEqual(active['arm'], running['arm'])
        p.click('#undo')
        self.assertEqual(sample(8), running)
        p.click('#redo')
        saved = self.folder / 'overlay.scene.json'
        download(p, '#save', saved)
        p.uncheck('#keepMaster')
        p.click('#applyActor')
        self.assertIsNone(p.evaluate(current))
        self.assertNotEqual(sample(8)['hips'], running['hips'])
        choose(p, '#open', saved)
        p.locator('#keepMaster:checked').wait_for()
        self.assertEqual(sample(8), active)
        p.uncheck('#layer-drivePendulums')
        p.click('#applyActor')
        self.assertEqual(p.evaluate(current), {**opts, 'loop':True, 'drivePendulums':False})
        download(p, '#save', self.folder / 'overlay-keep.scene.json')
        p.click('#undo')
        self.assertTrue(p.is_checked('#layer-drivePendulums'))
        choose(p, '#open', self.folder / 'overlay-keep.scene.json')
        p.locator('#layer-drivePendulums:not(:checked)').wait_for()
        p.check('#layer-drivePendulums')
        p.click('#applyActor')
        self.assertEqual(p.evaluate(current), {**opts, 'loop':True})
        p.fill('#layer-weight', '1.5')
        p.click('#applyActor')
        self.assertIn('混合权重', p.inner_text('#notice'))
        self.assertEqual(sample(8), active)

    def test_fractional_rate(self):
        p=self.page
        p.evaluate('sceneDesk.seek(24)')
        p.click('#oneShot')
        p.click('#settings')
        p.fill('#fps','1/0')
        p.click('#applySettings')
        self.assertIn('帧率',p.inner_text('#project output'))
        self.assertEqual(p.evaluate('sceneDesk.info().fps'),24)
        p.fill('#fps','30000/1001')
        p.click('#applySettings')
        self.assertEqual(p.evaluate('sceneDesk.info().fps'),30000/1001)
        self.assertEqual(p.evaluate('sceneDesk.info().frames'),60)
        self.assertEqual(p.evaluate('sceneDesk.observe().frame'),30)
        self.assertEqual(p.inner_text('#range'),'[ 30 , 60 )')
        self.assertIn('30000/1001',p.inner_text('#resolution'))
        p.click('#undo')
        self.assertEqual(p.evaluate('sceneDesk.observe().frame'),24)
        self.assertEqual(p.inner_text('#range'),'[ 24 , 48 )')
        p.click('#redo')
        self.assertEqual(p.evaluate('sceneDesk.observe().frame'),30)
        p.click('#settings')
        self.assertEqual(p.input_value('#fps'),'30000/1001')

    def test_binding_replacement_across_shots_undo_and_reload(self):
        p = self.page
        def hips():
            return p.evaluate("""()=>[6,30].map(i=>{
              sceneDesk.seek(i);return sceneDesk.observe().actors[0].bones.hip[4]})""")
        original = hips()
        choose(p, '#replace', self.folder / 'changed.json')
        p.get_by_text('已同步全部引用，可以撤销').wait_for()
        self.assertEqual(hips(), [x + 11 for x in original])
        p.click('#undo')
        self.assertEqual(hips(), original)
        p.click('#redo')
        p.click('[data-tab=camera]')
        p.fill('#scale', '1.25')
        p.click('#putKey')
        self.assertEqual(p.evaluate('sceneDesk.observe().camera.scale'), 1.25)
        box = p.locator('#frame').bounding_box()
        p.mouse.move(box['x']+45, box['y']+45)
        p.mouse.down()
        p.mouse.move(box['x']+85, box['y']+65, steps=10)
        p.mouse.up()
        shifted = p.evaluate('sceneDesk.observe().camera.x')
        self.assertLess(shifted, 240)
        p.click('#undo')
        self.assertEqual(p.evaluate('sceneDesk.observe().camera.x'), 240)
        p.click('#redo')
        saved = self.folder / 'saved.scene.json'
        download(p, '#save', saved)
        p.click('#delete')
        self.assertEqual(p.evaluate('sceneDesk.info().shots'), 1)
        choose(p, '#open', saved)
        p.locator('#shots button').nth(1).wait_for()
        self.assertEqual(hips(), [x+11 for x in original])
        self.assertAlmostEqual(p.evaluate('sceneDesk.observe().camera.x'), shifted)
        self.assertEqual(p.evaluate('sceneDesk.info().models'), 1)

    def test_independent_action_background_sound_and_frame_range(self):
        p = self.page
        p.click('#insert')
        p.select_option('#clip', 'hurt')
        p.locator('#mirror').check()
        p.click('#applyActor')
        p.evaluate('sceneDesk.seek(2)')
        first, second = p.evaluate('sceneDesk.observe().actors')
        self.assertNotEqual(first['bones']['torso'], second['bones']['torso'])
        p.click('[data-tab=background]')
        p.click('#forkGroup')
        p.click('#dropImage')
        self.assertEqual(p.evaluate('sceneDesk.snapshot().groups.map(g=>g.layers.length)'), [3, 2])
        p.click('[data-tab=sound]')
        p.select_option('#bus', 'music')
        choose(p, '#newSound', self.folder / 'accent.wav')
        p.locator('#pan').fill('-.8')
        p.click('#applySound')
        self.assertEqual(p.evaluate('sceneDesk.snapshot().music[0].pan'), -.8)
        p.evaluate('sceneDesk.seek(22)')
        p.click('#setStart')
        p.evaluate('sceneDesk.seek(25)')
        p.click('#setEnd')
        p.click('#export')
        download(p, '#zip', self.folder/'clip.zip')
        with zipfile.ZipFile(self.folder/'clip.zip') as z:
            self.assertEqual(len(z.namelist()), 6)
            self.assertEqual([f['frame'] for f in json.loads(z.read('frames.json'))['frames']], [22,23,24,25])
            self.assertEqual(len(z.read('mix.wav')), 44+4*4*2000)
            self.assertNotEqual(z.read('frame-000002.png'), z.read('frame-000003.png'))

    def test_webm_and_player(self):
        p = self.page
        p.click('#export')
        path = self.folder / 'browser.webm'
        download(p, '#webm', path)
        p.goto('about:blank')
        p.set_content('<input type="file"><video muted></video>')
        p.set_input_files('input', path)
        result = p.evaluate("""async()=>{
          const v=document.querySelector('video');
          await new Promise((ok,no)=>{
            v.onloadedmetadata=ok;v.onerror=no;v.src=URL.createObjectURL(document.querySelector('input').files[0]);
          });
          const canvas=document.createElement('canvas'),c=canvas.getContext('2d');canvas.width=480;canvas.height=270;
          const history=[];
          for(const t of [.25,1.3,.5]){
            await new Promise((ok,no)=>{v.onseeked=ok;v.onerror=no;v.currentTime=t});
            c.clearRect(0,0,480,270);c.drawImage(v,0,0);
            const data=c.getImageData(0,0,480,270).data;let max=0;
            for(let i=3;i<data.length;i+=4)max=Math.max(max,data[i]);
            history.push([data[3],max]);
          }
          return {history,duration:v.duration};
        }""")
        self.assertAlmostEqual(result['duration'], 2)
        for a,b in result['history']:
            self.assertLess(a, 5)
            self.assertGreater(b, 250)
