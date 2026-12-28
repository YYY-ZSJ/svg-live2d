"""在实际离线包中找操作，验证查找本身不写入工程。"""
from pathlib import Path
import subprocess
import tempfile
import unittest

from observe import HERE, browser_for, open_page, pack, sync_playwright
from rig_browser import snapshot
from test_weight_stroke_browser import SOURCE
from test_bone_physics_browser import model_file

EMPTY = """import {blankProject} from './project-settings.mjs';
console.log(JSON.stringify(blankProject('空稿',100,100)));"""


class ToolSearch(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.temp.name)
        for name, source in [('arm', SOURCE), ('empty', EMPTY)]:
            doc = cls.root / (name + '.json')
            doc.write_bytes(subprocess.check_output(['node','--input-type=module','-e',source],cwd=HERE))
            pack(doc,cls.root / (name + '.html'),'editor')
        pack(model_file(cls.root),cls.root / 'cape.html','editor')
        cls.api = sync_playwright().start()
        cls.browser = browser_for(cls.api)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.api.stop()
        cls.temp.cleanup()

    def editor(self,name='arm'):
        self.page = page = open_page(self.browser,self.root / (name + '.html'),(1366,850),False)
        self.addCleanup(page.close)
        page.context.set_offline(True)
        page.set_default_timeout(5000)
        errors = []
        page.on('pageerror',lambda err:errors.append(str(err)))
        self.addCleanup(self.assertEqual,errors,[])
        before = page.evaluate('studio.snapshot()')
        self.addCleanup(lambda:self.assertEqual(page.evaluate('studio.snapshot()'),before))
        self.search = page.locator('#toolSearch')
        self.kind = page.get_by_label('建模类别',exact=True)
        self.item = page.get_by_label('建模条目',exact=True)
        return page

    def go(self,term):
        self.search.fill(term)
        self.search.press('Enter')
        self.assertEqual(self.search.input_value(),'',term)
        self.assertTrue(self.page.evaluate("""()=>{
            const el=document.activeElement,r=el.getBoundingClientRect();
            return el!==document.body&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        }"""),term)
        return self.page.locator(':focus')

    def test_shortcuts(self):
        page = self.editor()
        page.locator('#board').focus()
        page.keyboard.press('Slash')
        self.assertTrue(page.locator('#toolSearch:focus').count())
        self.search.fill('权重 骨')
        self.assertGreater(page.locator('#toolResults button').count(),1)
        self.search.evaluate("q=>q.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}))")
        self.assertEqual(self.search.input_value(),'权重 骨')
        self.search.press('ArrowDown')
        self.assertIn('骨',page.locator('#toolResults button:focus').inner_text())
        snapshot(page,'search-results')
        page.keyboard.press('Escape')
        self.assertTrue(page.locator('#toolResults').is_hidden())
        self.assertTrue(page.locator('#toolSearch:focus').count())
        self.search.fill('不存在的工具')
        self.assertIn('未找到',page.locator('#toolResults').inner_text())
        self.search.press('Escape')

    def test_routes(self):
        page = self.editor()
        brush = self.go('试刷')
        self.assertFalse(brush.is_checked())
        self.assertEqual((self.kind.input_value(),self.item.input_value()),('skin','woven'))
        self.assertGreaterEqual(self.search.bounding_box()['y'],0)
        snapshot(page,'search-focus')
        self.assertEqual(self.go('删除条目').inner_text(),'删除条目')
        for keyword, heading in [('Ｇｌｕｅ','共享边'),('胶水','共享边'),('IK','IK 目标'),('骨物理','骨骼物理'),
                                 ('换网格','迁移已有动画'),('导入动作','外部格式交换')]:
            self.assertIn(heading,self.go(keyword).inner_text())
        self.assertEqual(self.go('翻面').get_attribute('data-prop'),'kind')
        self.assertIsNotNone(self.go('换轴').get_attribute('data-pin'))
        self.assertFalse(page.locator('dialog[open]').count())

    def test_constraint_subtype(self):
        self.editor('cape')
        self.go('IK')
        self.assertEqual(self.item.input_value(),'')
        self.go('骨物理')
        self.assertEqual(self.item.input_value(),'drag-cloth1')
        self.item.select_option('drag-cloth3')
        self.go('骨物理')
        self.assertEqual(self.item.input_value(),'drag-cloth3')

    def test_preserve_edit(self):
        page = self.editor()
        self.go('表面蒙皮')
        body = page.get_by_label('建模命令',exact=True)
        body.fill('{"unfinished"')
        body.press('Slash')
        self.assertEqual(self.go('Glue').get_attribute('aria-label'),'建模命令')
        self.assertEqual(body.input_value(),'{"unfinished"/')
        self.assertEqual(self.kind.input_value(),'skin')
        self.assertIn('已保留',page.locator('#msg').inner_text())

    def test_missing_mesh(self):
        page = self.editor('empty')
        self.assertEqual(self.go('试刷').get_attribute('aria-label'),'建模条目')
        self.assertEqual(self.item.input_value(),'')
        self.assertIn('还没有带网格',page.locator('#msg').inner_text())
