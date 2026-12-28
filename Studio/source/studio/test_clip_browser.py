"""逐点核对蒙皮前臂的碰撞和双槽裁剪。"""
import subprocess
import tempfile
import unittest
from pathlib import Path

import numpy as np

from observe import HERE, browser_for, open_page, pack, sync_playwright
from test_material_browser import asset
from test_export_media import pixels


class ClipTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp=tempfile.TemporaryDirectory()
        folder=Path(cls.tmp.name)
        source=folder/'cut.json'
        src="import {clipScene} from './test_clip_scene.mjs';console.log(JSON.stringify(clipScene()))"
        source.write_bytes(subprocess.check_output(['node','--input-type=module','-e',src],cwd=HERE))
        cls.editor=folder/'editor.html'
        pack(source,cls.editor,'editor')
        cls.api=sync_playwright().start()
        cls.browser=browser_for(cls.api)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.api.stop()
        cls.tmp.cleanup()

    def page(self):
        page=open_page(self.browser,self.editor,(1340,870),False)
        page.set_default_timeout(9000)
        self.addCleanup(page.close)
        return page

    def test_polygon(self):
        p=self.page()
        p.evaluate("document.querySelector('#drawing').style.transform='translate(3px, 4px) rotate(3deg) scale(-.75,.92)'")
        sample="""t=>{
          studio.seek(t);
          const q=studio.attachment('slice',{screen:true}), tip=studio.attachment('tip',{screen:true});
          const rows=[];
          for(let y=12;y<76;y+=3)for(let x=4;x<118;x+=3){
            const p=studio.toScreen([x+.125,y+.125]);
            rows.push([x*4,y*4,studio.hitTest(p).includes('arm'),studio.clipTest('slice',p)]);
          }
          return {rows,targets:q.targets,edge:Math.hypot(...q.points[2].map((v,i)=>v-tip.point[i]))};
        }"""
        panel=p.get_by_label('建模类别').locator('xpath=ancestor::details[1]')
        panel.locator('summary').first.click()
        p.get_by_label('建模类别').select_option('attachment')
        p.get_by_label('建模条目').select_option('slice')
        self.assertEqual(p.get_by_label('复用碰撞边界').input_value(),'arm')
        p.evaluate('studio.seek(.5)')
        before=asset(p,time=.5,width=480,height=320)
        p.get_by_label('显示碰撞框、挂点与裁剪边界').check()
        self.assertEqual(p.locator('[aria-label="舞台附件调试"] polygon').count(),2)
        self.assertEqual(before,asset(p,time=.5,width=480,height=320))
        count=0
        for inverse in [False,True]:
            if inverse:
                p.get_by_label('反向裁剪').check()
                p.get_by_role('button',name='保存附件或链接材质').click()
                self.assertTrue(p.evaluate("studio.attachment('slice').inverse"))
            for t in [0,.23,.5,1.32,1.5,1.81,2]:
                obs=p.evaluate(sample,t)
                self.assertEqual(obs['targets'],['aura','arc'])
                self.assertGreater(obs['edge'],1)
                rgba=pixels(asset(p,time=t,width=480,height=320))
                for x in [6,114]:
                    np.testing.assert_array_equal(rgba[20,x*4],[0,255,0,255])
                for x,y,hit,passed in obs['rows']:
                    self.assertEqual(passed,hit!=inverse)
                    block=rgba[y-1:y+2,x-1:x+2,3]
                    if np.any(block!=block[0,0]):
                        continue
                    self.assertEqual(block[0,0],255 if passed else 0,(t,x,y,passed,rgba[y,x]))
                    if passed:
                        self.assertTrue(rgba[y,x,0]>120 and rgba[y,x,2]>90,rgba[y,x])
                    count+=1
        self.assertGreater(count,11000)
        p.evaluate("studio.dispatch({op:'undo'})")
        self.assertEqual(before,asset(p,time=.5,width=480,height=320))
        print('polygon probes',count)

    def test_mesh_wrap_and_release(self):
        p=self.page()
        src="import {modelingFixture} from './test_modeling_fixture.mjs';console.log(JSON.stringify(modelingFixture()))"
        raw=subprocess.check_output(['node','--input-type=module','-e',src],cwd=HERE).decode()
        p.evaluate("s=>studio.load(JSON.parse(s))",raw)
        at=lambda t:pixels(asset(p,time=t,width=400,height=240))
        samples=[0,.46,1.5,2.7]
        baseline=[at(t) for t in samples]
        p.evaluate("""studio.dispatch({op:'batch',commands:[
          {op:'attachment.set',value:{id:'cutline',kind:'bounds',points:[[67,0],[200,0],[200,120],[67,120]]}},
          {op:'attachment.set',value:{id:'slice',kind:'clip',bounds:'cutline',target:'sleeve',when:{slot:'wardrobe',choice:'ochre'}}}
        ]})""")
        for t,expected in zip(samples,baseline):
            delta=np.any(at(t)!=expected,axis=2)
            if t==1.5:
                self.assertGreater(delta[:,:132].sum(),2600)
                self.assertEqual(delta[:,136:].sum(),0)
            else:
                self.assertEqual(delta.sum(),0)
        p.evaluate("studio.dispatch({op:'undo'})")
        self.assertTrue(np.array_equal(at(1.5),baseline[2]))

    def test_svg(self):
        p=self.page()
        set_rule="""rule=>studio.dispatch({op:'attachment.set',value:{id:'slice',kind:'clip',startSlot:'aura',endSlot:'arc',...rule}})"""
        center=(36*4,54*4)
        for space in ['root','target','bone']:
            for inverse in [False,True]:
                rule=dict(resource='cut',space=space,inverse=inverse)
                if space=='bone':
                    rule['bone']='lower'
                p.evaluate(set_rule,rule)
                img=pixels(asset(p,time=0,width=480,height=320))
                if space=='root':
                    self.assertEqual(img[center][3],0 if inverse else 255)
                    self.assertEqual(img[70*4,54*4,3],255 if inverse else 0)
                if space=='bone':
                    self.assertEqual(img[center][3],255 if inverse else 0)
                    self.assertEqual(img[70*4,96*4,3],0 if inverse else 255)
                if space=='target':
                    self.assertEqual(img[center][3],0 if inverse else 255)
        for resource in ['ratio','dent']:
            p.evaluate(set_rule,dict(resource=resource,inverse=True))
            img=pixels(asset(p,time=.35,width=480,height=320))
            self.assertEqual(img[center][3],0)
            self.assertEqual(img[71*4,6*4,3],255)
