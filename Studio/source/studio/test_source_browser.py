"""Compare the real SVG import, capability diagnosis and all pages of the layer browser with CLI."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack

def catalog_project(folder):
    paths=''.join(f'<path id="item-{i:03d}" d="M1 1h1v1Z"/>' for i in range(103))
    svg=('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
         '<defs><filter id="blur"><feGaussianBlur stdDeviation=".2"/></filter></defs>'
         '<g id="folder"><use id="absent" href="#lost"/><rect id="surface" width="10" height="14" filter="url(#blur)">'
         '<animate id="pulse" attributeName="opacity" values=".6;1" dur="2s"/></rect>'+paths+'</g></svg>')
    source=folder/'hierarchy.svg';source.write_text(svg,encoding='utf8')
    project=folder/'tree.json';project.write_text(json.dumps(import_project(source)),encoding='utf8')
    return source,project


class SourceBrowser(unittest.TestCase):
    def test_native_tree_and_diagnostics(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw,browser_for(pw) as browser:
            dir=Path(tmp);source,project=catalog_project(dir)
            html=dir/'workspace.html';pack(project,html,'editor')
            page=open_page(browser,html,(960,720),capture=False)
            page.locator('#file').set_input_files(source)
            page.wait_for_function("studio.snapshot().source.name==='hierarchy.svg' && studio.snapshot().version===2")
            report=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'diagnostics',str(project)],encoding='utf8'))
            issues=page.evaluate('studio.diagnostics().issues')
            self.assertEqual(issues,report['issues'])
            self.assertEqual({i['code'] for i in issues},{'native-only','native-animation','missing-reference'})
            self.assertEqual([i['id'] for i in issues if i['code']=='missing-reference'],['absent'])
            self.assertIn('<animate id="pulse"',page.evaluate('studio.source()'))
            page.get_by_text('工程与画幅',exact=True).click()
            page.get_by_role('button',name='检查当前 SVG 的编辑与回放限制').click()
            self.assertTrue(page.get_by_text('pulse · SVG 声明动画',exact=False).is_visible())
            page.locator('#layerList button').filter(has_text='›').last.click()
            self.assertTrue(page.locator('button[title="item-002"]').is_visible())
            page.get_by_role('button',name='下一页',exact=True).click()
            page.locator('button[title="item-101"]').click()
            self.assertEqual(page.evaluate('studio.getSelection()'),['item-101'])
            page.locator('#search').fill('item-')
            self.assertEqual(page.evaluate("studio.layers({term:'item-',offset:95}).rows.length"),8)
            self.assertEqual(json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'layers',str(project),'{"term":"item-","offset":95}'],encoding='utf8')),
                             page.evaluate("studio.layers({term:'item-',offset:95})"))
            page.get_by_role('button',name='下一页',exact=True).click()
            self.assertTrue(page.locator('button[title="item-102"]').is_visible())
            self.assertEqual(page.evaluate('studio.snapshot().history.cursor'),0)


if __name__=='__main__':unittest.main()
