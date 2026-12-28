"""三段发束预热、发饰共享驱动和可撤销提交。"""
import subprocess
import tempfile
import unittest
from pathlib import Path

from observe import HERE, browser_for, open_page, pack, sync_playwright


class PendulumBrowserTest(unittest.TestCase):
    def test_swing(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            folder=Path(tmp)
            file=folder/'swing.json'
            src="import {hairTest} from './example-pendulum.mjs';console.log(JSON.stringify(hairTest({planar:false})))"
            file.write_bytes(subprocess.check_output(['node','--input-type=module','-e',src],cwd=HERE))
            pack(file,folder/'editor.html','editor')
            p=open_page(browser,folder/'editor.html',(1350,900),False)
            p.set_default_timeout(9000)
            panel=p.get_by_text('多段摆链与发饰跟随',exact=True).locator('..')
            panel.locator(':scope > summary').click()
            field=lambda key: panel.locator('[data-'+key+']')
            field('chain').select_option('locks')
            field('create').click()
            self.assertEqual(field('rods').locator('summary').count(),3)
            field('force').locator('..').locator('summary').click()
            field('force').locator('[name=windX]').fill('250')
            field('add').click()
            field('inputs').locator('[name=parameter]').last.select_option('gaze')
            p.evaluate("studio.seek(.2)")
            field('zero').click()
            self.assertEqual(p.evaluate("studio.observe().pose.hair3"),18)
            field('heat').click()
            self.assertLess(p.evaluate("studio.observe().pose.hair3"),17)
            self.assertIsNone(p.evaluate("studio.snapshot().rig.pendulums[0].solver"))
            field('preview').click()
            p.wait_for_function("studio.snapshot().workspace.playing")
            p.evaluate("studio.pause()")
            self.assertIn('hair3',field('live').text_content())
            field('save').click()
            snapshot='studio.snapshot().rig.pendulums[0]'
            self.assertEqual(p.evaluate(snapshot+'.inputs[1].parameter'),'gaze')
            self.assertEqual(p.evaluate(snapshot+'.solver'),'planar')
            sample="""t=>{studio.seek(t);return ['#lock3','#charm'].map(id=>
                document.querySelector('#drawing '+id).getCTM().b);}"""
            first=p.evaluate(sample,.42)
            self.assertTrue(all(abs(a-b)>.05 for a,b in zip(first,p.evaluate(sample,2.24))))
            self.assertEqual(first,p.evaluate(sample,.42))
            p.evaluate("studio.load(studio.snapshot())")
            self.assertEqual(first,p.evaluate(sample,.42))
            field('chain').select_option('locks')
            rods=field('rods').locator('details')
            rods.nth(1).locator('summary').click()
            rods.nth(1).get_by_text('移除此路输出').click()
            rods.nth(2).locator('summary').click()
            rods.nth(2).get_by_text('增加一路输出').click()
            rods.nth(2).locator('[name=output]').last.fill('twin')
            rods.nth(2).locator('[name=gain]').last.fill('-.5')
            field('save').click()
            p.wait_for_function("studio.snapshot().rig.parameters.twin")
            self.assertEqual(p.evaluate(snapshot+'.segments[1].outputs'),[])
            self.assertEqual(p.evaluate(snapshot+'.segments[2].outputs.length'),2)
            p.evaluate('studio.seek(.42)')
            self.assertAlmostEqual(p.evaluate('studio.observe().pose.twin'),-.5*p.evaluate('studio.observe().pose.hair3'))
            p.evaluate('studio.dispatch({op:"undo"})')
            self.assertIsNone(p.evaluate("studio.snapshot().rig.parameters.twin"))
            field('chain').select_option('locks')
            field('remove').click()
            self.assertEqual(p.evaluate('studio.snapshot().rig.pendulums.length'),0)
            p.evaluate("studio.dispatch({op:'undo'})")
            self.assertEqual(first,p.evaluate(sample,.42))
            p.close()
