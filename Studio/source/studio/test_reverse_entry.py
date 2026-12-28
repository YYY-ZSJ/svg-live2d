"""从本地合成的录制回编，核对原生编辑器、分场和旧工程的反放入口。"""
import json
import tempfile
import unittest
from pathlib import Path

from observe import HERE, browser_for, open_page, pack, sync_playwright
from test_motion_events_browser import cli
from test_scene_browser import choose, download


class ReverseEntry(unittest.TestCase):
    def record(self, browser, folder):
        source = HERE/'examples/mouse-head.svgrig.json'
        pack(source, folder/'edit.html', 'editor')
        p = open_page(browser, folder/'edit.html', (1350, 850), capture=False, offline=True)
        p.set_default_timeout(8000)
        initial = p.evaluate("studio.snapshot().animation.tracks")
        p.get_by_text('表情与录音口型', exact=True).click()
        p.get_by_text('约束后烘焙与 SDK 录制', exact=True).click()
        frames = [dict(time=9.25+i/2, pose={'roll':value}) for i, value in enumerate([-4, 0, 4])]
        p.set_input_files('[data-perf=recording]', dict(name='take.json', mimeType='application/json',
                                                       buffer=json.dumps(frames).encode()))
        p.wait_for_function("document.querySelector('[data-perf=channels]').value==='roll'")
        p.get_by_label('烘焙起点（秒）').fill('4')
        p.get_by_label('自动添加覆盖层，使用录制姿态').check()
        p.click('[data-perf=reduce]')
        p.evaluate("studio.dispatch({op:'motion-clip',id:'long',duration:2})")
        p.get_by_text('片段混合', exact=True).click()
        p.select_option('[data-m=layer]', 'take-capture')
        p.fill('[data-m=rate]', '-1')
        p.select_option('[data-m=source]', 'long')
        self.assertEqual(p.input_value('[data-m=offset]'), '2')
        p.fill('[data-m=offset]', '0')
        p.select_option('[data-m=source]', 'capture')
        p.fill('[data-m=rate]', '1')
        p.fill('[data-m=rate]', '-1')
        self.assertEqual(p.input_value('[data-m=offset]'), '0')
        p.select_option('[data-m=layer]', '')
        p.select_option('[data-m=layer]', 'take-capture')
        p.fill('[data-m=rate]', '-1')
        self.assertEqual(p.input_value('[data-m=offset]'), '1')
        p.click('[data-m=writeLayer]')
        sample = '[4,4.25,4.5,4.75,5].map(t=>studio.seek(t).pose.roll)'
        self.assertEqual(p.evaluate(sample), [4, 2, 0, -2, -4])
        self.assertEqual(p.evaluate('studio.snapshot().animation.tracks'), initial)
        download(p, '#save', folder/'take.json')
        self.key_previews(p, folder)
        pack(folder/'take.json', folder/'saved.html')
        p.goto((folder/'saved.html').as_uri()+'?time=0')
        p.wait_for_function("!!window.studio")
        self.assertEqual(p.evaluate(sample), [4, 2, 0, -2, -4])
        p.close()

    def key_previews(self, p, folder):
        p.get_by_text('时间轴与关键帧', exact=True).click()
        p.select_option('[data-m=owner]', 'capture')
        p.select_option('[data-m=track]', 'roll')
        preview = p.locator('[data-m=preview]')
        rest = p.evaluate('studio.snapshot().pose')

        def pick(rate, end, *, enabled=True):
            p.evaluate('cmd=>studio.dispatch(cmd)', dict(op='motion-layer', id='take-capture',
                       rate=rate, offset=int(rate<0), loop=True, end=end, weight=.5, enabled=enabled))
            mixed = p.evaluate('studio.seek(5).pose.roll')
            p.evaluate('studio.seek(4.125)')
            revision = p.evaluate('studio.snapshot().revision')
            self.assertEqual(preview.text_content(), '')
            p.locator('[data-m=keys]').get_by_text('0 s' if rate<0 else '1 s', exact=True).click()
            self.assertEqual(p.evaluate('studio.snapshot().revision'), revision)
            return mixed, p.evaluate('studio.observe().pose.roll')

        for rate in [-2, 2]:
            expected, displayed = pick(rate, 5)
            self.assertEqual(displayed, expected)
            self.assertIn('主轴混合', preview.inner_text())
            self.assertEqual(p.evaluate('studio.snapshot().workspace.time'), 5)
            for end, enabled in [(4.75, True), (5, False)]:
                _, displayed = pick(rate, end, enabled=enabled)
                self.assertEqual(displayed, -4 if rate<0 else 4)
                self.assertIn('片段试摆', preview.inner_text())
                self.assertIn('片段试摆', p.inner_text('#viewLabel'))
                self.assertEqual(p.evaluate('studio.snapshot().workspace.time'), 4.125)
        download(p, '#save', folder/'preview.json')
        saved = json.loads((folder/'preview.json').read_bytes())
        self.assertEqual(saved['workspace']['time'], 4.125)
        self.assertFalse(saved['animation']['layers'][-1]['enabled'])
        self.assertEqual(saved['pose'], rest)

    def scenes(self, browser, folder):
        plan = dict(models={'actor':'take.json'}, fps=24, shots=[
            dict(name='入场', frames=13, actors=['actor']),
            dict(name='回看', frames=13, actors=[dict(model='actor', offset=.25, clip='capture', overlay={'rate':-2})])])
        script = folder/'plan.json'
        script.write_text(json.dumps(plan), encoding='utf8')
        cli('scene-plan', script, folder/'film.json', '--html', folder/'film.html')
        p = browser.new_page(viewport={'width':1320, 'height':830}, offline=True)
        p.set_default_timeout(8000)
        p.goto((folder/'film.html').as_uri())
        p.locator('#shots button').first.wait_for()
        p.select_option('#clip', 'capture')
        p.fill('#offset', '.25')
        p.check('#keepMaster')
        self.assertEqual(float(p.input_value('#layer-start')), .25)
        p.fill('#offset', '.5')
        self.assertEqual(float(p.input_value('#layer-start')), .5)
        p.fill('#layer-start', '.25')
        p.fill('#offset', '.375')
        self.assertEqual(float(p.input_value('#layer-start')), .25)
        p.fill('#offset', '.25')
        p.fill('#layer-rate', '-2')
        self.assertEqual(p.input_value('#layer-offset'), '1')
        p.fill('#layer-rate', '1')
        self.assertEqual(p.input_value('#layer-offset'), '0')
        p.fill('#layer-rate', '-2')
        p.click('#applyActor')
        sample = """[0,3,6,9,12,13,16,19,22,25].map(i=>{
          sceneDesk.seek(i);return sceneDesk.observe().actors[0].pose.roll;
        })"""
        expected = [4, 2, 0, -2, -4]*2
        self.assertEqual(p.evaluate(sample), expected)
        saved = folder/'saved.scene.json'
        download(p, '#save', saved)
        p.fill('#layer-offset', '0')
        p.fill('#layer-rate', '-1')
        p.click('#applyActor')
        self.assertEqual(p.evaluate(sample), expected[:5]+[-4]*5)
        p.click('#undo')
        self.assertEqual(p.evaluate(sample), expected)
        p.click('#redo')
        choose(p, '#open', saved)
        p.locator('#notice').filter(has_text='已载入 2 幕').wait_for()
        p.fill('#offset', '.75')
        self.assertEqual(float(p.input_value('#layer-start')), .25)
        self.assertEqual(p.evaluate(sample), expected)
        p.close()

    def test_take_and_two_shots(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            self.record(browser, Path(tmp))
            self.scenes(browser, Path(tmp))


if __name__ == '__main__':
    unittest.main()
