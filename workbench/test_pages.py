"""验证按需加载与原离线模块逐字节一致。"""
import base64
import gzip
import hashlib
import json
import unittest

from pages import DESK, ENTRY, JS, split_editor


class PagesTest(unittest.TestCase):
    def setUp(self):
        module = base64.b64encode('export const title = "试摆";\n'.encode()).decode()
        self.psd = base64.b64encode(b'window.agPsd = {};').decode()
        self.modules = {'studio/ui.mjs': JS + module}
        decoder = f'<script id="psd-decoder" src="{JS}{self.psd}"></script>'
        imports = json.dumps({'imports': self.modules})
        self.html = decoder + f'<script type="importmap">{imports}</script>' + ENTRY + DESK

    def test_recover_original_bytes(self):
        html, name, packed = split_editor(self.html)
        self.assertIn(name, html)
        self.assertIn(hashlib.sha256(packed).hexdigest()[:16], name)
        self.assertNotIn('base64,', html)
        self.assertNotIn('type="module"', html)
        data = json.loads(gzip.decompress(packed))

        def btoa(value):
            return base64.b64encode(value.encode('latin1')).decode()

        self.assertEqual(btoa(data['psd']), self.psd)
        self.assertEqual({k: JS + btoa(v) for k, v in data['modules'].items()}, self.modules)
        with self.assertRaises(ValueError):
            split_editor(html)

    def test_reject_incomplete_and_remote_entries(self):
        for html in (self.html + DESK, self.html.replace(JS, 'https://example.org/', 2),
                     self.html.replace('studio/ui.mjs', 'other.mjs')):
            with self.subTest(html=html), self.assertRaises(ValueError):
                split_editor(html)


if __name__ == '__main__':
    unittest.main()
