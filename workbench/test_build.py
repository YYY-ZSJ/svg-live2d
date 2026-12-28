"""使用标准库验证编译顺序、输入边界和只读校验。"""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from build import build


class BuildTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        (self.root / 'index.html').write_text('<script src="Desk/studio.js"></script>', 'utf8')
        self.desk = self.root / 'Desk'
        self.desk.mkdir()
        self.data = {key: [{'title': '<示例>'}] for key in ('skills','tools','projects','films','show','guide','labs')}
        self.data.update(version='0.2.0', methods={'notes': 1, 'refs': 1})
        self.catalog = self.desk / 'catalog.json'
        self.save()

    def save(self):
        self.catalog.write_text(json.dumps(self.data, ensure_ascii=False), 'utf8')

    def test_build_and_compare(self):
        script = build(self.root)
        original = script.read_bytes()
        self.assertIn(r'\u003c示例>', original.decode('utf8'))
        self.assertEqual(script, build(self.root, check=True))
        self.assertEqual(original, build(self.root).read_bytes())
        self.data['version'] = 'new'
        self.save()
        with self.assertRaisesRegex(ValueError, '不一致'):
            build(self.root, check=True)
        self.assertEqual(original, script.read_bytes())

    def test_missing_entry(self):
        (self.root / 'index.html').write_text('', 'utf8')
        with self.assertRaisesRegex(ValueError, 'index.html'):
            build(self.root)

    def test_local_project(self):
        self.data['films'][0]['localKey'] = 'test'
        self.save()
        with self.assertRaisesRegex(ValueError, '本机工程'):
            build(self.root)
        self.assertFalse((self.desk / 'studio.js').exists())


if __name__ == '__main__':
    unittest.main()
