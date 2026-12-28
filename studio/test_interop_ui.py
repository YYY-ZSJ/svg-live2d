"""离线编辑器导入、更新设置、撤回与导回 JSON。"""
import json
import tempfile
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for, open_page, pack


def start_editor(root, browser):
    src = root / "input.svg"
    src.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle r="8"/></svg>')
    project, html = root / "start.json", root / "edit.html"
    project.write_text(json.dumps(import_project(src)), encoding="utf-8")
    pack(project, html, "editor")
    page = open_page(browser, html, (1360, 780), False)
    page.get_by_text("外部格式交换", exact=True).click()
    return page


class ExchangePanelTests(unittest.TestCase):
    def test_import_preview_commit_undo_export(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            root = Path(tmp)
            data = {"Version": 3, "Parameters": [{"Id": "ParamAngle", "GroupId": "", "Name": "转动"}], "Parts": [], "ParameterGroups": []}
            external = root / "source.cdi3.json"
            external.write_text(json.dumps(data), encoding="utf-8")
            page = start_editor(root, browser)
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

    def test_transform_modes(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            root = Path(tmp)
            page = start_editor(root, browser)
            page.set_default_timeout(6000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.get_by_label("交换格式").select_option("spine-4.2")
            page.get_by_label("外部 JSON 文件").set_input_files(Path(__file__).with_name("test_interop_transform.json"))
            page.get_by_label("外部格式映射选项").fill('{"animation":"ease"}')
            page.get_by_role("button", name="检查可转换内容").click()
            page.wait_for_function("document.body.innerText.includes('保留剪切动画')")
            old = page.get_by_label("按 4.2.22 保持首个剪切权重")
            old.check()
            commit = page.get_by_role("button", name="导入到工程")
            commit.click()
            page.wait_for_function("studio.snapshot().rig.constraints?.length===4")
            state = "studio.seek(.55).modeling.follows['SpineFollow.world'].weights.shear"
            self.assertEqual(page.evaluate(state), 0)
            page.locator("#undo").click()
            old.uncheck()
            commit.click()
            page.wait_for_function("studio.snapshot().rig.constraints?.length===4")
            self.assertAlmostEqual(page.evaluate(state), .7)
            page.get_by_text("参数形状、骨骼与附件", exact=True).click()
            page.get_by_label("建模类别").select_option("constraint")
            page.get_by_label("建模条目").select_option("SpineFollow.world")
            panel = page.locator("[data-follow]")
            panel.locator("summary").click()
            self.assertEqual(panel.locator("[name=target]").count(), 2)
            panel.locator("[name=axis]").select_option("y")
            panel.locator("[name=y]").fill("-0.75")
            panel.locator("[data-key]").click()
            page.wait_for_function("studio.observe().modeling.follows['SpineFollow.world'].weights.y===-.75")
            panel.locator("[name=y]").fill("-0.5")
            panel.locator("[data-key]").click()
            page.wait_for_function("studio.observe().modeling.follows['SpineFollow.world'].weights.y===-.5")
            with page.expect_download() as task:
                page.get_by_role("button", name="导出外部 JSON").click()
            dst = root / "aim.json"
            task.value.save_as(dst)
            values = json.loads(dst.read_text(encoding="utf-8"))["animations"]["ease"]["transform"]["world"]
            self.assertEqual([r["mixY"] for r in values if abs(r["time"] - .55) < 1e-6], [-.5])
            self.assertIn(.55, [r["time"] for r in values])
            self.assertEqual(errors, [])


    def test_spine_physics_edit_reload(self):
        def load(file):
            page = start_editor(root, browser)
            page.set_default_timeout(7000)
            page.get_by_label("交换格式").select_option("spine-4.2")
            page.get_by_label("外部 JSON 文件").set_input_files(file)
            page.get_by_role("button", name="检查可转换内容").click()
            page.get_by_role("button", name="导入到工程").click()
            page.wait_for_function("studio.snapshot().revision===1")
            return page

        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            root = Path(tmp)
            page = load(Path(__file__).with_name("test_interop_physics.json"))
            read = "studio.seek(.37).modeling.bones.ribbon"
            old = page.evaluate(read)
            page.get_by_text("参数形状、骨骼与附件", exact=True).click()
            page.get_by_label("建模类别").select_option("constraint")
            page.get_by_label("建模条目", exact=True).select_option("SpinePhysics.ribbon-20-swing")
            page.get_by_text("骨骼物理与惯性", exact=True).click()
            self.assertEqual(page.get_by_label("物理求解方式").input_value(), "steps")
            panel = page.locator('details[data-model-tool="constraint:physics"]')
            self.assertEqual(panel.get_by_label("物理步率").input_value(), "60")
            panel.get_by_label("刚度", exact=True).fill("415")
            panel.get_by_label("速度保留率（每 1/60 秒）", exact=True).fill("0.56")
            panel.get_by_text("保存骨骼物理约束", exact=True).click()
            changed = page.evaluate(read)
            self.assertNotEqual(old, changed)
            with page.expect_download() as task:
                page.get_by_role("button", name="导出外部 JSON").click()
            dst = root / "saved.json"
            task.value.save_as(dst)
            data = json.loads(dst.read_bytes())
            rule = next(c for c in data["physics"] if c["bone"] == "ribbon")
            self.assertEqual([rule["strength"], rule["damping"], rule["windGlobal"]], [415, .56, True])
            self.assertEqual(data["animations"]["gust"]["physics"]["extra"]["reset"], [{"time": .8}])
            page.locator("#undo").click()
            self.assertEqual(old, page.evaluate(read))
            self.assertEqual(changed, load(dst).evaluate(read))


if __name__ == "__main__":
    unittest.main()
