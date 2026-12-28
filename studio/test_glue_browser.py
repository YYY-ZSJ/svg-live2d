"""在编辑器笔刷上直接画两侧，保存后比较播放器和编辑器的材料顶点。"""
import json
import math
import subprocess
import tempfile
import unittest
from pathlib import Path
from observe import HERE
from test_modeling_seam_editor import build, browser_for, open_page, pack, sync_playwright


def paint(page, grid, start, end):
    grid.scroll_into_view_if_needed()
    coords=[]
    for i in (start,end):
        rect=grid.locator(f'[data-edge-vertex="{i}"]').bounding_box()
        coords.append([rect['x']+rect['width']/2,rect['y']+rect['height']/2])
    page.mouse.move(*coords[0])
    page.mouse.down()
    page.mouse.move(*coords[1],steps=7)
    page.mouse.up()


class GlueEditor(unittest.TestCase):
    def test_junction_warning_and_reversed_order(self):
        with tempfile.TemporaryDirectory() as folder, sync_playwright() as api, browser_for(api) as browser:
            tmp = Path(folder)
            cmd = "import {knot} from './examples/glue-corner.mjs';console.log(JSON.stringify(knot()))"
            model = subprocess.check_output(['node', '--input-type=module', '-e', cmd], cwd=HERE)
            source, entry = tmp/'knot.json', tmp/'knot.html'
            source.write_bytes(model)
            pack(source, entry, 'editor')
            page = open_page(browser, entry, (1290, 940), capture=False, offline=True)
            page.set_default_timeout(5000)
            ui = page.locator('details').filter(has=page.get_by_label('建模类别')).first
            ui.locator('summary').first.click()
            ui.get_by_label('建模类别').select_option('seam')
            ui.get_by_label('建模条目').select_option('CA')
            ui.get_by_text('绑定两片表面的共享边', exact=True).click()
            info = ui.get_by_label('当前接缝误差')
            page.evaluate('studio.seek(.625)')
            self.assertIn('CA 截点 0 主导比矛盾', info.inner_text())
            ui.get_by_label('截点贴合权重').fill('[0.25,1]')
            ui.get_by_role('button', name='试摆接缝', exact=True).click()
            self.assertIn('CA 截点 0 闭环限制开口', info.inner_text())
            ui.get_by_role('button', name='退出接缝试摆', exact=True).click()
            self.assertEqual(page.evaluate('studio.snapshot().revision'), 0)
            stage = page.locator('div#drawing')
            page.evaluate('studio.seek(.625)')
            before = stage.screenshot()
            reversed_model = json.loads(model)
            reversed_model['rig']['sharedEdges'].reverse()
            reverse = tmp/'reverse.json'
            reverse.write_text(json.dumps(reversed_model), encoding='utf8')
            page.locator('#file').set_input_files(reverse)
            page.wait_for_function("studio.snapshot().rig.sharedEdges[0].id==='CA'")
            page.evaluate('studio.seek(.625)')
            self.assertEqual(stage.screenshot(), before)

    def test_paint_and_reload(self):
        with tempfile.TemporaryDirectory() as folder, sync_playwright() as api, browser_for(api) as browser:
            tmp=Path(folder)
            _,entry=build(tmp)
            p=open_page(browser,entry,(1440,1050),capture=False)
            p.set_default_timeout(6500)
            ui=p.locator('details').filter(has=p.get_by_label('建模类别')).first
            ui.locator('summary').first.click()
            ui.get_by_label('建模类别').select_option('seam')
            ui.get_by_text('绑定两片表面的共享边',exact=True).click()
            ui.get_by_label('接缝 ID').fill('collar')
            ui.get_by_label('来源边点序号').fill('[14,15,16,17,18,19,20]')
            ui.get_by_label('跟随边点序号').fill('[0,1,2,3,4,5,6]')
            ui.get_by_label('双向胶合').check()
            ui.get_by_label('邻近材料影响半径').fill('24')
            ui.get_by_label('来源材料影响半径').fill('30')
            ui.get_by_label('强度参数 ID（可选）').fill('swing')
            ui.get_by_label('松开时保留权重').fill('[1,0,0,0,0,0,0]')
            ui.get_by_label('胶合笔刷').select_option('priority')
            ui.get_by_label('胶合笔半径').fill('7')
            paint(p,ui.get_by_label('来源静止网格'),14,16)
            paint(p,ui.get_by_label('跟随静止网格'),4,6)
            ui.get_by_label('胶合笔刷').select_option('influence')
            ui.get_by_label('胶合笔数值').fill('0')
            paint(p,ui.get_by_label('来源静止网格'),7,10)
            ui.get_by_role('button',name='保存共享边').click()
            rule=p.evaluate("studio.snapshot().rig.sharedEdges?.[0]")
            self.assertEqual(rule['mode'],'both')
            self.assertGreater(min(rule['sourceWeights'][0:3:2]),.94)
            self.assertGreater(min(rule['targetWeights'][4:7:2]),.94)
            self.assertTrue(.5 < rule['sourceWeights'][1] < .9)
            self.assertEqual(rule['targetWeights'][:3],[.5,.5,.5])
            self.assertLess(max(rule['sourceInfluence'][7:11]),.06)
            p.locator('#undo').click()
            self.assertFalse(p.evaluate('studio.snapshot().rig.sharedEdges'))
            p.locator('#redo').click()
            path=tmp/'collar.json'
            with p.expect_download() as dl:
                p.locator('#save').click()
            dl.value.save_as(path)
            self.assertEqual(rule,json.loads(path.read_text(encoding='utf8'))['rig']['sharedEdges'][0])
            player=tmp/'play.html'
            pack(path,player)
            b=open_page(browser,player,(1440,1050),capture=False)
            probe="""swing=>{const r=studio.preview({swing},{inspectGeometry:true}).modeling;
              return [r.sharedEdges.collar,r.meshes.bodice.surfaceMap.svg.slice(14),r.meshes.skirt.surfaceMap.svg.slice(0,7)];}"""
            for i in range(-10,11):
                swing=i/10
                report,src,dst=b.evaluate(probe,swing)
                _,editor_src,editor_dst=p.evaluate(probe,swing)
                for k in range(7):
                    self.assertLess(math.dist(editor_src[k],src[k]),.00005)
                    self.assertLess(math.dist(editor_dst[k],dst[k]),.00005)
                self.assertLess(report['residualErrorPx'],1e-5)
                self.assertLess(math.dist(src[0],dst[0]),.00005)
                if i in (0,10):
                    self.assertLess(max(math.dist(a,b) for a,b in zip(src,dst)),.00005)
                if i==-10:
                    self.assertGreater(math.dist(src[-1],dst[-1]),1)


if __name__=='__main__':
    unittest.main()
