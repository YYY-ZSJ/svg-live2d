"""Keep unrelated paint between two source fragments belonging to one confirmed material."""
import json
import tempfile
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE, browser_for, open_page, pack
from test_export_display import export_bytes
from test_export_media import difference, pixels


class SourceFragments(unittest.TestCase):
    def test_selected_runs_preserve_paint_and_conflicts_are_atomic(self):
        case=HERE/'examples/holdout/kimono-workflow'
        members=json.loads((case/'registration.json').read_text(encoding='utf8'))['design']['members']
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            work=Path(tmp);prj=work/'input.json';html=work/'editor.html'
            prj.write_text(json.dumps(import_project(case/'original.svg')),encoding='utf8');pack(prj,html,'editor')
            ui=open_page(browser,html,(1350,850),False)
            ui.evaluate('ids=>studio.setSelection(ids)',list(reversed(members)))
            ui.get_by_text('SVG 对象与资源',exact=True).click()
            ui.get_by_text('创建与组织',exact=True).click()
            ui.get_by_label('新对象 ID',exact=True).fill('beads')
            raw=ui.evaluate('studio.source()');view={'width':260,'height':682}
            before=pixels(export_bytes(ui,view))
            ui.get_by_role('button',name='建立分组',exact=True).click()
            self.assertIn('绘制顺序连续',ui.locator('#msg').inner_text())
            self.assertEqual(ui.evaluate('studio.snapshot().revision'),0)
            ui.get_by_role('button',name='按绘制顺序分段编组').click()
            self.assertEqual(ui.evaluate('studio.getSelection()'),['beads','beads-2'])
            self.assertEqual(ui.evaluate("studio.inspect('beads').children.map(c=>c.id)"),members[:13])
            self.assertEqual(ui.evaluate("studio.inspect('beads-2').children.map(c=>c.id)"),members[13:])
            self.assertEqual(ui.evaluate('studio.snapshot().history.cursor'),1)
            self.assertEqual(difference(before,pixels(export_bytes(ui,view)))['max'],0)
            grouped=ui.evaluate('studio.source()')
            with ui.expect_download() as dl:ui.locator('#save').click()
            saved=work/'saved.json';dl.value.save_as(saved)
            ui.locator('#undo').click();self.assertEqual(ui.evaluate('studio.source()'),raw)
            ui.locator('#redo').click();self.assertEqual(ui.evaluate('studio.source()'),grouped)
            ui.close()
            ui=open_page(browser,html,(1350,850),False)
            ui.locator('#file').set_input_files(saved)
            ui.wait_for_function("s=>studio.source()===s",arg=grouped)
            ui.locator('#undo').click()
            ui.evaluate("studio.dispatch({op:'create',tag:'g',id:'beads-2'})")
            old=ui.evaluate('studio.source()')
            reason=ui.evaluate("""ids=>{try{studio.dispatch({op:'group',id:'beads',members:ids,splitRuns:true})}
                catch(e){return e.message}}""",members)
            self.assertTrue(reason)
            self.assertEqual(ui.evaluate('studio.source()'),old)


if __name__=='__main__':unittest.main()
