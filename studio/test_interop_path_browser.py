"""离线导入镜像多骨路径，实拖一帧，再用外部 JSON 重开。"""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from import_svg import import_project
from observe import HERE, browser_for, open_page, pack, sync_playwright
from rig_browser import snapshot


def mount(browser, html, file):
    page = open_page(browser, html, (1430, 930), False)
    page.set_default_timeout(6500)
    page.get_by_text("外部格式交换", exact=True).click()
    page.get_by_label("交换格式").select_option("spine-4.2")
    page.get_by_label("外部 JSON 文件").set_input_files(file)
    page.get_by_label("外部格式映射选项").fill('{"origin":[202,146],"animation":"slide"}')
    page.get_by_role("button", name="检查可转换内容").click()
    page.get_by_role("button", name="导入到工程").click()
    page.wait_for_function("studio.snapshot().revision===1")
    return page


class PathExchange(unittest.TestCase):
    def test_drag(self):
        script = """import {weightedPath,fixture} from './test_interop_path_fixture.mjs';
            console.log(JSON.stringify(weightedPath(fixture())));"""
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            root = Path(tmp)
            vector, start, html = root / "stage.svg", root / "input.json", root / "edit.html"
            vector.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 256">'
                              '<path d="M 20 146 H 284" stroke="#3c8378" stroke-dasharray="4 3"/></svg>')
            start.write_text(json.dumps(import_project(vector)), encoding="utf-8")
            pack(start, html, "editor")
            source = root / "rail.json"
            source.write_bytes(subprocess.check_output(["node", "--input-type=module", "-e", script], cwd=HERE))
            p = mount(browser, html, source)
            read = "studio.seek(.5).modeling.paths['SpinePath.chain']"
            old = p.evaluate(read)
            p.get_by_text("参数形状、骨骼与附件", exact=True).click()
            p.get_by_label("建模类别").select_option("constraint")
            p.get_by_label("建模条目", exact=True).select_option("SpinePath.chain")
            p.get_by_text("沿 SVG 路径放置骨骼", exact=True).click()
            p.get_by_label("舞台拖点写入当前路径帧").check()
            self.assertEqual(p.get_by_label("路径排布方式").input_value(), "world")
            self.assertEqual(p.locator("[data-guide-point]").count(), 6)
            handle = p.locator('[data-guide-point="2"]')
            box = handle.bounding_box()
            x, y = box["x"] + box["width"]/2, box["y"] + box["height"]/2
            p.mouse.move(x, y)
            p.mouse.down()
            p.mouse.move(x + 40, y - 18, steps=12)
            p.mouse.up()
            new = p.evaluate(read)
            self.assertNotEqual(new["points"][2], old["points"][2], p.locator("#msg").inner_text())
            self.assertEqual(p.evaluate("studio.snapshot().revision"), 2)
            snapshot(p, "path-drag")
            with p.expect_download() as download:
                p.get_by_role("button", name="导出外部 JSON").click()
            saved = root / "export.json"
            download.value.save_as(saved)
            data = json.loads(saved.read_bytes())
            self.assertEqual(data["animations"]["slide"]["path"]["chain"]["position"][-1]["value"], .12)
            self.assertEqual(len(data["animations"]["slide"]["attachments"]["default"]["rail"]["r"]["deform"]), 4)
            p.locator("#undo").click()
            self.assertEqual(old, p.evaluate(read))
            again = mount(browser, html, saved).evaluate(read)
            for a, b in zip(again["points"], new["points"], strict=True):
                self.assertAlmostEqual(a[0], b[0], places=6)
                self.assertAlmostEqual(a[1], b[1], places=6)
            self.assertAlmostEqual(new["length"], again["length"], places=6)


if __name__ == "__main__":
    unittest.main()
