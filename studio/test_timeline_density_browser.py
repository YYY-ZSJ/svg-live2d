"""高密度时间轴不减键，真点击选中、定位、放大和修改都回到同一时刻。"""
import subprocess
import tempfile
import unittest
from pathlib import Path

from observe import HERE, browser_for, open_page, pack, sync_playwright


PROJECT = """import {blankProject} from './project-settings.mjs';
const m=blankProject('长录制',640,360);
m.source.svg.push(['circle',{cx:'100',cy:'100',r:'25'}]);
m.animation.duration=60;
for(const id of ['yaw','look']){
  m.rig.parameters[id]={min:-1,max:1};m.pose[id]=0;
  m.animation.tracks[id]=Array.from({length:1801},(_,i)=>[i/30,i===900?1:0,'linear']);
}
console.log(JSON.stringify(m));"""


class DenseSheet(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.file = Path(tmp.name)/'edit.html'
        src = Path(tmp.name)/'long.json'
        src.write_bytes(subprocess.check_output(['node','--input-type=module','-e',PROJECT],cwd=HERE))
        pack(src,cls.file,'editor')
        api = sync_playwright().start()
        cls.addClassCleanup(api.stop)
        cls.browser = browser_for(api)
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = p = open_page(self.browser,self.file,(1420,820),False)
        self.addCleanup(p.close)
        p.set_default_timeout(8000)
        self.errors = []
        p.on('pageerror',lambda e:self.errors.append(str(e)[:200]))
        self.sheet = p.locator('.motion-sheet')
        p.locator('[data-view=timeline]').click()
        self.el('dots').first.wait_for()
        self.el('fps').fill('30')
        self.el('fps').press('Tab')

    def tearDown(self):
        self.assertEqual(self.errors,[])

    def el(self,k):
        return self.sheet.locator(f'[data-{k}]')

    def selected(self):
        return self.sheet.locator('[data-key][aria-pressed=true]')

    def times(self):
        return self.page.evaluate('studio.snapshot().animation.tracks.yaw.map(k=>k[0])')

    def test_pick_exact_peak_and_step_in_detail(self):
        times = self.times()
        self.assertEqual(len(times),1801)
        self.assertEqual(self.el('dots').count(),2)
        self.assertLess(self.el('key').count(),10)
        plot = self.el('plot')
        box = plot.bounding_box()
        # The only non-zero sample stands clear of both adjacent dots.
        self.page.mouse.click(box['x']+box['width']/2,box['y']+8)
        self.assertEqual(self.selected().get_attribute('data-track'),'param:yaw')
        self.assertEqual(self.selected().get_attribute('data-key'),'900')
        self.el('zoom').select_option('frame')
        self.assertTrue(self.selected().evaluate("""n=>{
            const b=n.getBoundingClientRect(), r=n.closest('[data-rows]').getBoundingClientRect();
            return b.left>r.left && b.right<r.right;
        }"""))
        self.selected().hover()
        self.assertEqual(self.selected().locator('title').text_content(),self.selected().get_attribute('aria-label'))
        self.assertIn('900 帧',self.selected().locator('title').text_content())
        self.assertLess(self.el('key').count(),240)
        self.assertLess(self.el('ruler').locator('text').count(),100)
        self.el('next').click()
        self.assertEqual(self.selected().get_attribute('data-key'),'901')
        plot.press('[')
        self.assertEqual(self.selected().get_attribute('data-key'),'900')
        self.el('input').fill('0.75')
        self.el('write').click()
        self.page.wait_for_function('studio.snapshot().animation.tracks.yaw[900][1]===.75')
        self.assertEqual(self.times(),times)
        self.page.click('#undo')
        self.assertEqual(self.page.evaluate('studio.snapshot().animation.tracks.yaw[900][1]'),1)
        self.assertEqual(self.times(),times)

    def test_box_uses_underlying_keys_beyond_markers(self):
        box = self.el('plot').bounding_box()
        x,y,w = box['x'],box['y'],box['width']
        mouse = self.page.mouse
        mouse.move(x+10+w*.25,y+2)
        mouse.down()
        mouse.move(x+10+w*.50,y+34,steps=5)
        mouse.up()
        status = self.el('status').text_content()
        self.assertRegex(status,r'已选 [4-5]\d{2} 个键')
        self.assertLess(self.el('key').count(),10)
        self.el('copy').click()
        self.assertIn('个键',self.el('paste').get_attribute('title'))
        self.assertEqual(len(self.times()),1801)
