"""Exercise the native parameter library and verify rendered poses after a bulk rename."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from observe import HERE, pack, browser_for, open_page, sync_playwright


class ParameterPanelTest(unittest.TestCase):
    def test_library(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            folder=Path(tmp)
            file=folder/'original.json'
            src="import {fox} from './example-fox.mjs';console.log(JSON.stringify(fox()))"
            file.write_bytes(subprocess.check_output(['node','--input-type=module','-e',src],cwd=HERE))
            pack(file,folder/'editor.html','editor')
            p=open_page(browser,folder/'editor.html',(1350,800),False)
            p.set_default_timeout(9500)
            panel=p.get_by_text('参数模板、分组、书签与批量改名',exact=True).locator('..')
            panel.locator('summary').click()
            panel.locator('[data-create]').click()
            p.select_option('#parameterGroup','head')
            p.fill('#parameterQuery','yaw')
            self.assertEqual(p.locator('#params .param:visible').count(),1)
            p.fill('#parameterQuery','')
            self.assertEqual(p.locator('#params .param:visible').count(),3)
            panel.locator('[data-group]').select_option('head')
            p.evaluate('studio.seek(.7)')
            panel.locator('[data-mark-id]').fill('look')
            panel.locator('[data-mark-save]').click()
            self.assertEqual(p.evaluate('studio.snapshot().rig.parameterBookmarks[0].values.yaw'),1)
            sample="""async()=>{const rows=[];
            for(const time of [0,.7,.76,1.5,2.75,3.8]){
              const blob=await studio.exportMedia({format:'png',width:400,height:390,time});
              rows.push([...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))]);
            }return rows;}"""
            before=p.evaluate(sample)
            panel.locator('[data-map]').fill('yaw = pitch')
            panel.locator('[data-check]').click()
            self.assertIn('重复',panel.locator('[data-report]').text_content())
            panel.locator('[data-map]').fill('yaw = 回头\npitch = 俯仰\nblink = 闭眼')
            panel.locator('[data-check]').click()
            self.assertIn('rig/forms',panel.locator('[data-report]').text_content())
            panel.locator('[data-preview]').click()
            self.assertTrue(p.evaluate("Object.hasOwn(studio.snapshot().rig.parameters,'yaw')"))
            panel.locator('[data-rename]').click()
            p.locator('#param-回头').wait_for(state='attached')
            self.assertEqual(p.evaluate(sample),before)
            p.evaluate('studio.seek(2.4)')
            panel.locator('[data-mark-apply]').click()
            self.assertEqual(p.evaluate('studio.snapshot().pose.回头'),1)
            p.click('#undo')
            p.click('#undo')
            self.assertTrue(p.evaluate("Object.hasOwn(studio.snapshot().rig.parameters,'yaw')"))
            p.click('#redo')
            saved=folder/'reopened.json'
            saved.write_text(json.dumps(p.evaluate('studio.snapshot()')),encoding='utf8')
            pack(saved,folder/'player.html','player')
            player=open_page(browser,folder/'player.html',(1200,720),False)
            self.assertEqual(player.evaluate(sample),before)
            player.close()
            controls=p.get_by_text('循环参数与弧形插值',exact=True).locator('..')
            controls.locator('summary').click()
            controls.locator('[data-input]').select_option('回头')
            controls.locator('[data-cycle]').check()
            controls.locator('[data-param]').click()
            self.assertTrue(p.evaluate('studio.snapshot().rig.parameters.回头.repeat'))
            controls.locator('[data-target]').select_option('form · iris0')
            controls.locator('[data-arc]').check()
            controls.locator('[data-repeat]').check()
            controls.locator('[data-y]').fill('-6')
            controls.locator('[data-save]').click()
            get="studio.snapshot().rig.forms.find(f=>f.id==='iris0')"
            self.assertEqual(p.evaluate(get+'.arc'),[0,-6])
            self.assertTrue(p.evaluate(get+'.axes[0].repeat'))
            controls.locator('[data-close]').click()
            keys=p.evaluate(get+'.keys')
            self.assertEqual(keys[0]['value'],keys[-1]['value'])
            p.close()
