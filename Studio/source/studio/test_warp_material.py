"""在离线画布实刷双眉、发束和衣袖，并对比松手前后和撤销后的底图。"""
from io import BytesIO
from pathlib import Path
import subprocess
import tempfile
import unittest
from PIL import Image, ImageChops
from observe import HERE, browser_for, open_page, pack, sync_playwright
from rig_browser import snapshot
from test_timeline_sheet_browser import center


SOURCE = """import {warpFixture,hairWarpFixture} from './test_warp_fixture.mjs';
import {expressionLesson} from './example-expression.mjs';
const name=process.argv[1];
const m=name==='brow'?expressionLesson():name==='hair'?hairWarpFixture():warpFixture();
if(name==='mirror')m.rig.deformers[0].frame=[-1,0,0,1,126,50];
if(name==='solid'||name==='half'){
 m.pose.smile=1;
 const f=m.rig.forms[0];
 f.axes=[f.axes[0]];f.keys=[{at:[1],value:{opacity:name==='half'?.5:1}}];
}
if(name==='fold')m.rig.deformers[0].keys.at(-1).value.offsets[7]=[65,0];
console.log(JSON.stringify(m));"""


def art(page):
    # Read the artwork without superimposing the cursor or editing dots.
    png = page.locator('.warp-art').screenshot(style='.warp-stage>svg{opacity:0!important}')
    return Image.open(BytesIO(png)).convert('RGB')


def changed(a,b):
    r,g,b = ImageChops.difference(a,b).split()
    return sum(ImageChops.lighter(r,ImageChops.lighter(g,b)).histogram()[9:])


class LiveMaterial(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.api = sync_playwright().start()
        cls.browser = browser_for(cls.api)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.api.stop()
        cls.temp.cleanup()

    def load(self,name,target):
        root = Path(self.temp.name)
        src, html = root/'fixture.json', root/'edit.html'
        command = ['node','--input-type=module','-e',SOURCE,name]
        src.write_bytes(subprocess.check_output(command,cwd=HERE))
        pack(src,html,'editor')
        p = open_page(self.browser,html,(1366,880),False)
        self.addCleanup(p.close)
        errors = []
        p.on('pageerror',lambda e:errors.append(str(e)))
        self.addCleanup(self.assertEqual,errors,[])
        p.set_default_timeout(6000)
        ui = p.locator('details').filter(has=p.get_by_label('建模类别')).first
        ui.locator('summary').first.click()
        ui.get_by_label('建模类别').select_option('deformer')
        ui.get_by_label('建模条目').select_option(target)
        ui.get_by_text('父子旋转与弯曲变形器',exact=True).click()
        ui.get_by_label('软选区半径').fill('38')
        ui.get_by_role('button',name='展开修形大图').click()
        return p,ui

    def stroke(self,name,target,n,vertex):
        p,ui = self.load(name,target)
        self.assertEqual(ui.get_by_label('局部画稿状态').inner_text(),f'{n} 层')
        show = ui.get_by_label('显示受控画稿')
        show.uncheck()
        empty = art(p)
        show.check()
        before = art(p)
        self.assertGreater(changed(empty,before),250)
        initial = p.evaluate('studio.snapshot().rig.deformers')
        start = p.evaluate('studio.snapshot().revision')
        x,y = center(p.locator(f'[data-warp-vertex="{vertex}"]'))
        p.mouse.move(x,y)
        p.mouse.down()
        p.mouse.move(x+7,y-17,steps=9)
        live = art(p)
        self.assertEqual(p.evaluate('studio.snapshot().revision'),start)
        snapshot(p,'warp-'+name)
        p.mouse.up()
        p.wait_for_function('n=>studio.snapshot().revision===n+1',arg=start)
        self.assertGreater(changed(before,live),100)
        self.assertGreater(changed(before,art(p)),100)
        p.keyboard.press('Control+z')
        self.assertEqual(p.evaluate('studio.snapshot().rig.deformers'),initial)
        after = art(p)
        self.assertIsNone(ImageChops.difference(before,after).getbbox())
        print(name,changed(empty,before),changed(before,live))

    def test_brows(self):
        self.stroke('brow','forehead',2,6)

    def test_branches(self):
        self.stroke('hair','hairBox',2,8)

    def test_mirror(self):
        self.stroke('mirror','parent',1,7)

    def test_opacity(self):
        def contrast(name):
            p,ui = self.load(name,'parent')
            painted = art(p)
            ui.get_by_label('显示受控画稿').uncheck()
            hist = ImageChops.difference(art(p),painted).convert('L').histogram()
            return sum(v*n for v,n in enumerate(hist))
        ratio = contrast('half') / contrast('solid')
        print('opacity ratio',round(ratio,4))
        self.assertAlmostEqual(ratio,.5,delta=.01)

    def test_fold(self):
        p,ui = self.load('fold','parent')
        self.assertIn('局部翻面',ui.get_by_label('局部画稿状态').inner_text())
        self.assertTrue(p.locator('[data-warp-fold]').get_attribute('d'))
        snapshot(p,'warp-fold')


if __name__=='__main__':
    unittest.main()
