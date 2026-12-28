"""在同一个离线编辑器里拖动轮廓、下载工程并通过文件选择器重开。"""
import json
import tempfile
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright

from import_svg import import_project
from observe import HERE, browser_for, open_page, pack


def drag_handle(page, role, dx, dy):
    view = page.get_by_label('路径分段画布')
    view.scroll_into_view_if_needed()
    handle = view.locator(f'[data-handle="{role}"]')
    points = handle.evaluate("""(h,[dx,dy])=>{
      const b=h.getBBox(),m=h.getScreenCTM();
      return [[0,0],[dx,dy]].map(([u,v])=>{
        const p=new DOMPoint(b.x+b.width/2+u,b.y+b.height/2+v).matrixTransform(m);
        return [p.x,p.y];
      });
    }""", [dx, dy])
    page.mouse.move(*points[0])
    page.mouse.down()
    page.mouse.move(*points[1], steps=5)
    ghost = view.locator(':scope > path').get_attribute('d')
    page.mouse.up()
    return ghost


def handles(page, value):
    return page.evaluate("""async n=>{
      studio.preview({lidRise:n});
      const {pathSegments}=await import('studio/path-data.mjs');
      const s=pathSegments(document.querySelector('#drawing svg').getElementById('upperL').getAttribute('d'))[1];
      return [s.c1,s.c2];
    }""", value)


