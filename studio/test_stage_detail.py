"""精修大图与侧栏共用句柄、屏幕移动和撤销。"""
from pathlib import Path
import subprocess
import tempfile
import unittest
from observe import HERE, browser_for, open_page, pack, sync_playwright
from rig_browser import snapshot
from test_skin_weights_editor import GET, handles
from test_timeline_sheet_browser import center


class StageDetail(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        root = Path(cls.temp.name)
        src, cls.html = root/'fixture.json', root/'editor.html'
        script = "import {warpFixture} from './test_warp_fixture.mjs';console.log(JSON.stringify(warpFixture()))"
        src.write_bytes(subprocess.check_output(['node','--input-type=module','-e',script],cwd=HERE))
        pack(src, cls.html, 'editor')
        cls.api = sync_playwright().start()
        cls.browser = browser_for(cls.api)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.api.stop()
        cls.temp.cleanup()

    def setUp(self):
        self.p = p = open_page(self.browser,self.html,(1366,880),False)
        self.addCleanup(p.close)
        self.errors = []
        p.set_default_timeout(6000)
        p.on('pageerror', lambda err: self.errors.append(str(err)))
        self.ui = p.locator('details').filter(has=p.get_by_label('建模类别')).first
        self.ui.locator('summary').first.click()
        self.surface = p.locator('.detail-board')

    def tearDown(self):
        self.assertEqual(self.errors, [])

    def choose(self,kind,entry):
        self.ui.get_by_label('建模类别').select_option(kind)
        self.ui.get_by_label('建模条目').select_option(entry)
        self.ui.get_by_text('图上编辑骨点与网格',exact=True).click()
        self.ui.get_by_role('button', name='展开骨点与网格大图').click()
        self.surface.wait_for()

    def test_weight(self):
        p, ui = self.p, self.ui
        p.locator('#board').press('+')
        main = p.locator('#board').bounding_box()
        self.choose('skin','woven')
        ui.get_by_label('权重骨骼').select_option('lower')
        ui.get_by_label('画布工具').select_option('set')
        ui.get_by_label('笔刷半径（源坐标）').fill('7')
        ui.get_by_label('笔刷权重',exact=True).fill('0.72')
        self.assertGreater(self.surface.bounding_box()['height'],210)
        initial = p.evaluate(GET)
        rev = p.evaluate('studio.snapshot().revision')
        for _ in range(4):
            p.locator('[data-view=zoomIn]').click()
        self.assertEqual(p.locator('[data-view=fit]').inner_text(),'400%')
        p.wait_for_function("""()=>{const v=document.querySelector('.detail-board>div');
            return Math.abs(v.shadowRoot.querySelector('[data-handle="7"]')?.getBoundingClientRect().width-9)<.01}""")
        x,y = handles(self.surface,[7])[0]
        p.mouse.move(x,y)
        snapshot(p,'detail-weight')
        p.mouse.click(x,y)
        p.wait_for_function('n=>studio.snapshot().revision===n+1',arg=rev)
        after = p.evaluate(GET)
        self.assertAlmostEqual(after['vertexWeights'][7]['lower'],.72, places=4)
        for i,row in enumerate(after['vertexWeights']):
            self.assertAlmostEqual(sum(row.values()),1)
            if i != 7:
                self.assertEqual(row,initial['vertexWeights'][i])
        peek = p.get_by_role('button',name='按住看效果')
        p.mouse.move(*center(peek))
        p.mouse.down()
        self.assertEqual(self.surface.evaluate('s=>getComputedStyle(s).opacity'),'0')
        snapshot(p,'detail-compare')
        p.mouse.up()
        self.assertEqual(self.surface.evaluate('s=>getComputedStyle(s).opacity'),'1')
        p.keyboard.press('Control+z')
        self.assertEqual(p.evaluate(GET),initial)
        p.keyboard.press('Escape')
        self.assertEqual(self.surface.count(),0)
        self.assertEqual(main,p.locator('#board').bounding_box())
        self.assertEqual(ui.locator('circle[data-handle]').count(),15)
        self.assertEqual(p.locator('[data-view=fit]').inner_text(),'141.4%')

    def test_rest_drag(self):
        p = self.p
        self.choose('skeleton','upper')
        tip = self.surface.locator('[data-handle=tip]')
        before = p.evaluate('studio.snapshot().rig.bones[0]')
        scale = tip.evaluate('e=>e.getScreenCTM().a')
        x,y = center(tip)
        p.mouse.move(x,y)
        p.mouse.down()
        p.mouse.move(x-3*scale,y+4*scale,steps=7)
        p.mouse.up()
        after = p.evaluate('studio.snapshot().rig.bones[0]')
        self.assertAlmostEqual(after['length'],(46**2+4**2)**.5,delta=.12)
        p.keyboard.press('Control+z')
        self.assertEqual(p.evaluate('studio.snapshot().rig.bones[0]'),before)
        self.ui.get_by_label('建模类别').select_option('constraint')
        self.surface.wait_for(state='detached')

    def test_key_shape_and_resize(self):
        p = self.p
        self.choose('form','bulge')
        node = self.surface.locator('[data-handle="7"]')
        for width,height in [(1366,880),(960,720),(680,830)]:
            p.set_viewport_size(dict(width=width,height=height))
            p.wait_for_function("""()=>{const v=document.querySelector('.detail-board>div');
                return Math.abs(v.shadowRoot.querySelector('[data-handle="7"]')?.getBoundingClientRect().width-9)<.01}""")
            x,y = center(node)
            region = p.locator('.canvas').bounding_box()
            self.assertTrue(region['x'] < x < region['x']+region['width'])
            self.assertTrue(region['y'] < y < region['y']+region['height'])
        before = p.evaluate('studio.snapshot().rig.forms[0]')
        p.mouse.move(x,y)
        p.mouse.down()
        p.mouse.move(x+8,y-7,steps=6)
        xx,yy = center(node)
        self.assertAlmostEqual(xx,x+8,delta=1)
        self.assertAlmostEqual(yy,y-7,delta=1)
        p.mouse.up()
        saved = p.evaluate('studio.snapshot().rig.forms[0]')
        self.assertEqual(len(saved['keys']),len(before['keys'])+1)
        self.assertNotEqual(saved['keys'][-1]['value']['offsets'][7],[0,0])
        p.keyboard.press('Control+z')
        self.assertEqual(before,p.evaluate('studio.snapshot().rig.forms[0]'))
        self.ui.get_by_role('button',name='收起骨点与网格大图').click()
        self.assertFalse(self.surface.count())

    def test_edit_authored_key(self):
        self.choose('form','bulge')
        p = self.p
        self.ui.get_by_role('button',name='smile=1，bend=35').click()
        node = self.surface.locator('[data-handle="12"]')
        point = 'e=>[e.cx.baseVal.value,e.cy.baseVal.value]'
        mesh = p.evaluate(GET+'.mesh')
        initial = p.evaluate('studio.snapshot().rig.forms[0].keys[0].value.offsets')
        start = node.evaluate(point)
        self.assertAlmostEqual(start[1],mesh['vertices'][12][1]+initial[12][1]+50,places=4)
        x,y = center(node)
        p.mouse.move(x,y)
        p.mouse.down()
        p.mouse.move(x-6,y-12,steps=5)
        live = node.evaluate(point)
        self.assertLess(live[1],start[1])
        p.mouse.up()
        self.assertEqual(node.evaluate(point),live)
        with p.expect_download() as data:
            p.locator('#save').click()
        saved = Path(self.temp.name)/'corrected.svgrig.json'
        data.value.save_as(saved)
        p.locator('#file').set_input_files(saved)
        self.surface.wait_for(state='detached')
        offsets = p.evaluate('studio.snapshot().rig.forms[0].keys[0].value.offsets')
        self.assertAlmostEqual(live[1],mesh['vertices'][12][1]+offsets[12][1]+50,places=4)
        self.assertEqual([i for i,row in enumerate(offsets) if row!=initial[i]],[12])

    def test_warp(self):
        p,ui = self.p,self.ui
        ui.get_by_label('建模类别').select_option('deformer')
        ui.get_by_label('建模条目').select_option('parent')
        ui.get_by_text('父子旋转与弯曲变形器',exact=True).click()
        ui.get_by_label('格点的参数坐标').fill('[0,0]')
        ui.get_by_label('软选区半径').fill('23')
        ui.get_by_role('button',name='展开修形大图').click()
        mesh = self.surface.locator('[data-warp-vertex="7"]')
        p.keyboard.press('+')
        x,y = center(mesh)
        p.mouse.move(x,y)
        p.mouse.down(button='middle')
        p.mouse.move(x+20,y-15,steps=4)
        p.mouse.up(button='middle')
        xx,yy = center(mesh)
        self.assertAlmostEqual(xx-x,20,delta=1)
        self.assertAlmostEqual(yy-y,-15,delta=1)
        read = 'studio.snapshot().rig.deformers[0]'
        before = p.evaluate(read)
        p.mouse.move(xx,yy)
        p.mouse.down()
        p.mouse.move(xx+18,yy-14,steps=10)
        snapshot(p,'detail-warp')
        p.mouse.up()
        self.assertNotEqual(p.evaluate(read),before)
        p.keyboard.press('Control+z')
        self.assertEqual(p.evaluate(read),before)
        p.get_by_role('button',name='返回舞台').click()
        self.assertTrue(ui.get_by_label('连续修形画布').is_visible())


if __name__ == '__main__':
    unittest.main()
