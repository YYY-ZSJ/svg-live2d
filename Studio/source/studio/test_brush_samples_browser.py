"""真实鼠标稀疏和加密折线，与可重复的单批 pointermove 对照。"""
import json
import math
from pathlib import Path
import subprocess
import tempfile
import unittest

from observe import HERE, browser_for, open_page, pack, sync_playwright


def stroke(page, view, points, steps=1, cancel=None):
    view.scroll_into_view_if_needed()
    line = view.evaluate("""(v,points)=>{
      v.addEventListener('pointerdown',e=>v.activeId=e.pointerId,{once:true});
      const m=v.getScreenCTM();
      return points.map(point=>{const p=new DOMPoint(...point).matrixTransform(m);return [p.x,p.y]});
    }""", points)
    page.mouse.move(*line[0])
    page.mouse.down()
    if steps:
        for point in line[1:]:
            page.mouse.move(*point, steps=steps)
    else:
        # 直接指定批次，避免测试依赖设备刷新率、调度和机器负载。
        view.evaluate("""(v,points)=>{
          const init=([x,y])=>({pointerType:'mouse',pointerId:v.activeId,buttons:1,clientX:x,clientY:y});
          const coalescedEvents=points.map(p=>new PointerEvent('pointermove',init(p)));
          const event=new PointerEvent('pointermove',{...init(points.at(-1)),coalescedEvents});
          const read=v.getScreenCTM.bind(v);
          let count=0;
          v.getScreenCTM=()=>{count++;return read()};
          try{v.dispatchEvent(event)}finally{delete v.getScreenCTM}
          if(count!==1)throw Error('本批读取坐标变换 '+count+' 次');
        }""", line[1:])
        page.mouse.move(*line[-1])
    if cancel=='escape':
        page.keyboard.press('Escape')
    if cancel=='cancel':
        view.evaluate("v=>v.dispatchEvent(new PointerEvent('pointercancel',{pointerId:v.activeId}))")
    page.mouse.up()


class BrushSamples(unittest.TestCase):
    def editor(self, fixture):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        source, html = self.folder/'sample.json', self.folder/'sample.html'
        cmd = fixture+";console.log(JSON.stringify(model))"
        source.write_bytes(subprocess.check_output(['node','--input-type=module','-e',cmd],cwd=HERE))
        pack(source,html,'editor')
        api = sync_playwright().start()
        self.addCleanup(api.stop)
        browser = browser_for(api)
        self.addCleanup(browser.close)
        p = open_page(browser,html,(1320,990),capture=False,offline=True)
        errors = []
        p.on('pageerror',lambda error:errors.append(str(error)))
        self.addCleanup(self.assertEqual,errors,[])
        p.set_default_timeout(5000)
        ui = p.locator('details').filter(has=p.get_by_label('建模类别')).first
        ui.locator('summary').first.click()
        return p,ui

    def test_grid(self):
        p,ui = self.editor("import {warpFixture} from './test_warp_fixture.mjs';const model=warpFixture()")
        ui.get_by_label('建模类别').select_option('deformer')
        ui.get_by_label('建模条目').select_option('parent')
        ui.get_by_text('父子旋转与弯曲变形器',exact=True).click()
        view = ui.get_by_label('连续修形画布')
        points = [[3,-16],[23.75,0],[50.5,-16],[77.25,0],[98,-16]]
        ui.get_by_label('软选区半径').fill('14')
        initial = p.evaluate('studio.snapshot().history.cursor')
        for mode in ('move','inflate','smooth'):
            ui.get_by_label('局部笔刷').select_option(mode)
            at = '[1,1]' if mode=='smooth' else '[0,0]'
            ui.get_by_label('格点的参数坐标').fill(at)
            read = f'studio.snapshot().rig.deformers[0].keys[{8 if mode=="smooth" else 4}].value.offsets'
            before = p.evaluate(read)
            for steps in (1,5,0):
                stroke(p,view,points,steps)
                after = p.evaluate(read)
                self.assertEqual(p.evaluate('studio.snapshot().history.cursor'),initial+1)
                self.assertNotEqual(after,before)
                if steps==1:
                    reference = after
                else:
                    self.assertLess(max(math.dist(a,b) for a,b in zip(reference,after)),.0001)
                p.locator('#undo').click()
                self.assertEqual(p.evaluate(read),before)
            stroke(p,view,points,0,'cancel')
            self.assertEqual(p.evaluate('studio.snapshot().history.cursor'),initial)
            self.assertEqual(p.evaluate(read),before)

    def test_seam(self):
        p,ui = self.editor("import {seamFixture,seamRule} from './test_modeling_seam_fixture.mjs';"
                           "const model=seamFixture();model.rig.sharedEdges=[seamRule]")
        ui.get_by_label('建模类别').select_option('seam')
        ui.get_by_label('建模条目').select_option('waist')
        ui.get_by_text('绑定两片表面的共享边',exact=True).click()
        ui.get_by_label('胶合笔刷').select_option('priority')
        ui.get_by_label('胶合笔半径').fill('4')
        view = ui.get_by_label('来源静止网格')
        weight,both = ui.get_by_label('来源主导权'),ui.get_by_label('双向胶合')
        points = [[-36,2],[-24,-11],[0,-4],[24,-11],[36,1]]
        for reason in ('cancel','escape'):
            stroke(p,view,points,0,reason)
            self.assertEqual(weight.input_value(),'')
            self.assertFalse(both.is_checked())
        stroke(p,view,points)
        reference = json.loads(weight.input_value())
        self.assertEqual(reference,[1,.5,.5,1,.5,.5,1])
        weight.fill('')
        both.uncheck()
        stroke(p,view,points,0)
        self.assertEqual(json.loads(weight.input_value()),reference)
        self.assertTrue(both.is_checked())
        self.assertEqual(p.evaluate('studio.snapshot().history.cursor'),0)
        ui.get_by_role('button',name='保存共享边').click()
        rule = 'studio.snapshot().rig.sharedEdges[0]'
        self.assertEqual(p.evaluate(rule)['sourceWeights'],reference)
        with p.expect_download() as dl:
            p.locator('#save').click()
        path = self.folder/'waist.json'
        dl.value.save_as(path)
        p.locator('#undo').click()
        self.assertNotIn('sourceWeights',p.evaluate(rule))
        p.locator('#file').set_input_files(path)
        p.wait_for_function(rule+'.mode==="both"')
        self.assertEqual(p.evaluate(rule)['sourceWeights'],reference)
        p.keyboard.press('Control+z')
        self.assertNotIn('sourceWeights',p.evaluate(rule))
        p.keyboard.press('Control+y')
        self.assertEqual(p.evaluate(rule)['sourceWeights'],reference)


if __name__=='__main__':
    unittest.main()
