"""长时间轴的可见窗口、跨屏选择、筛选范围与高度手柄。"""
import json
from pathlib import Path
import tempfile
import unittest

from observe import browser_for, open_page, sync_playwright
from rig_browser import snapshot
from benchmark_sheet import build_sheet, probe
from test_timeline_sheet_browser import center


class DenseSheet(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        root = Path(cls.tmp.name)
        cls.file = build_sheet(root)
        cls.api = sync_playwright().start()
        cls.browser = browser_for(cls.api)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.api.stop()
        cls.tmp.cleanup()

    def setUp(self):
        self.p = p = open_page(self.browser, self.file, (1320, 850), False)
        self.addCleanup(p.close)
        self.errors = []
        p.on('pageerror', lambda e: self.errors.append(str(e)))
        p.set_default_timeout(7500)
        self.sheet = p.locator('.motion-sheet')

    def tearDown(self):
        self.assertEqual(self.errors, [])

    def test_scroll_select(self):
        p = self.p
        stats = probe(p)
        print(json.dumps(stats))
        self.assertEqual(stats['rows'], 180)
        self.assertTrue(stats['final'])
        self.assertLess(stats['mounted'], 43380/10)
        self.assertEqual(self.sheet.locator('[data-cursor]').input_value(), '240')
        self.sheet.locator('[data-rows]').evaluate('n=>n.scrollTo(0,0)')
        first = p.locator('[data-track="param:axis001"][data-key="0"]')
        first.click(modifiers=['Shift'])
        self.assertIn('43380', self.sheet.locator('[data-status]').inner_text())
        self.assertEqual(p.evaluate('studio.snapshot().revision'), 0)
        p.keyboard.press('Delete')
        self.assertEqual(p.evaluate('Object.keys(studio.snapshot().animation.tracks).length'), 0)
        p.keyboard.press('Control+z')
        self.assertEqual(p.evaluate('Object.values(studio.snapshot().animation.tracks).flat().length'), 43380)

    def test_hidden_paste(self):
        p = self.p
        p.locator('#board').press('t')
        search = self.sheet.locator('[data-filter]')
        search.fill('axis025')
        plot = self.sheet.locator('[data-plot]')
        plot.press('Control+a')
        p.keyboard.press('Control+x')
        self.assertIn('241', self.sheet.locator('[data-status]').inner_text())
        self.assertNotIn('axis025', p.evaluate('Object.keys(studio.snapshot().animation.tracks)'))
        search.fill('axis026')
        self.sheet.locator('[data-paste]').click()
        self.assertIn('筛选外', self.sheet.locator('[data-status]').inner_text())
        self.assertEqual(p.evaluate('studio.snapshot().revision'), 1)
        search.fill('axis025')
        self.sheet.locator('[data-paste]').click()
        self.assertEqual(p.evaluate('studio.snapshot().animation.tracks.axis025.length'), 241)

    def test_filter_scope_and_resize(self):
        p = self.p
        p.locator('#board').press('t')
        search = self.sheet.locator('[data-filter]')
        search.fill('参数 180')
        self.assertIn('1/180', self.sheet.locator('[data-all]').inner_text())
        self.assertTrue(self.sheet.locator('[data-resize]').is_disabled())
        self.sheet.locator('[data-reverse]').check()
        self.sheet.locator('[data-run]').click()
        tracks = p.evaluate("studio.snapshot().animation.tracks")
        self.assertEqual(p.evaluate('studio.snapshot().revision'), 1)
        p.locator('#undo').click()
        restored = p.evaluate('studio.snapshot().animation.tracks')
        self.assertEqual(tracks['axis180'][0][1], restored['axis180'][-1][1])
        self.assertEqual([v for k,v in tracks.items() if k!='axis180'],
                         [v for k,v in restored.items() if k!='axis180'])
        search.fill('absent')
        self.assertTrue(self.sheet.locator('[data-run]').is_disabled())
        search.fill('axis01')
        self.assertIn('10/180', self.sheet.locator('[data-all]').inner_text())
        bar = self.sheet.get_by_role('separator', name='调整时间轴高度')
        height = self.sheet.bounding_box()['height']
        x,y = center(bar)
        p.mouse.move(x,y)
        p.mouse.down()
        p.mouse.move(x,y-84,steps=4)
        p.mouse.up()
        self.assertAlmostEqual(self.sheet.bounding_box()['height'], height+84, delta=1)
        bar.press('ArrowDown')
        self.assertAlmostEqual(self.sheet.bounding_box()['height'], height+68, delta=1)
        snapshot(p, 'filtered')
        bar.dblclick()
        self.assertAlmostEqual(self.sheet.bounding_box()['height'], height, delta=1)
        self.assertEqual(p.evaluate('studio.snapshot().revision'), 2)


if __name__ == '__main__':
    unittest.main()
