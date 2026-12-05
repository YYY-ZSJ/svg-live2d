"""Exercise the same Cubism import transaction and the export download via the offline editor UI."""
import json
import tempfile
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for, open_page, pack


class ExchangePanelTests(unittest.TestCase):
    def test_import_preview_commit_undo_export(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            root = Path(tmp)
            src = root / "input.svg"
            src.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle r="8"/></svg>')
            project, html = root / "start.json", root / "edit.html"
            project.write_text(json.dumps(import_project(src)), encoding="utf-8")
            data = {"Version": 3, "Parameters": [{"Id": "ParamAngle", "GroupId": "", "Name": "转动"}], "Parts": [], "ParameterGroups": []}
            external = root / "source.cdi3.json"
            external.write_text(json.dumps(data), encoding="utf-8")
            pack(project, html, "editor")
            page = open_page(browser, html, (1360, 780), False)
            page.get_by_text("外部格式交换", exact=True).click()
            page.get_by_label("外部 JSON 文件").set_input_files(external)
            page.get_by_label("外部格式映射选项").fill('{"parameters":{"ParamAngle":{"min":-5,"max":5}}}')
            page.get_by_role("button", name="检查可转换内容").click()
            page.wait_for_function("document.body.innerText.includes('requiresRanges')")
            self.assertEqual(page.evaluate("studio.snapshot().revision"), 0)
            page.evaluate("studio.dispatch({op:'project.set',title:'修改后的角色'})")
            page.get_by_role("button", name="导入到工程").click()
            page.wait_for_function("document.body.innerText.includes('工程版本冲突')")
            self.assertEqual(page.evaluate("Object.keys(studio.snapshot().rig.parameters)"), [])
            page.get_by_role("button", name="检查可转换内容").click()
            page.get_by_role("button", name="导入到工程").click()
            page.wait_for_function("studio.snapshot().revision===2")
            self.assertEqual(page.evaluate("studio.snapshot().rig.parameters.ParamAngle.label"), "转动")
            with page.expect_download() as download:
                page.get_by_role("button", name="导出外部 JSON").click()
            saved = root / "out.json"
            download.value.save_as(saved)
            self.assertEqual(json.loads(saved.read_text(encoding="utf-8")), data)
            page.locator("#undo").click()
            self.assertEqual(page.evaluate("Object.keys(studio.snapshot().rig.parameters)"), [])


if __name__ == "__main__":
    unittest.main()
