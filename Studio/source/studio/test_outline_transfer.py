"""在离线单窗交换猫眼轮廓模板。目标绘片局部宽度为原来的 1.25 倍，高度为 0.75 倍。"""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from import_svg import import_project
from observe import HERE, browser_for, open_page, pack, sync_playwright


def drawings(work):
    face = HERE/'examples/face-plan.svg'
    spec = dict(timeline=dict(duration=1, loop=False), paint=[
        dict(id='upperL', points=dict(region=[160,242,68,8], kind='handle', counts=[3], by=[3.48,6.96],
                                      key=dict(parameter='lid', at=1, create=True))),
        dict(id='upperL', points=dict(region=[222,244,5,4], kind='handle', counts=[1], by=[-1.74,5.22],
                                      key=dict(parameter='lid', at=.5)))],
        keys=dict(params=dict(lid=[[0,0,'linear'],[1,1,'linear']])))
    source, html = work/'left.json', work/'editor.html'
    subprocess.run(['node', str(HERE/'cli.mjs'), 'ai', str(face), 'do', json.dumps(spec), '--out', str(source)],
                   check=True, stdout=subprocess.DEVNULL)
    pack(source, html, 'editor')
    svg = work/'new.svg'
    svg.write_text(face.read_text(encoding='utf8').replace(
        'M42 0C35-51-37-49-42 0Q-15-48 42 0L54-16Z',
        'M52.5 0C43.75-38.25-46.25-36.75-52.5 0Q-18.75-36 52.5 0L67.5-12Z'), encoding='utf8')
    target = work/'right.json'
    target.write_text(json.dumps(import_project(svg)), encoding='utf8')
    return html, target


def handles(page):
    return page.evaluate("""async()=>{
      const {pathSegments}=await import('studio/path-data.mjs');
      const d=document.querySelector('#drawing svg').getElementById('upperR').getAttribute('d');
      const s=pathSegments(d);
      return [...s[1].c1,...s[1].c2,...s[2].q];
    }""")


class OutlineTransfer(unittest.TestCase):
    def test_mirrored_controls_in_template_preview_and_reopened_project(self):
        with tempfile.TemporaryDirectory() as folder, sync_playwright() as api, browser_for(api) as browser:
            work = Path(folder)
            html, target = drawings(work)
            page = open_page(browser, html, (1320, 990), capture=False, offline=True)
            page.set_default_timeout(7000)
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.get_by_text('跨工程关键形模板', exact=True).click()
            page.get_by_label('保存哪些轮廓键').select_option('outline:upperL:lid')
            page.get_by_label('把主轴直接键存成片段').check()
            with page.expect_download() as download:
                page.get_by_text('保存关键形模板', exact=True).click()
            template = work/'lid.json'
            download.value.save_as(template)
            data = json.loads(template.read_bytes())
            self.assertNotIn('source', data)
            self.assertEqual(data['outlines'][0]['refs'], [[1,'c1'], [1,'c2'], [2,'q']])
            self.assertEqual(data['meshes'], {})
            page.locator('#file').set_input_files(target)
            page.wait_for_function('studio.snapshot().revision===0')
            before, rest = page.evaluate('studio.source()'), handles(page)
            page.get_by_label('模板文件', exact=True).set_input_files(template)
            page.get_by_label('模板中的引用').select_option(label='部件 · upperL')
            page.get_by_label('目标工程对应项').select_option('upperR')
            page.get_by_label('左右镜像绑定与动作').check()
            page.get_by_text('检查并试放', exact=True).click()
            page.get_by_label('试放动作', exact=True).wait_for()
            self.assertEqual(page.evaluate('studio.snapshot().revision'), 0)
            expected = [41.25,-35.25, -43.75,-32.25, -21.25,-33]
            for actual, goal in zip(handles(page), expected, strict=True):
                self.assertAlmostEqual(actual, goal, places=5)
            preview = page.locator('#drawing').screenshot()
            page.get_by_text('导入匹配项', exact=True).click()
            page.wait_for_function('studio.snapshot().history.cursor===1')
            self.assertEqual(page.evaluate('studio.source()'), before)
            with page.expect_download() as download:
                page.locator('#save').click()
            saved = work/'moved.json'
            download.value.save_as(saved)
            page.locator('#undo').click()
            self.assertEqual(handles(page), rest)
            page.locator('#file').set_input_files(saved)
            page.wait_for_function('studio.snapshot().history.cursor===1')
            page.evaluate('studio.preview({lid:.5})')
            self.assertEqual(page.locator('#drawing').screenshot(), preview)
            page.locator('#undo').click()
            self.assertEqual(handles(page), rest)
            page.locator('#redo').click()
            page.evaluate('studio.preview({lid:.5})')
            self.assertEqual(page.locator('#drawing').screenshot(), preview)
            self.assertEqual(errors, [])


if __name__ == '__main__':
    unittest.main()
