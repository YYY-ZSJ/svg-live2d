"""控制格笔迹、越界、扩边和撤销。"""
import subprocess
import tempfile
import unittest
from pathlib import Path
from observe import HERE, browser_for, open_page, pack, sync_playwright


class WarpStroke(unittest.TestCase):
    def test_draw(self):
        with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
            tmp=Path(folder)
            source=tmp/"control.json"
            cmd="import {warpFixture} from './test_warp_fixture.mjs';console.log(JSON.stringify(warpFixture()))"
            source.write_bytes(subprocess.check_output(['node','--input-type=module','-e',cmd],cwd=HERE))
            entry=tmp/'editor.html'
            pack(source,entry,'editor')
            page=open_page(browser,entry,(1320,990),False)
            page.set_default_timeout(7000)
            ui=page.locator('details').filter(has=page.get_by_label('建模类别')).first
            ui.locator('summary').first.click()
            ui.get_by_label("建模类别").select_option("deformer")
            ui.get_by_label("建模条目").select_option("parent")
            ui.get_by_text("父子旋转与弯曲变形器",exact=True).click()
            grid=ui.get_by_label("连续修形画布")
            grid.wait_for()
            self.assertGreater(grid.locator('[data-warp-outside]').count(),0)
            dropdown=ui.get_by_label('高亮越界部件和姿态')
            self.assertGreaterEqual(dropdown.locator('option').count(),3)
            dropdown.select_option(index=1)
            self.assertTrue(grid.locator('[data-warp-target="sleeve"][visibility="hidden"]').count())
            ui.get_by_text('按越界点扩展父格',exact=True).click()
            self.assertTrue(dropdown.is_hidden())
            self.assertEqual(grid.locator('[data-warp-outside]').count(),0)
            read='studio.snapshot().rig.deformers[0]'
            before=page.evaluate(read)
            self.assertEqual(before['grid']['rows'],3)
            ui.get_by_label("格点的参数坐标").fill('[0,0]')
            ui.get_by_label("软选区半径").fill('23')
            grid.scroll_into_view_if_needed()
            point=grid.locator('[data-warp-vertex="12"]').bounding_box()
            x=point['x']+point['width']/2
            y=point['y']+point['height']/2
            revision=page.evaluate("studio.snapshot().revision")
            page.mouse.click(x,y)
            self.assertEqual(revision,page.evaluate("studio.snapshot().revision"))
            page.mouse.move(x,y)
            page.mouse.down()
            page.mouse.move(x+18,y-22,steps=12)
            page.mouse.move(x+31,y-12,steps=9)
            page.mouse.up()
            page.wait_for_function("v=>studio.snapshot().revision===v+1",arg=revision)
            after=page.evaluate(read)
            self.assertNotEqual(after['keys'][4],before['keys'][4])
            self.assertEqual(after['keys'][8],before['keys'][8])
            self.assertEqual(ui.get_by_label("格点的参数坐标").input_value(),'[0,0]')
            page.locator('#undo').click()
            self.assertEqual(before,page.evaluate(read))
            page.locator('#redo').click()
            self.assertEqual(after,page.evaluate(read))


if __name__=='__main__':
    unittest.main()
