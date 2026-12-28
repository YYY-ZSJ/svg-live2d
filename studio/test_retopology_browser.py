"""真实编辑器中的迁移草案、提交和回退。"""
import subprocess
import tempfile
import unittest
from pathlib import Path
from observe import HERE, browser_for, open_page, pack, sync_playwright


class Retopology(unittest.TestCase):
    def test_preview(self):
        with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
            tmp=Path(folder)
            source=tmp/"layered.json"
            script="import {migrationFixture} from './test_retopology_fixture.mjs';console.log(JSON.stringify(migrationFixture()))"
            source.write_bytes(subprocess.check_output(['node','--input-type=module','-e',script],cwd=HERE))
            entry=tmp/'editor.html'
            pack(source,entry,'editor')
            page=open_page(browser,entry,(1320,990),False)
            page.set_default_timeout(7000)
            ui=page.locator('details').filter(has=page.get_by_label('建模类别')).first
            ui.locator('summary').first.click()
            ui.get_by_label("建模类别").select_option("skin")
            ui.get_by_label("建模条目").select_option("woven")
            for title in ['编辑网格拓扑与诊断翻折','换网格并迁移已有动画']:
                ui.get_by_text(title,exact=True).click()
            read='studio.snapshot().rig.skins[0].mesh.vertices.length'
            ui.get_by_text("预览换网格",exact=True).click()
            report=ui.get_by_label("迁移结果").text_content()
            self.assertIn('15 → 45',report)
            self.assertIn('fold / bend-fabric',report)
            self.assertIn('主轴 / bend-fabric',report)
            self.assertEqual(page.evaluate(read),15)
            ui.get_by_text("对照主轴动作",exact=True).click()
            audit=ui.get_by_label("迁移动作检查")
            audit.get_by_role("button",name="查看最大偏差").wait_for()
            print(audit.inner_text(),flush=True)
            self.assertIn("未覆盖旧材料 0.000%",audit.inner_text())
            self.assertEqual(audit.locator("svg circle").count(),2)
            audit.get_by_role("button",name="查看最大偏差").click()
            self.assertEqual(page.evaluate(read),15)
            ui.get_by_text("返回原网格",exact=True).click()
            self.assertEqual(audit.inner_text(),"")
            preserve=ui.get_by_role('checkbox',name='保形加密',exact=False)
            preserve.check()
            ui.get_by_text("预览换网格",exact=True).click()
            self.assertIn("保形加密新增 30 个插值点",ui.get_by_label("迁移结果").text_content())
            ui.get_by_text("对照主轴动作",exact=True).click()
            audit.get_by_role("button",name="查看最大偏差").wait_for()
            print(audit.inner_text(),flush=True)
            self.assertIn("最大位移偏差 0.0000",audit.inner_text())
            self.assertIn("翻面累计 0 → 0",audit.inner_text())
            ui.get_by_text("应用网格迁移",exact=True).click()
            self.assertEqual(page.evaluate(read),45)
            self.assertEqual(page.evaluate("studio.snapshot().rig.skins[0].mesh.refinements.length"),30)
            page.locator('#undo').click()
            self.assertEqual(page.evaluate(read),15)
            preserve.uncheck()
            ui.get_by_label("重建列数或轮廓长边格数").fill('12')
            ui.get_by_text("预览换网格",exact=True).click()
            ui.get_by_text("应用网格迁移",exact=True).click()
            self.assertEqual(page.evaluate(read),65)
            page.locator('#undo').click()
            self.assertEqual(page.evaluate(read),15)
            page.locator('#redo').click()
            self.assertEqual(page.evaluate(read),65)
            page.locator('#undo').click()
            ui.get_by_text("在面中心细分",exact=True).click()
            self.assertEqual(page.evaluate(read),16)
            page.get_by_text("骨、附件与绘序属性帧",exact=True).click()
            prop=lambda name:page.locator(f'[data-prop="{name}"]')
            prop('track').select_option('bend-fabric')
            prop('vertex').select_option('15')
            self.assertIn('插值点',prop('vertex').locator('option:checked').inner_text())
            prop('time').fill('0.5')
            prop('dx').fill('18')
            prop('dy').fill('-7')
            prop('write').click()
            released='studio.snapshot().rig.skins[0].mesh.refinements.length'
            page.wait_for_function(f"()=>{released}===0")
            values=page.evaluate("studio.snapshot().animation.propertyTracks[0].keys[1][1]")
            self.assertEqual(values[15],[18,-7])
            x,y=page.evaluate("studio.snapshot().rig.skins[0].mesh.vertices[2]")
            self.assertEqual(values[2],[x/8,y/4])
            page.locator('#undo').click()
            self.assertEqual(page.evaluate(released),1)


if __name__=='__main__':
    unittest.main()
