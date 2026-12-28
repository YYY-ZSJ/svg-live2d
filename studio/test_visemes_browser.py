"""本机离线 WAV 单独试听、真实鼠标改键、可逆替换与发行页回放。"""
import io
import json
import subprocess
import tempfile
import unittest
import wave
from pathlib import Path

from observe import HERE, browser_for, open_page, pack, sync_playwright
from rig_browser import saved_release, snapshot
from test_sound_browser import measure, tone


def make_actor(root):
    with wave.open(io.BytesIO(tone()), 'rb') as source, wave.open(str(root / 'input.wav'), 'wb') as wav:
        wav.setparams(source.getparams())
        wav.writeframes(source.readframes(48000) * 4)
    js = """import {fox} from './example-fox.mjs';import fs from 'node:fs';
    const m=fox(fs.readFileSync(process.argv[1]));
    const clip=m.animation.clips[0];clip.events=[{id:'mark',name:'mark',time:2.24}];
    clip.tracks.wide.find(p=>p[0]===2.2)[2]=[.33,.45,.66,.91];
    console.log(JSON.stringify(m))"""
    src = root / 'voice.json'
    src.write_bytes(subprocess.check_output(
        ['node', '--input-type=module', '-e', js, str(root / 'input.wav')], cwd=HERE))
    pack(src, root / 'index.html', 'editor')


class VisemeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.tmp.name)
        make_actor(cls.root)
        cls.api = sync_playwright().start()
        cls.browser = browser_for(cls.api)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.api.stop()
        cls.tmp.cleanup()

    def setUp(self):
        p = self.p = open_page(self.browser, self.root / 'index.html', (1340, 868), False)
        self.addCleanup(p.close)
        p.context.set_offline(True)
        self.errors = []
        p.on('pageerror', lambda error: self.errors.append(str(error)))
        p.set_default_timeout(6500)
        p.get_by_text('表情与录音口型', exact=True).click()
        p.locator('[data-perf=visemes] > summary').click()
        self.ui = lambda name: p.locator('[data-perf="' + name + '"]')
        self.ui('wave').wait_for()
        self.before = self.animation()

    def tearDown(self):
        self.assertFalse(self.errors)

    def animation(self):
        return self.p.evaluate('studio.snapshot().animation')

    def at(self, t):
        moment = self.ui('moment')
        moment.fill(str(t))
        moment.press('Enter')

    def test_solo(self):
        p, ui = self.p, self.ui
        measure(p)
        p.evaluate("""()=>{studio.seek(.73);window.hits=[];
          addEventListener('studio-motion-event',e=>hits.push(e.detail))}""")
        self.at(2.2)
        ui('hear').click()
        p.wait_for_function("studio.audioState().voices.length===1&&level()[0]>.11")
        p.wait_for_function("!studio.audioState().enabled")
        self.assertEqual(p.evaluate("studio.snapshot().workspace.time"), .73)
        self.assertEqual(p.evaluate("hits"), [])
        self.assertAlmostEqual(p.evaluate("starts[0].offset"), 2)
        ui('all').click()
        p.wait_for_function("studio.audioState().voices.length===1")
        self.assertFalse(p.evaluate("studio.snapshot().workspace.playing"))
        ui('stop').click()
        self.assertFalse(p.evaluate("studio.audioState().enabled"))
        self.assertEqual(self.animation(), self.before)
        self.assertEqual(p.evaluate("studio.observe().pose.round"), 1)

    def test_select_correct_move_and_release(self):
        p, ui = self.p, self.ui
        ui('adjust').evaluate("e=>e.scrollIntoView({block:'center'})")
        r = ui('wave').bounding_box()
        x = lambda t: r['x'] + t * r['width'] / 4
        y = r['y'] + r['height'] / 2
        p.mouse.move(x(.2), y)
        p.mouse.down()
        p.mouse.move(x(2.2), y, steps=22)
        p.mouse.up()
        self.assertEqual(ui('shape').input_value(), 'U')
        self.assertEqual(ui('moment').input_value(), '2.2')
        ui('zoom').select_option('4')
        self.assertIn('1.700', ui('bounds').inner_text())
        ui('num1').fill('.37')
        self.assertEqual(p.evaluate("studio.observe().pose.wide"), .37)
        self.assertEqual(self.animation(), self.before)
        snapshot(p, 'vowels')
        ui('fix').click()
        expected = json.loads(json.dumps(self.before))
        key = next(k for k in expected['clips'][0]['tracks']['wide'] if k[0] == 2.2)
        key[1] = .37
        self.assertEqual(self.animation(), expected)
        p.locator('#undo').click()
        self.assertEqual(self.animation(), self.before)
        p.locator('#redo').click()
        ui('next').click()
        self.assertEqual(ui('moment').input_value(), '2.31')
        ui('prev').click()
        ui('wave').scroll_into_view_if_needed()
        r = ui('wave').bounding_box()
        p.keyboard.down('Shift')
        p.mouse.move(r['x'] + r['width'] / 2, r['y'] + 14)
        p.mouse.down()
        p.mouse.move(r['x'] + r['width'] * .55, r['y'] + 14, steps=8)
        p.mouse.up()
        p.keyboard.up('Shift')
        moved = float(ui('moment').input_value())
        self.assertAlmostEqual(moved, 2.25, delta=.005)
        for keys in expected['clips'][0]['tracks'].values():
            next(k for k in keys if k[0] == 2.2)[0] = moved
        self.assertEqual(self.animation(), expected)
        self.at(.7)
        ui('shape').select_option('M')
        ui('fix').click()
        self.assertEqual(p.evaluate("studio.observe().pose.closed"), 1)
        ui('deleteMouth').click()
        self.assertEqual(self.animation(), expected)
        play = """runtime=>Array.from({length:241},(_,i)=>{
          runtime.seek(i/60);const {open,wide,round,closed}=(runtime.actor??runtime).observe().pose;
          return [open,wide,round,closed];
        })"""
        reference = p.evaluate('(' + play + ')(studio)')
        saved = saved_release(p, self.root)
        self.assertEqual(json.loads(saved.read_text(encoding='utf8'))['animation'], expected)
        self.assertEqual(p.evaluate('(' + play + ')(svgLive2D)'), reference)

    def test_import_preview_and_round_trip(self):
        p, ui = self.p, self.ui
        with p.expect_download() as file:
            ui('saveMouth').click()
        archive = self.root / 'original.visemes.json'
        file.value.save_as(archive)
        ui('inputCues').locator('summary').click()
        data = b'0.00\tX\n0.09\tA\n0.30\tD\n0.70\tF\n3.99\tX\n'
        ui('cueFile').set_input_files(dict(name='line.tsv', mimeType='text/plain', buffer=data))
        p.wait_for_function("document.querySelector('[data-perf=cues]').value.includes('3.99')")
        ui('bake').click()
        self.assertIn('Rhubarb', ui('changes').inner_text())
        self.assertIn('覆盖', ui('changes').inner_text())
        self.assertEqual(self.animation(), self.before)
        self.at(.18)
        self.assertEqual(p.evaluate("studio.observe().pose.closed"), 1)
        self.assertTrue(ui('fix').is_disabled())
        ui('cancelMouth').click()
        self.assertEqual(self.animation(), self.before)
        ui('tryMouth').click()
        ui('bake').click()
        changed = self.animation()
        self.assertNotEqual(changed, self.before)
        self.assertEqual(changed['layers'], self.before['layers'])
        self.assertEqual(changed['clips'][0]['performance'], self.before['clips'][0]['performance'])
        ui('cueFile').set_input_files(archive)
        p.wait_for_function("document.querySelector('[data-perf=cues]').value.includes('svg-live2d.visemes')")
        ui('tryMouth').click()
        ui('bake').click()
        self.assertEqual(self.animation(), self.before)
        ui('takes').select_option('')
        ui('cueId').fill('take2')
        ui('cueId').press('Tab')
        ui('cueTime').fill('3')
        ui('cues').fill('time,shape\n0,M\n.3,I\n.9,sil')
        ui('place').check()
        ui('bake').click()
        self.assertEqual(self.animation()['layers'][-1]['clip'], 'take2')
        p.locator('#undo').click()
        self.assertEqual(self.animation(), self.before)


if __name__ == '__main__':
    unittest.main()
