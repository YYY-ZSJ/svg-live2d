"""Check native linked garment edits, a double-sized material, and history in a real editor."""
import math
import subprocess
import tempfile
import unittest
from pathlib import Path

from observe import HERE, browser_for, open_page, pack, sync_playwright

FIXTURE="""import {migrationFixture} from './test_retopology_fixture.mjs';
import {documentSession} from './model.mjs';
const m=migrationFixture(),session=documentSession(m);
session.dispatch({op:'create',id:'band',tag:'rect',attrs:{x:'-6',y:'-40',width:'214',height:'80',fill:'#dc791e'}});
session.dispatch({op:'meshLink.set',value:{id:'trim',source:'woven',target:'band',pinToSource:true,materialToSource:[.5,0,0,.5,0,0]}});
console.log(JSON.stringify(m));"""


def pair(p,t,bend=0,smile=0):
    return p.evaluate("""([time,bend,smile])=>{
      const r=studio.preview({bend,smile},{animation:true,time,inspectGeometry:true}).modeling;
      return [r.meshes.sleeve.surfaceMap.svg,r.meshes.band.surfaceMap.svg];
    }""",[t,bend,smile])


def distance(a,b):
    return max(math.dist(x,y) for x,y in zip(a,b,strict=True))


class LinkedDeformTest(unittest.TestCase):
    def test_switch(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root=Path(tmp.name)
        source,entry=root/'source.json',root/'index.html'
        source.write_bytes(subprocess.check_output(['node','--input-type=module','-e',FIXTURE],cwd=HERE))
        pack(source,entry,'editor')
        with sync_playwright() as api,browser_for(api) as browser:
            p=open_page(browser,entry,(1430,945),False)
            p.context.set_offline(True)
            p.set_default_timeout(6000)
            for i in range(41):
                self.assertLess(distance(*pair(p,i/40,i*2-40)),.0001)
            before=pair(p,1)
            panel=p.locator('details').filter(has=p.get_by_label('建模类别')).first
            panel.locator('summary').first.click()
            panel.get_by_label('建模类别').select_option('meshLink')
            panel.get_by_label('建模条目').select_option('trim')
            panel.get_by_label('单独编辑网格修形键').check()
            panel.get_by_text('保存附件或链接材质',exact=True).click()
            self.assertTrue(p.evaluate("studio.snapshot().rig.meshLinks[0].ownDeform"))
            self.assertLess(distance(*pair(p,0)),.0001)
            after=pair(p,1)
            self.assertLess(distance(before[0],after[0]),.0001)
            self.assertGreater(distance(*after),20)
            p.get_by_text('骨、附件与绘序属性帧',exact=True).click()
            prop=lambda k:p.locator('[data-prop="'+k+'"]')
            prop('track').select_option(index=0)
            prop('kind').select_option('deform')
            prop('target').select_option('trim')
            prop('id').fill('gold-flow')
            prop('vertex').select_option('7')
            prop('time').fill('1')
            prop('dx').fill('4')
            prop('dy').fill('3')
            prop('write').click()
            source,accent=pair(p,1)
            self.assertLess(distance(before[0],source),.0001)
            self.assertAlmostEqual(math.dist(after[1][7],accent[7]),5,places=3)
            p.locator('#undo').click()
            self.assertLess(distance(after[1],pair(p,1)[1]),.0001)
            p.locator('#undo').click()
            self.assertLess(distance(*pair(p,1)),.0001)
            states=[(i/120,i-60,(i%11)/10) for i in range(121)]
            poses=[pair(p,*pose)[1] for pose in states]
            panel.get_by_label('建模类别').select_option('meshLink')
            panel.get_by_label('建模条目').select_option('trim')
            panel.get_by_role('button',name='解除链接并复制蒙皮').click()
            self.assertEqual(panel.get_by_label('建模条目').input_value(),'trim')
            self.assertEqual(panel.get_by_label('建模类别').input_value(),'skin')
            for old,pose in zip(poses,states,strict=True):
                self.assertLess(distance(old,pair(p,*pose)[1]),.0001)
            p.locator('#undo').click()
            self.assertEqual(p.evaluate('studio.snapshot().rig.meshLinks[0].id'),'trim')
