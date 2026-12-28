"""在离线编辑器实拖关键帧、联动切线、分量自动键和命中事件，重开后复核。"""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from observe import HERE, browser_for, open_page, pack, sync_playwright


def center(node):
    b = node.bounding_box()
    return b['x'] + b['width']/2, b['y'] + b['height']/2


class TimelineSheet(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.tmp.name)
        src = cls.root/'strike.json'
        script = """import {strike,revisedSleeve} from './example-strike.mjs';
        import fs from 'node:fs';
        const m=strike();
        fs.writeFileSync(process.argv[1],revisedSleeve(m));
        console.log(JSON.stringify(m))"""
        cls.revision=cls.root/'sleeve-v2.svg'
        src.write_bytes(subprocess.check_output(['node','--input-type=module','-e',script,cls.revision],cwd=HERE))
        cls.editor = cls.root/'studio.html'
        pack(src, cls.editor, 'editor')
        cls.api = sync_playwright().start()
        cls.browser = browser_for(cls.api)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.api.stop()
        cls.tmp.cleanup()

    def setUp(self):
        self.p = p = open_page(self.browser,self.editor,(1280,800),False)
        self.errors = []
        p.on('pageerror',lambda e:self.errors.append(str(e)[:160]))
        p.set_default_timeout(6000)
        self.panel = p.locator('.motion-sheet')
        self.panel.locator('summary').click()
        self.el('wide').click()
        p.wait_for_function("document.querySelector('.motion-sheet [data-plot]').clientWidth>400")

    def tearDown(self):
        self.p.close()
        self.assertFalse(self.errors)

    def el(self,key):
        return self.panel.locator('[data-'+key+']')

    def key(self,track,index):
        return self.panel.locator(f'[data-track="{track}"][data-key="{index}"]')

    def drag(self,node,dx,dy=0,cancel=False):
        p = self.p
        x,y = center(node)
        p.mouse.move(x,y)
        p.mouse.down()
        p.mouse.move(x+dx,y+dy,steps=8)
        if cancel:
            p.keyboard.press('Escape')
        p.mouse.up()

    def animation(self):
        return self.p.evaluate('studio.snapshot().animation')

    def test_precision_move(self):
        p = self.p
        board = p.locator('#board').bounding_box()
        self.assertLess(board['y']+board['height'],self.panel.bounding_box()['y'])
        self.assertLess(self.el('run').bounding_box()['y'],773)
        before = self.animation()
        wrist = self.key('bone:wrist',2)
        glow = self.key('tint:glow',2)
        cuff = self.key('deform:cuff',1)
        x,y = center(wrist)
        q = max(center(k)[1] for k in [wrist,glow,cuff])
        p.mouse.move(x-10,y-6)
        p.mouse.down()
        p.mouse.move(x+12,q+6,steps=5)
        p.mouse.up()
        self.assertEqual(self.panel.locator('[data-key][aria-pressed=true]').count(),3,self.el('status').inner_text())
        delta = (self.el('plot').bounding_box()['width']-20)/24*2
        self.drag(wrist,delta,cancel=True)
        self.assertEqual(before,self.animation())
        wrist.click()
        glow.click(modifiers=['Control'])
        cuff.click(modifiers=['Control'])
        wrist.scroll_into_view_if_needed()
        self.drag(wrist,delta)
        after = self.animation()
        self.assertEqual(p.evaluate('studio.snapshot().revision'),1,self.el('status').inner_text())
        for i,j in [(0,2),(1,2),(2,1)]:
            self.assertAlmostEqual(after['propertyTracks'][i]['keys'][j][0],14/24)
        self.assertEqual(after['events'],before['events'])
        p.locator('#undo').click()
        self.assertEqual(before,self.animation())

    def test_keyboard_clipboard(self):
        p = self.p
        before = self.animation()
        for n, (row, key) in enumerate([('bone:wrist', 2), ('deform:cuff', 1), ('events', 0)]):
            self.key(row, key).click(modifiers=['Control'] if n else [])
        chosen = self.panel.locator('[data-key][aria-pressed=true]')
        self.assertEqual(chosen.count(), 3)
        p.keyboard.press('ArrowRight')
        p.keyboard.press('ArrowRight')
        self.assertEqual(chosen.count(), 3, self.el('status').inner_text())
        moved = self.animation()
        self.assertEqual(self.el('cursor').input_value(),'14')
        self.assertAlmostEqual(moved['propertyTracks'][0]['keys'][2][0], 14/24)
        self.assertEqual([(v['id'], round(v['time']*24)) for v in moved['events']], [('ring', 12), ('hit', 14)])
        p.keyboard.press('Control+x')
        self.assertEqual(len(self.animation()['events']), 1)
        self.assertEqual(self.animation()['events'][0]['id'], 'ring')
        self.el('clip').select_option('draft')
        ruler = self.el('ruler').bounding_box()
        p.mouse.click(ruler['x']+10+(ruler['width']-20)/3, ruler['y']+12)
        p.keyboard.press('Control+v')
        dst = self.animation()['clips'][0]
        self.assertEqual([r['id'] for r in dst.get('propertyTracks', [])], ['wrist', 'cuff'], self.el('status').inner_text())
        self.assertEqual(dst['events'][0]['payload'], {'point':'blade'})
        self.assertAlmostEqual(dst['events'][0]['time'], 8/24)
        self.assertAlmostEqual(dst['propertyTracks'][0]['keys'][0][0], 8/24)
        self.assertEqual(dst['propertyTracks'][1]['keys'][0][1], before['propertyTracks'][2]['keys'][1][1])
        self.el('paste').click()
        self.assertIn('冲突', self.el('status').inner_text())
        self.assertEqual(p.evaluate('studio.snapshot().revision'), 4)
        self.el('plot').press('Control+a')
        self.assertEqual(chosen.count(), 3)
        p.keyboard.press('Delete')
        self.assertEqual(self.panel.locator('[data-key]').count(), 0)
        p.keyboard.press('Control+z')
        self.assertEqual(self.animation()['clips'][0], dst)
        for _ in range(4):
            p.keyboard.press('Control+z')
        self.assertEqual(before, self.animation())

    def test_shortcuts_leave_input_and_endpoints_alone(self):
        self.key('bone:wrist', 0).click()
        self.p.keyboard.press("ArrowLeft")
        self.assertIn('超出', self.el('status').inner_text())
        self.assertEqual(self.p.evaluate("studio.snapshot().revision"), 0)
        self.el('cursor').focus()
        self.p.keyboard.press("Control+a")
        self.p.keyboard.press("Delete")
        self.assertEqual(self.el('cursor').input_value(), '')
        self.assertEqual(self.p.evaluate("studio.snapshot().revision"), 0)

    def test_handles_and_copy(self):
        p = self.p
        wrist = self.key('bone:wrist',1)
        wrist.click()
        initial = self.animation()
        self.el('link').check()
        self.drag(self.panel.locator('[data-handle="0"]'),-15,-19)
        keys = self.animation()['propertyTracks'][0]['keys']
        self.assertNotEqual(keys,initial['propertyTracks'][0]['keys'],self.el('status').inner_text())
        a,b = keys[0][2],keys[1][2]
        self.assertAlmostEqual((1-a[3])*(-11)/(1-a[2]),b[1]*46/b[0],places=3)
        self.el('copy-curve').click()
        self.key('tint:glow',1).click()
        self.el('paste-curve').click()
        self.assertEqual(self.animation()['propertyTracks'][1]['keys'][1][2],b)
        p.locator('#undo').click()
        p.locator('#undo').click()
        self.assertEqual(initial,self.animation())
        self.el('full').click()
        self.el('destination').select_option('draft')
        self.el('end').fill('16')
        self.el('run').click()
        copied = self.animation()['clips'][0]
        self.assertAlmostEqual(copied['events'][0]['time'],1/3)
        self.el('clip').select_option('draft')
        self.el('cursor').fill('8')
        self.el('cursor').press('Enter')
        self.assertAlmostEqual(p.evaluate("studio.observe().modeling.properties.bones.wrist.angle"),27)
        self.assertEqual(p.evaluate("studio.observe().modeling.slots.trail"),'arc5')
        self.assertEqual(self.animation()['propertyTracks'],initial['propertyTracks'])

    def test_component_event_and_reopen(self):
        p = self.p
        before=p.evaluate('studio.snapshot()')
        self.el('wide').click()
        source = p.get_by_text('更新分层 SVG · 保留绑定',exact=True).locator('..')
        source.locator('summary').click()
        source.locator('input[type=file]').set_input_files(self.revision)
        source.locator('textarea').fill('sleeve-v2=sleeve')
        source.locator('[data-preview]').click()
        source.locator('[data-apply]').click()
        updated=p.evaluate('studio.snapshot()')
        self.assertIn('pin-shine',json.dumps(updated['source']))
        self.assertEqual(before['rig'],updated['rig'])
        self.assertEqual(before['animation'],updated['animation'])
        self.el('wide').click()
        self.key('deform:cuff',1).click()
        self.el('part').select_option('15')
        self.el('auto').check()
        self.el('cursor').fill('10')
        self.el('cursor').press('Enter')
        positions = p.evaluate("studio.propertiesAt(10/24).deforms.sleeve")
        self.el('input').fill('-4')
        self.el('input').press('Enter')
        positions[7][1]=-4
        self.assertEqual(positions,p.evaluate("studio.propertiesAt(10/24).deforms.sleeve"))
        self.key('events',0).click()
        self.el('event').fill('回锋命中')
        self.el('event').press('Enter')
        self.key('material:flash',2).click()
        self.el('part').select_option('3')
        self.el('input').fill('.61')
        self.el('input').press('Enter')
        a = self.animation()
        self.assertEqual(a['materials'][0]['keys'][2]['add'],[.61,.54,.48])
        self.assertEqual([e['name'] for e in a['events']],['回锋命中','金属声'])
        self.assertEqual(a['events'][0]['payload'],{'point':'blade'})
        self.el('full').click()
        self.el('end').fill('16')
        self.el('resize').check()
        self.el('run').click()
        result = self.animation()
        self.assertAlmostEqual(result['duration'],16/24,msg=self.el('status').inner_text())
        self.assertAlmostEqual(result['events'][0]['time'],8/24)
        self.assertAlmostEqual(result['materials'][0]['keys'][2]['at'],8/24)
        self.assertEqual(result['clips'],before['animation']['clips'])
        with p.expect_download() as dl:
            p.locator('#save').click()
        f = self.root/'saved.json'
        dl.value.save_as(f)
        self.assertEqual(json.loads(f.read_bytes())['animation'],result)
        player = self.root/'player.html'
        pack(f,player)
        r = open_page(self.browser,player,(1280,800),False)
        for i in range(17):
            js = 't=>studio.seek(t).modeling'
            self.assertEqual(p.evaluate(js,i/24),r.evaluate(js,i/24))
        r.close()
        p.locator('#undo').click()
        self.assertEqual(a,self.animation())
        for _ in range(4):
            p.locator('#undo').click()
        restored=p.evaluate('studio.snapshot()')
        self.assertEqual(before['source'],restored['source'])
        self.assertEqual(before['animation'],restored['animation'])


if __name__ == '__main__':
    unittest.main()
