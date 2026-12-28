"""实际方向盘、转头修形、手动键保护和脱机发行页的姿态往返。"""
import json
import tempfile
import unittest
from pathlib import Path

from observe import browser_for, open_page, sync_playwright
from rig_browser import fixture, saved_release, snapshot

SAMPLE = """runtime=>Array.from({length:241},(_,i)=>{
  runtime.seek(i/60);
  const {pose,modeling}= (runtime.actor??runtime).observe();
  if(Object.keys(modeling.folded).length)throw Error('下颌翻面 '+i);
  const svg=runtime.actor?.svg??document.querySelector('#drawing>svg');
  const visible=id=>{
    for(let n=svg.getElementById(id);n&&n!==svg;n=n.parentElement){
      const s=getComputedStyle(n);
      if(s.display==='none'||s.visibility==='hidden'||+s.opacity===0)return false;
    }
    return true;
  };
  const channels=['yaw','pitch','blink','gaze','open','wide','round','closed','sway','chime'];
  const matrix=['face','nose','pupilL','browR','chainL'].map(id=>svg.getElementById(id).getAttribute('transform'));
  return {pose:channels.map(id=>pose[id]),matrix,show:['pupilL','pupilR','lidL','lidR','vowel','lipline'].map(visible)};
})"""


class FaceForms(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        fixture(self.root, 'lantern')
        api = sync_playwright().start()
        self.addCleanup(api.stop)
        browser = browser_for(api)
        self.addCleanup(browser.close)
        self.p = open_page(browser, self.root/'editor.html', (1360, 890), False)
        self.p.context.set_offline(True)
        self.p.set_default_timeout(8000)
        self.errors = []
        self.p.on('pageerror', lambda error: self.errors.append(str(error)))
        self.ui('panel').locator('summary').first.click()

    def ui(self, key):
        return self.p.locator('[data-face="'+key+'"]')

    def direction(self, text):
        self.ui('pad').get_by_text(text, exact=True).click()

    def nose(self):
        data = self.p.evaluate("studio.snapshot().rig.forms.find(f=>f.id==='faceXY-nose').keys")
        return {tuple(k['at']): k for k in data}

    def test_drag_and_undo(self):
        p = self.p
        before = p.evaluate('studio.snapshot()')
        self.assertEqual(self.ui('parts').locator('span').count(), 16)
        self.ui('preview').click()
        self.assertIn('面积下界', self.ui('report').inner_text())
        self.direction('右上')
        self.assertEqual(p.evaluate('[studio.observe().pose.yaw,studio.observe().pose.pitch]'), [1,-1])
        self.assertEqual(p.evaluate('studio.snapshot().rig'), before['rig'])
        self.ui('cancel').click()
        self.assertEqual(p.evaluate('studio.snapshot().revision'), before['revision'])
        self.ui('apply').click()
        self.assertEqual(p.evaluate('studio.snapshot().rig.forms.length'), 36)
        self.assertEqual(p.evaluate("studio.snapshot().rig.skins[0].mesh.triangles.length"), 72)
        snapshot(p, 'face')
        self.ui('pad').scroll_into_view_if_needed()
        box = self.ui('pad').bounding_box()
        def drag(dx, dy, steps):
            p.mouse.move(box['x']+box['width']/6,box['y']+box['height']/6)
            p.mouse.down()
            p.mouse.move(box['x']+box['width']*dx,box['y']+box['height']*dy,steps=steps)
            p.mouse.up()
            return p.evaluate('[studio.observe().pose.yaw,studio.observe().pose.pitch]')
        self.assertEqual(drag(1.25, 1.2, 1), [1,1])
        pose = drag(.65, .4, 7)
        self.assertAlmostEqual(pose[0], .45, delta=.025)
        self.assertAlmostEqual(pose[1], -.3, delta=.025)
        self.assertFalse(self.ui('edit').is_visible())
        self.direction('左下')
        self.assertTrue(self.ui('edit').is_visible())
        p.locator('#undo').click()
        self.assertEqual(p.evaluate('studio.snapshot().rig'), before['rig'])
        p.locator('#redo').click()
        self.assertEqual(p.evaluate('studio.snapshot().rig.forms.length'), 36)
        self.assertFalse(self.errors)

    def test_drag_mirrored_layer(self):
        p = self.p
        self.ui('apply').click()
        self.direction('右上')
        self.ui('target').select_option('faceXY-eyeR')
        self.ui('handle').check()
        dot = p.get_by_label('拖动此格五官')
        self.assertTrue(dot.is_visible(),self.ui('report').inner_text())
        pos = """()=>{
          const s=studio.snapshot(),f=s.rig.forms.find(f=>f.id==='faceXY-eyeR');
          const m=document.querySelector('#drawing #eyeR').getScreenCTM();
          const p=new DOMPoint(...f.pivot).matrixTransform(m);
          return [p.x,p.y,s.revision];
        }"""
        start = p.evaluate(pos)
        self.assertLess(p.evaluate("document.querySelector('#drawing #eyeR').getScreenCTM().a"), 0)
        self.assertEqual(p.evaluate("xy=>document.elementFromPoint(...xy).getAttribute('aria-label')", start[:2]),'拖动此格五官')
        snapshot(p, 'eye-anchor')
        p.mouse.move(*start[:2])
        p.mouse.down()
        p.mouse.move(start[0]+30, start[1]+14, steps=2)
        p.keyboard.press('Escape')
        p.mouse.up()
        self.assertEqual(start, p.evaluate(pos))
        p.mouse.move(*start[:2])
        p.mouse.down()
        p.mouse.move(start[0]+19, start[1]-8, steps=4)
        moved = p.evaluate(pos)
        self.assertEqual(moved[2], start[2])
        p.mouse.up()
        p.wait_for_function('r=>studio.snapshot().revision===r+1', arg=start[2])
        end = p.evaluate(pos)
        for i, delta in enumerate((19,-8)):
            self.assertAlmostEqual(moved[i]-start[i], delta, delta=.02)
            self.assertAlmostEqual(end[i]-start[i], delta, delta=.02)
        p.locator('#undo').click()
        self.assertEqual(p.evaluate("studio.snapshot().rig.forms.find(f=>f.id==='faceXY-eyeR').keys.filter(k=>!k.generated).length"), 0)
        self.direction('右上')
        self.ui('lock').click()
        self.assertTrue(self.ui('key').is_disabled())
        self.assertFalse(dot.count())
        self.assertFalse(self.errors)

    def test_correct_and_publish(self):
        p = self.p
        self.ui('apply').click()
        self.ui('target').select_option('faceXY-nose')
        self.direction('右上')
        self.ui('mx').fill('12.5')
        self.ui('key').click()
        self.direction('左下')
        self.ui('lock').click()
        old = self.nose()
        self.assertEqual(old[1,-1]['value']['move'][0], 12.5)
        self.assertFalse(old[1,-1].get('generated'))
        self.assertTrue(old[-1,1]['locked'])
        self.ui('horizontal').fill('18')
        self.ui('preview').click()
        self.assertIn('2 格保留', self.ui('report').inner_text())
        self.ui('apply').click()
        new = self.nose()
        self.assertEqual(new[1,-1], old[1,-1])
        self.assertEqual(new[-1,1], old[-1,1])
        self.assertNotEqual(new[1,0], old[1,0])
        self.direction('右上')
        self.ui('reset').click()
        restored = self.nose()
        self.assertTrue(restored[1,-1]['generated'])
        self.assertEqual(restored[-1,1], old[-1,1])
        p.locator('#undo').click()
        self.assertEqual(new, self.nose())
        self.ui('parts').get_by_role('button', name='解除 nose 的转头绑定').click()
        self.assertEqual(p.evaluate("studio.snapshot().rig.forms.length"), 35)
        p.locator('#undo').click()
        self.assertEqual(new, self.nose())
        reference = p.evaluate('('+SAMPLE+')(studio)')
        self.assertEqual(reference[0]['show'], [True,True,False,False,False,True])
        for frame in (54, 172):
            self.assertEqual(reference[frame]['show'][:4], [False,False,True,True])
        self.assertEqual(reference[13]['show'][4:], [True,False])
        self.assertEqual(reference[192]['show'][4:], [False,True])
        saved = saved_release(p, self.root)
        forms = json.loads(saved.read_text(encoding='utf8'))['rig']['forms']
        self.assertEqual(next(f['face']['horizontal'] for f in forms if f['id']=='faceXY-face'), 18)
        self.assertTrue(p.evaluate('('+SAMPLE+')(svgLive2D)') == reference)
        self.assertFalse(self.errors)


if __name__ == '__main__':
    unittest.main()
