"""Offline paint suggestions use the same library as the frame comparison and the same pin command as a manual bind."""
import tempfile
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from observe import browser_for,open_page,pack
from rig_browser import snapshot
from test_structure_comparison_ui import RAW,setup
from test_structure_pin import display_point,drag,panel_on


def terminals(svg):
    return svg.evaluate("""s=>[...s.lastElementChild.querySelectorAll('circle')].map(c=>[c.cx.baseVal.value,c.cy.baseVal.value])""")


class PinSuggest(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.work=Path(tmp.name)
        html=self.work/'pin.html'
        pack(setup(self.work),html,'editor')
        api=sync_playwright().start()
        self.addCleanup(api.stop)
        browser=browser_for(api)
        self.addCleanup(browser.close)
        self.page=open_page(browser,html,(1280,856),False)
        self.page.set_default_timeout(7000)
        self.page.context.set_offline(True)
        self.errors=[]
        self.page.on('pageerror',lambda err:self.errors.append(str(err)))
        self.initial=self.page.evaluate('studio.snapshot()')
        self.box,self.svg=panel_on(self.page)
        self.box.locator('[data-kind]').select_option('clothing')

    def test_window_then_refine(self):
        page,box,svg=self.page,self.box,self.svg
        pick=box.locator('[data-candidates]')
        box.locator('[data-window]').click()
        drag(page,svg,[119,78],[16,35])
        expect(pick).to_have_value('fabric')
        apply=box.locator('[data-apply]')
        expect(apply).to_be_enabled()
        first=terminals(svg)
        self.assertGreater(abs(first[0][0]-first[1][0]),70)
        self.assertLess(abs(first[0][1]-first[1][1]),20)
        snapshot(page,'pin-estimate')
        box.locator('[data-reverse]').click()
        self.assertEqual(terminals(svg),first[::-1])
        pick.select_option('hand')
        self.assertIn('hand',box.locator('[data-name]').inner_text())
        points=terminals(svg)
        self.assertGreater(abs(points[0][1]-points[1][1]),30)
        self.assertLess(abs(points[0][0]-points[1][0]),8)
        pick.select_option('fabric')
        box.locator('[data-place]').click()
        self.assertFalse(apply.is_enabled())
        page.mouse.click(*display_point(svg,[13,41]))
        root,tip=terminals(svg)
        self.assertEqual(tip,first[1])
        self.assertAlmostEqual(root[0],13,delta=.4)
        self.assertAlmostEqual(root[1],41,delta=.4)
        self.assertEqual(page.evaluate('studio.snapshot()'),self.initial)
        box.locator('[data-window]').click()
        expect(pick).to_be_disabled()
        self.assertEqual(terminals(svg),[root,tip])
        apply.click()
        after=page.evaluate('studio.snapshot()')
        self.assertEqual(after['rig']['skins'][-1]['target'],'fabric')
        self.assertAlmostEqual(after['rig']['bones'][-1]['x'],root[0],places=4)
        page.locator('#undo').click()
        for key in ('rig','structure','animation'):
            self.assertEqual(page.evaluate('k=>studio.snapshot()[k]',key),self.initial[key])
        self.assertFalse(self.errors)

    def test_late_svg_does_not_change_selection(self):
        page,box,svg=self.page,self.box,self.svg
        page.mouse.click(*display_point(svg,[31,49]))
        page.evaluate("""()=>{
          const read=File.prototype.arrayBuffer;
          File.prototype.arrayBuffer=function(){
            File.prototype.arrayBuffer=read;
            return new Promise(ok=>window.releasePose=()=>read.call(this).then(ok));
          };
        }""")
        change=RAW.replace('id="fabric"','id="fabric" transform="rotate(13 31 52)"')
        box.locator('[data-pose-file]').set_input_files(dict(name='pose.svg',mimeType='image/svg+xml',buffer=change.encode()))
        page.wait_for_function("!!window.releasePose")
        page.mouse.click(*display_point(svg,[75,53]))
        drag(page,svg,[77,39],[80,80])
        axis=terminals(svg)
        page.evaluate("releasePose()")
        page.evaluate("new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))")
        self.assertIn('hand',box.locator('[data-name]').inner_text())
        self.assertEqual(terminals(svg),axis)
        self.assertIn('支点',box.locator('[data-info]').inner_text())
        self.assertEqual(page.evaluate('studio.snapshot()'),self.initial)
        self.assertFalse(self.errors)

    def test_late_sample_does_not_change_selection(self):
        page,box,svg=self.page,self.box,self.svg
        page.mouse.click(*display_point(svg,[31,49]))
        page.evaluate("""()=>{
          const decode=Image.prototype.decode;
          Image.prototype.decode=function(){
            Image.prototype.decode=decode;
            return new Promise(ok=>window.releasePin=()=>decode.call(this).then(ok));
          };
        }""")
        box.locator('[data-estimate]').click()
        page.wait_for_function("!!window.releasePin")
        page.mouse.click(*display_point(svg,[75,53]))
        page.evaluate("releasePin()")
        expect(page.locator('iframe')).to_have_count(0)
        self.assertIn('hand',box.locator('[data-name]').inner_text())
        self.assertEqual(terminals(svg),[])
        self.assertFalse(box.locator('[data-apply]').is_enabled())
        box.locator('[data-estimate]').click()
        expect(box.locator('[data-reverse]')).to_be_enabled()
        self.assertGreater(abs(terminals(svg)[0][1]-terminals(svg)[1][1]),45)
        page.keyboard.press('Control+z')
        self.assertEqual(page.evaluate("studio.snapshot()"),self.initial)
        page.keyboard.press('Escape')
        expect(box).to_have_count(0)
        self.assertEqual(page.evaluate("studio.snapshot()"),self.initial)
        self.assertFalse(self.errors)


if __name__=='__main__':unittest.main()