class OutlinePanel(unittest.TestCase):
    def test_single_handle_draft_static_fallback_and_download(self):
        with tempfile.TemporaryDirectory() as folder, sync_playwright() as api, browser_for(api) as browser:
            work = Path(folder)
            original = import_project(HERE/'examples/face-plan.svg')
            source, html = work/'cat.json', work/'editor.html'
            source.write_text(json.dumps(original), encoding='utf8')
            pack(source, html, 'editor')
            page = open_page(browser, html, (1350, 850), capture=False, offline=True)
            page.set_default_timeout(6000)
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.evaluate("studio.select('upperL')")
            for title in ['SVG 对象与资源', '路径节点与分段', '轮廓键']:
                page.get_by_text(title, exact=True).click()
            panel = page.get_by_text('轮廓键', exact=True).locator('..')
            neutral = page.locator('#drawing').screenshot()
            raw = page.evaluate('studio.source()')
            self.check_draft_and_drag(page, panel, neutral, raw)
            middle = self.write_amplitude_and_inbetween(page, panel)
            self.assertEqual(page.evaluate('studio.source()'), raw)
            self.check_download(page, work, original, neutral, middle)
            self.check_rename(page, panel)
            self.check_smooth_handle(page)
            self.assertEqual(page.evaluate('studio.source()'), raw)
            self.assertEqual(errors, [])

    def check_smooth_handle(self, page):
        page.evaluate("studio.dispatch({op:'attr',id:'upperR',name:'d',value:'M0 20 C20 0 30 0 50 20 S70 40 90 20'})")
        page.evaluate("studio.select('upperR')")
        ghost = drag_handle(page, 'c2', 3, 9)
        control = page.evaluate("async d=>(await import('studio/path-data.mjs')).pathSegments(d)[2].c1", ghost)
        self.assertEqual(control, [70, 40])
        page.locator('#undo').click()

    def check_draft_and_drag(self, page, panel, neutral, raw):
        summary = page.get_by_text('轮廓键', exact=True)
        stage = page.locator('#drawing')
        dx, dy = panel.get_by_label('局部 ΔX'), panel.get_by_label('局部 ΔY')
        drag_handle(page, 'c1', 3, 8)
        self.assertIn('点 1', panel.locator('[data-point]').inner_text())
        self.assertAlmostEqual(float(dx.input_value()), 3, delta=.6)
        self.assertAlmostEqual(float(dy.input_value()), 8, delta=.6)
        self.assertEqual(page.evaluate('studio.snapshot().history.cursor'), 0)
        panel.get_by_label('新参数 ID').fill('lidRise')
        panel.get_by_role('button', name='试摆').click()
        self.assertNotEqual(neutral, stage.screenshot())
        self.assertEqual(page.evaluate('studio.source()'), raw)
        self.assertNotIn('lidRise', page.evaluate('studio.snapshot().rig.parameters'))
        panel.get_by_role('button', name='取消').click()
        self.assertEqual(dy.input_value(), '0')
        self.assertEqual(neutral, stage.screenshot())
        page.locator('#play').click()
        page.wait_for_function('Number(document.querySelector("#current").textContent) > 0')
        self.assertNotIn('lidRise', page.evaluate('studio.observe().pose'))
        page.locator('#rest').click()

        dy.fill('10')
        panel.get_by_role('button', name='试摆').click()
        summary.click()
        page.wait_for_function('studio.observe().pose.lidRise===undefined')
        self.assertEqual(neutral, stage.screenshot())
        drag_handle(page, 'c1', 0, 9)
        self.assertNotEqual(page.evaluate('studio.source()'), raw)
        page.locator('#undo').click()
        self.assertEqual(page.evaluate('studio.source()'), raw)
        summary.click()
        self.assertEqual(dy.input_value(), '0')

    def write_amplitude_and_inbetween(self, page, panel):
        dx, dy = panel.get_by_label('局部 ΔX'), panel.get_by_label('局部 ΔY')
        axis, at = panel.locator('[data-axis]'), panel.locator('[data-at]')
        save = panel.get_by_role('button', name='写入轮廓键')
        panel.get_by_label('新参数 ID').fill('lidRise')
        at.fill('0')
        save.click()
        self.assertIn('非默认值', page.locator('#msg').inner_text())
        self.assertNotIn('lidRise', page.evaluate('studio.snapshot().rig.parameters'))
        at.fill('1')
        dy.fill('10')
        save.click()
        self.assertEqual(page.evaluate('studio.snapshot().history.cursor'), 1)
        self.assertEqual(handles(page, 1), [[-37, -41], [35, -49]])
        page.locator('#undo').click()
        self.assertNotIn('lidRise', page.evaluate('studio.snapshot().rig.parameters'))
        page.locator('#redo').click()
        self.assertEqual(axis.input_value(), 'lidRise')
        self.assertEqual(dy.input_value(), '10')

        axis.select_option('')
        panel.get_by_label('新参数 ID').fill('lidRise')
        save.click()
        self.assertIn('已存在', page.locator('#msg').inner_text())
        self.assertEqual(page.evaluate('studio.snapshot().history.cursor'), 1)
        axis.select_option('lidRise')
        self.assertEqual(dy.input_value(), '10')
        self.check_drag_replaces_and_selection_clears(page, dy)
        dy.fill('14')
        save.click()
        self.assertEqual(handles(page, .5), [[-37, -44], [35, -49]])
        page.get_by_label('路径分段画布').locator('[data-handle="c2"]').click()
        self.assertEqual(dy.input_value(), '0')
        at.fill('.5')
        dx.fill('4')
        dy.fill('-3')
        save.click()
        self.assertEqual(handles(page, .5), [[-37, -44], [39, -52]])
        middle = page.locator('#drawing').screenshot()
        self.assertEqual(handles(page, 1), [[-37, -37], [35, -49]])
        return middle

    def check_drag_replaces_and_selection_clears(self, page, dy):
        for delta in [12, -4]:
            drag_handle(page, 'c1', 0, delta)
            self.assertAlmostEqual(float(dy.input_value()), delta, delta=.6)
        view = page.get_by_label('路径分段画布')
        view.locator('[data-handle="c2"]').click()
        self.assertEqual(dy.input_value(), '0')
        view.locator('[data-handle="c1"]').click()
        self.assertEqual(dy.input_value(), '10')
        self.assertEqual(page.evaluate('studio.snapshot().history.cursor'), 1)

    def check_download(self, page, work, original, neutral, middle):
        stage = page.locator('#drawing')
        with page.expect_download() as download:
            page.locator('#save').click()
        saved = work/'saved.svgrig.json'
        download.value.save_as(saved)
        data = json.loads(saved.read_bytes())
        self.assertEqual(data['history']['cursor'], 3)
        self.assertEqual(data['source'], original['source'])
        self.assertEqual(data['pose']['lidRise'], 0)
        self.assertEqual(data['rig']['outlines'][0]['refs'], [[1, 'c1'], [1, 'c2']])
        page.locator('#undo').click()
        page.locator('#file').set_input_files(saved)
        page.wait_for_function('studio.snapshot().history.cursor===3')
        panel = page.get_by_text('轮廓键', exact=True).locator('..')
        self.assertEqual(panel.locator('[data-axis]').input_value(), 'lidRise')
        self.assertEqual(panel.locator('[data-at]').input_value(), '0.5')
        self.assertEqual(panel.get_by_label('局部 ΔY').input_value(), '-3')
        self.assertEqual(handles(page, 0), [[-37, -51], [35, -49]])
        self.assertEqual(stage.screenshot(), neutral)
        self.assertEqual(handles(page, .5), [[-37, -44], [39, -52]])
        self.assertEqual(stage.screenshot(), middle)
        page.locator('#undo').click()
        self.assertEqual(handles(page, .5), [[-37, -44], [35, -49]])
        page.locator('#redo').click()
        self.assertEqual(handles(page, .5), [[-37, -44], [39, -52]])

    def check_rename(self, page, panel):
        page.evaluate("studio.dispatch({op:'param.rename',map:{lidRise:'提睑'}})")
        self.assertEqual(panel.locator('[data-axis]').input_value(), '提睑')
        self.assertEqual(panel.locator('[data-at]').input_value(), '0.5')
        dy = panel.get_by_label('局部 ΔY')
        self.assertEqual(dy.input_value(), '-3')
        dy.fill('-6')
        panel.get_by_role('button', name='写入轮廓键').click()
        forms = page.evaluate('studio.snapshot().rig.outlines')
        self.assertEqual(len(forms), 1)
        self.assertEqual(forms[0]['keys'][0]['value']['offsets'], [[0, 7], [4, -6]])
        page.locator('#undo').click()
        self.assertEqual(dy.input_value(), '-3')


if __name__ == '__main__':
    unittest.main()
