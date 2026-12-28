"""Repin a wrong assignment through the visible source. Check history and real pixels."""
import tempfile
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright
from observe import browser_for,open_page,pack
from rig_browser import snapshot
from test_export_media import pixels,difference
from test_structure_comparison_ui import cli,setup


def display_point(svg,point):
    return svg.evaluate("""(s,p)=>{
      const {x,y}=new DOMPoint(...p).matrixTransform(s.getScreenCTM());return [x,y];
    }""",point)


def drag(page,svg,root,tip):
    page.mouse.move(*display_point(svg,root))
    page.mouse.down()
    page.mouse.move(*display_point(svg,tip),steps=5)
    page.mouse.up()


def panel_on(page):
    page.get_by_text('结构分析与局部确认',exact=True).click()
    page.get_by_text('图上选片与换轴',exact=True).click()
    box=page.get_by_role('dialog',name='绘片与支点')
    return box,box.locator('svg[aria-label="换绑原稿"]')


class PinTool(unittest.TestCase):
    def test_swap_then_reopen(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(tmp)
            file=setup(work)
            cli('apply',file,'-',text={'op':'structure.bind','id':'hand','parameter':'swing'})
            html=work/'ui.html';pack(file,html,'editor')
            page=open_page(browser,html,(1240,824),False);page.set_default_timeout(6500)
            errors=[];page.on('pageerror',lambda err:errors.append(str(err)))
            initial=page.evaluate('studio.snapshot()')
            box,svg=panel_on(page)
            box.locator('[data-old]').select_option('hand')
            self.assertEqual(box.locator('[data-param]').input_value(),'swing')
            page.keyboard.down('Shift')
            page.mouse.click(*display_point(svg,[31,49]))
            page.keyboard.up('Shift')
            self.assertIn('sleeve',box.locator('[data-name]').inner_text())
            drag(page,svg,[12,35],[100,59])
            self.assertTrue(box.locator('[data-apply]').is_enabled(),box.locator('[data-info]').inner_text())
            page.mouse.click(*display_point(svg,[31,49]))
            self.assertFalse(box.locator('[data-apply]').is_enabled())
            self.assertIn('fabric',box.locator('[data-name]').inner_text())
            box.locator('[data-kind]').select_option('clothing')
            box.locator('[data-focus]').click()
            drag(page,svg,[22,54],[103,61])
            apply=box.locator('[data-apply]')
            self.assertTrue(apply.is_enabled(),box.locator('[data-info]').inner_text())
            snapshot(page,'pin-window')
            play=box.locator('[data-sample]')
            first=pixels(play.screenshot())
            box.locator('[data-range]').press('Home')
            self.assertGreater(difference(first,pixels(play.screenshot()))['over8'],100)
            self.assertEqual(initial['revision'],page.evaluate('studio.snapshot().revision'))
            page.keyboard.press('Escape')
            self.assertEqual(initial['rig'],page.evaluate('studio.snapshot().rig'))
            page.get_by_text('图上选片与换轴',exact=True).click()
            box.locator('[data-old]').select_option('hand')
            page.mouse.click(*display_point(svg,[31,49]))
            box.locator('[data-kind]').select_option('clothing')
            drag(page,svg,[22,54],[103,61])
            apply.click()
            saved=page.evaluate('studio.snapshot()')
            self.assertEqual(saved['history']['cursor'],initial['history']['cursor']+1)
            self.assertEqual([s['target'] for s in saved['rig']['skins']],['fabric'])
            self.assertAlmostEqual(saved['rig']['bones'][0]['x'],22,delta=.5)
            self.assertAlmostEqual(saved['rig']['bones'][0]['y'],54,delta=.5)
            with page.expect_download() as task:page.locator('#save').evaluate('b=>b.click()')
            out=work/'saved.json';task.value.save_as(out);page.close()
            pack(out,html,'editor');page=open_page(browser,html,(1040,780),False)
            self.assertEqual(saved['rig'],page.evaluate('studio.snapshot().rig'))
            page.locator('#undo').click()
            self.assertEqual(initial['rig'],page.evaluate('studio.snapshot().rig'))
            page.locator('#redo').click()
            self.assertEqual(saved['rig'],page.evaluate('studio.snapshot().rig'))
            page.set_viewport_size({'width':390,'height':844})
            phone,_=panel_on(page)
            self.assertTrue(phone.evaluate('p=>p.scrollWidth<=p.clientWidth'))
            self.assertLess(phone.locator('.pin-head').last.bounding_box()['height'],50)
            self.assertTrue(phone.evaluate('p=>p.scrollHeight<=p.clientHeight'),phone.evaluate('p=>[p.clientHeight,p.scrollHeight]'))
            snapshot(page,'pin-phone')
            self.assertFalse(errors,errors)


if __name__=='__main__':
    unittest.main()
