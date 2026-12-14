"""离线回归，不启动媒体渲染器或写入正式作品。"""
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

from workflow.brief import inspect, MAX_CHARS
from workflow.cache import Build, save_json
from workflow.projects import create, fork, locate, studio_source


class WorkflowTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.cache = self.root/'.build'
        self.result = self.root/'out.txt'

    def test_dry_run_does_not_write(self):
        b = Build(self.root,self.cache,plan=True)
        b.step('art',1,['out.txt'],[])
        self.assertEqual(b.changed,['art'])
        self.assertFalse(self.cache.exists())

    def test_keeps_only_verified_outputs(self):
        self.result.write_text('ok')
        b = Build(self.root,self.cache)
        cmd = [sys.executable,'-c',"from pathlib import Path;Path('out.txt').write_text('ok')"]
        b.step('art',1,['out.txt'],cmd)
        b.step('art',2,['out.txt'],cmd)
        fresh = Build(self.root,self.cache,plan=True)
        fresh.step('art',2,['out.txt'],[])
        self.assertEqual(fresh.hits,['art'])
        self.result.write_text('damaged')
        fresh.step('art',2,['out.txt'],[])
        self.assertEqual(fresh.changed,['art'])

    def test_failed_render_preserves_file_and_caps_error(self):
        self.result.write_text('previous')
        cmd = [sys.executable,'-c',"print('x'*9000);raise SystemExit(1)"]
        b = Build(self.root,self.cache)
        with self.assertRaises(RuntimeError) as error:
            b.step('loop',1,['out.txt'],cmd)
        self.assertEqual(self.result.read_text(),'previous')
        self.assertLess(len(str(error.exception)),540)
        self.assertNotIn('loop',Build(self.root,self.cache).tasks)

    def test_json_and_text_limit(self):
        save_json(self.root/'big.json',{'records':[{'id':42,'xml':'0'*10000}]})
        self.assertEqual(inspect(self.root,'big.json','records.0.id',1,1),'42')
        self.result.write_text(('x'*3000+'\n')*10)
        self.assertLessEqual(len(inspect(self.root,'out.txt','',1,200)),MAX_CHARS)
        with self.assertRaises(ValueError):
            inspect(self.root,'../outside.txt','',1,1)

    def test_create_and_fork_preserve_source(self):
        svg = self.root/'A.svg'
        svg.write_text('<svg/>')
        folder = self.root/'a'
        create(folder,svg)
        path,data,root = locate(folder)
        self.assertEqual(studio_source(root,data).read_text(),'<svg/>')
        with self.assertRaises(ValueError):
            create(folder,svg)
        data['published']=1
        draft=fork(path,data,root)
        studio_source(draft,data).write_text('edit')
        self.assertEqual(studio_source(root,data).read_text(),'<svg/>')
        self.assertEqual(locate(folder)[2].name,'V2')

    def test_picture_requires_authoring(self):
        picture = self.root/'input.png'
        picture.write_bytes(b'reference')
        folder = self.root/'new'
        create(folder,picture)
        _,data,root = locate(folder)
        self.assertIsNone(studio_source(root,data))
        (root/'02_分层SVG/a.svg').write_text('<svg/>')
        self.assertEqual(studio_source(root,data).name,'a.svg')
