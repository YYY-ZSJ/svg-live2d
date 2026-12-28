"""同一编辑器里核对屈肘正反面、袖扣遮挡、下载和复开。"""
from pathlib import Path
import subprocess
import tempfile
import unittest

import numpy as np

from observe import HERE,browser_for,open_page,pack,screenshot,sync_playwright
from test_export_media import pixels


SOURCE = """import {elbowHold} from './examples/elbow-hold.mjs';
import {documentSession} from './model.mjs';
import {planEdits} from './ai-edit.mjs';
const s=documentSession(elbowHold());
for(const span of [24,42]){
  const weights={joint:{id:'woven',span},strict:span===42,fps:60};
  s.dispatch(planEdits(s,{weights}).command);
}
console.log(JSON.stringify(s.model));"""
SPAN = 'studio.snapshot().rig.skins.find(s=>s.id==="woven").foldGuard.joint.span'


def poses(page):
    images = {}
    for t in (0,1,1.5,2):
        page.evaluate('t=>studio.seek(t)',t)
        images[t] = pixels(screenshot(page))[:,:,:3]
    return images


class ElbowHold(unittest.TestCase):
    def test_button(self):
        with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
            tmp = Path(folder)
            source,entry = tmp/'fixed.json',tmp/'editor.html'
            source.write_bytes(subprocess.check_output(['node','--input-type=module','-e',SOURCE],cwd=HERE))
            pack(source,entry,'editor')
            page = open_page(browser,entry,(900,540),offline=True)
            page.set_default_timeout(6000)
            fixed = poses(page)
            gold = [248,163,40]
            self.assertTrue((fixed[1]==gold).all(axis=2).any())
            self.assertFalse((fixed[2]==gold).all(axis=2).any())
            page.evaluate("studio.dispatch({op:'undo'})")
            self.assertEqual(page.evaluate(SPAN),24)
            tight = poses(page)
            changed = {t:int(np.count_nonzero((image!=tight[t]).any(axis=2))) for t,image in fixed.items()}
            print('跨度 24 与 42 的差异像素',changed)
            self.assertEqual([changed[t]>0 for t in fixed],[False,True,False,True])
            page.evaluate("studio.dispatch({op:'redo'})")
            self.assertEqual(page.evaluate(SPAN),42)
            page.evaluate("document.body.classList.remove('capture')")
            with page.expect_download() as dl:
                page.locator('#save').click()
            dl.value.save_as(tmp/'saved.json')
            page.locator('#undo').click()
            self.assertEqual(page.evaluate(SPAN),24)
            page.locator('#file').set_input_files(tmp/'saved.json')
            page.wait_for_function(SPAN+'===42')
            page.evaluate("document.body.classList.add('capture');studio.pause()")
            for t,image in poses(page).items():
                self.assertTrue(np.array_equal(image,fixed[t]),t)


if __name__=='__main__':
    unittest.main()
