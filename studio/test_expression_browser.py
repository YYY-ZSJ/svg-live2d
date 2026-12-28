"""原画五视图补角、绑定重导、同屏表情和保存重开。"""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from observe import HERE, CAPTURE_CSS, browser_for, open_page, pack, screenshot, sync_playwright

SETUP="""import {expressionLesson,revisedEyes} from './example-expression.mjs';
import {indexTree,svgXml} from './document-read.mjs';
import fs from 'node:fs';
const m=expressionLesson(null,{starter:true}),svg=revisedEyes(m);
indexTree(svg).get('iris1')[1].id='golden';
fs.writeFileSync(process.argv[1],svgXml(svg));
console.log(JSON.stringify(m))"""

FRAMES="""()=>{
  const svg=document.querySelector('#drawing svg');
  const visible=id=>{
    for(let n=svg.getElementById(id);n&&n.id!=='features';n=n.parentElement){
      const style=getComputedStyle(n);
      if(style.display==='none'||style.visibility==='hidden'||+style.opacity===0)return false;
    }
    return true;
  };
  return Array.from({length:241},(_,i)=>{
    const {pose,modeling}=studio.seek(i/60);
    if(Object.keys(modeling.folded).length)throw Error('眉毛翻面 '+i);
    const layers=['head','iris0','iris1','mouth','charm','lock3'];
    const transforms=layers.map(id=>svg.getElementById(id).getAttribute('transform'));
    return {pose,transforms,eyes:['iris0','iris1'].map(visible),lips:visible('mouth'),star:modeling.attachments.star.points};
  });
}"""


def features(page):
    page.add_style_tag(content=CAPTURE_CSS)
    page.evaluate("document.body.classList.add('capture')")
    visible=[]
    for t in [.25,1.25,2.25,3.2]:
        page.evaluate('t=>studio.seek(t)',t)
        original=screenshot(page)
        for selector in ['#iris0,#iris1','#mouth','#smile']:
            style=page.add_style_tag(content=selector+'{opacity:0!important}')
            visible.append(screenshot(page)!=original)
            style.evaluate('s=>s.remove()')
    page.evaluate("document.body.classList.remove('capture')")
    return visible


class ExpressionLesson(unittest.TestCase):
    def test_replace(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            folder=Path(tmp)
            project=folder/'five.json'
            art=folder/'eyes.svg'
            project.write_bytes(subprocess.check_output(['node','--input-type=module','-e',SETUP,art],cwd=HERE))
            pack(project,folder/'studio.html','editor')
            p=open_page(browser,folder/'studio.html',(1320,920),False)
            p.set_default_timeout(9000)
            errs=[]
            p.on('pageerror',lambda e:errs.append(str(e)[:200]))
            counts='studio.snapshot().rig.forms.slice(0,3).map(f=>f.keys.length)'
            self.assertEqual(p.evaluate(counts),[5,5,5])
            panel=p.get_by_text('关键形 · 从五个姿态合成四角',exact=True).locator('..')
            panel.locator('summary').click()
            panel.locator('select').select_option(['headXY','featuresXY','tuftXY'])
            panel.locator('[data-apply]').click()
            self.assertEqual(p.evaluate(counts),[9,9,9])
            base=p.evaluate(FRAMES)
            self.assertFalse(base[15]['eyes'][0] or base[15]['eyes'][1])
            self.assertTrue(base[15]['lips'])
            for key in ['blink','yaw','joy','open','gaze']:
                self.assertGreater(base[15]['pose'][key],.1)
            for key in ['hair1','hair2','hair3']:
                values=[f['pose'][key] for f in base]
                self.assertGreater(max(values)-min(values),5)
            self.assertGreater(base[75]['pose']['wide'],.5)
            self.assertGreater(base[135]['pose']['round'],.5)
            self.assertFalse(base[192]['lips'])
            visible=features(p)
            self.assertEqual(visible,[False,True,False, True,True,False, True,True,False, True,False,True])
            old=p.evaluate('studio.snapshot()')
            source=p.get_by_text('更新分层 SVG · 保留绑定',exact=True).locator('..')
            source.locator('summary').click()
            source.locator('input[type=file]').set_input_files(art)
            source.locator('[data-preview]').click()
            source.locator('[data-old]').select_option('iris1')
            source.locator('[data-new]').select_option('golden')
            source.locator('[data-map]').click()
            source.locator('[data-apply]:enabled').wait_for()
            self.assertIn('iris0',source.locator('pre').inner_text())
            self.assertEqual(p.evaluate('studio.snapshot().source'),old['source'])
            self.assertTrue(p.locator('#drawing #plum-pin').count())
            self.assertTrue(p.evaluate(FRAMES)==base)
            source.locator('[data-apply]').click()
            state=p.evaluate('studio.snapshot()')
            self.assertEqual(state['rig'],old['rig'])
            self.assertEqual(state['animation'],old['animation'])
            self.assertIn('plum-pin',json.dumps(state['source']))
            self.assertEqual(p.locator('#drawing #iris1 ellipse').first.get_attribute('fill'),'#543256')
            self.assertTrue(p.evaluate(FRAMES)==base)
            p.locator('#undo').click()
            self.assertEqual(p.evaluate('studio.snapshot().source'),old['source'])
            p.locator('#redo').click()
            with p.expect_download() as dl:
                p.locator('#save').click()
            saved=folder/'nine.json'
            dl.value.save_as(saved)
            pack(saved,folder/'player.html')
            q=open_page(browser,folder/'player.html',(1320,920),False)
            self.assertTrue(q.evaluate(FRAMES)==base)
            self.assertTrue(q.locator('#drawing #plum-pin').count())
            self.assertEqual(features(q),visible)
            self.assertFalse(errs)


if __name__=='__main__':
    unittest.main()
