"""Offline recording comparison with local data only."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from playwright.sync_api import sync_playwright

from observe import HERE, browser_for


class TakeLab(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.folder = Path(cls.temp.name)
        cls.html = cls.folder/'take.html'
        subprocess.run(['node', 'examples/take-lab.mjs', cls.html], cwd=HERE, check=True, capture_output=True)
        cls.api = sync_playwright().start()
        cls.browser = browser_for(cls.api)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.api.stop()
        cls.temp.cleanup()

    def setUp(self):
        self.errors = []
        self.requests = []
        p = self.page = self.browser.new_page(offline=True, viewport={'width': 1280, 'height': 800})
        p.on('pageerror', lambda e: self.errors.append(str(e)[:200]))
        p.on('request', lambda r: self.requests.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
        p.add_init_script("""window.mediaRequests=0;
            if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia=()=>{
                mediaRequests++; throw Error('禁止访问设备')
            };""")
        p.set_default_timeout(10000)
        self.open(self.html)

    def open(self, page):
        p = self.page
        p.goto(page.as_uri())
        p.locator('#play:enabled, #note:not([hidden])').first.wait_for()
        self.assertTrue(p.is_hidden('#note'), p.inner_text('#note'))

    def tearDown(self):
        self.assertEqual(self.page.evaluate('mediaRequests'), 0)
        self.page.close()
        self.assertEqual(self.errors, [])
        self.assertEqual(self.requests, [])

    def save(self, selector, name):
        with self.page.expect_download() as download:
            self.page.click(selector)
        path = self.folder/name
        download.value.save_as(path)
        return path

    def test_inspect_step_play_and_reopen(self):
        p = self.page
        self.assertEqual(p.inner_text('#name'), '巡夜猫')
        self.assertEqual(p.inner_text('#leftValue'), '-1')
        self.assertEqual(p.inner_text('#rightValue'), '0.35')
        self.assertEqual(p.locator('#marks button').count(), 3)
        p.click('#next')
        self.assertAlmostEqual(float(p.input_value('#position')), .4)
        p.click('#previous')
        self.assertAlmostEqual(float(p.input_value('#position')), .35)
        p.click('#play')
        p.locator('#clock').filter(has_not_text='0.350 /').wait_for()
        p.click('#play')
        p.locator('#tracks button').last.click()
        self.assertAlmostEqual(float(p.input_value('#position')), .35)
        p.click('#setFrom')
        self.assertEqual(p.input_value('#from'), '0.35')
        p.locator('#marks button').last.click()
        self.assertAlmostEqual(float(p.input_value('#position')), 1)
        p.click('#setTo')
        self.assertEqual(p.input_value('#to'), '1')
        p.locator('#marks button').first.click()
        self.assertEqual(p.input_value('#from'), '0.2')
        self.assertEqual(p.input_value('#to'), '0.55')
        p.click('#clear')
        self.assertEqual(p.inner_text('#leftValue'), p.inner_text('#rightValue'))
        p.check('#tracks input[value=yaw]')
        p.click('#bridge')
        self.assertEqual(p.inner_text('#rightValue'), '0.375')
        path = self.save('#project', 'patched.svgrig.json')
        model = json.loads(path.read_bytes())
        self.assertEqual(list(model['animation']['clips'][-1]['tracks']), ['yaw'])
        self.assertEqual(model['history']['cursor'], 2)
        p.set_input_files('#file', path)
        p.locator('#count', has_text='等待录制').wait_for()
        self.assertTrue(p.is_disabled('#drivePendulums'))
        p.set_input_files('#file', HERE/'examples'/'face-marked-take.json')
        p.wait_for_selector('#tracks input[value=yaw]')
        self.assertTrue(p.is_enabled('#drivePendulums'))
        self.assertEqual(p.inner_text('#count'), '20 帧')
        self.assertEqual(p.inner_text('#rightTitle'), '未修补')
        p.click('#reset')
        self.assertEqual(p.inner_text('#rightValue'), '0.35')

    def test_pendulum_drive_follows_preview(self):
        p = self.page
        drive = p.get_by_label('让修补动作带动摆链')

        def repair():
            return json.loads(p.text_content('#recipe'))['performance']['repair']

        self.assertTrue(drive.is_checked())
        drive.uncheck()
        self.assertNotIn('drivePendulums', repair())
        p.click('#bridge')
        self.assertIs(repair()['drivePendulums'], False)
        self.open(self.save('#page', 'isolated.html'))
        self.assertFalse(drive.is_checked())
        model = json.loads(self.save('#project', 'isolated.json').read_bytes())
        self.assertIs(model['animation']['layers'][-1]['drivePendulums'], False)
        p.click('#clear')
        self.assertTrue(drive.is_checked())
        p.click('#reset')
        self.assertFalse(drive.is_checked())
        drive.check()
        p.click('#bridge')
        self.assertNotIn('drivePendulums', repair())
        self.open(self.save('#page', 'driven.html'))
        self.assertTrue(drive.is_checked())
        self.assertNotIn('drivePendulums', repair())

    def test_reload_private_page_and_reject_bad_frames(self):
        p = self.page
        p.set_viewport_size({'width': 375, 'height': 790})
        self.assertTrue(p.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        rows = json.loads((HERE/'examples'/'face-marked-take.json').read_bytes())
        rows[0]['note'] = '</script><script>window.payload=1</script>'
        def upload():
            p.set_input_files('#file', {'name': 'take.json', 'mimeType': 'application/json',
                                        'buffer': json.dumps(rows).encode()})
        upload()
        p.locator('#rightTitle', has_text='未修补').wait_for()
        p.check('#tracks input[value=blink]')
        p.click('#bridge')
        fresh = self.save('#page', 'saved.html')
        self.assertEqual(p.evaluate('mediaRequests'), 0)
        self.open(fresh)
        self.assertFalse(p.evaluate('!!window.payload'))
        self.assertEqual(p.inner_text('#leftValue'), '1')
        self.assertEqual(p.inner_text('#rightValue'), '0')
        p.click('details summary')
        raw = self.save('#raw', 'raw.json')
        self.assertEqual(json.loads(raw.read_bytes()), rows)
        rows[9]['pose']['yaw'] = 3
        upload()
        p.wait_for_selector('#note')
        self.assertIn('take.frames[9].pose.yaw', p.inner_text('#note'))
        self.assertEqual(p.inner_text('#rightValue'), '0')
