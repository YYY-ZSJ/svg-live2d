"""Three-frame proofs use the same compositor and the final edit timeline."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from PIL import Image, ImageChops

from observe import HERE


class ShotProof(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.folder=Path(self.tmp.name)
        self.addCleanup(self.tmp.cleanup)
        self.run_plan(HERE/'examples'/'scene-plan.json','base.scene.json')

    def run_plan(self, request, *args, code=0):
        inline=isinstance(request,dict)
        result=subprocess.run(['node',HERE/'cli.mjs','scene-plan','-' if inline else request,*args],
                              cwd=self.folder,input=json.dumps(request) if inline else None,
                              capture_output=True,encoding='utf8')
        self.assertEqual(result.returncode,code,result.stderr[:400])
        return json.loads(result.stderr if code else result.stdout)

    def test_search_edit_and_compare(self):
        edit={'shot':1,'transition':{'kind':'dissolve','frames':8},'captions':[
            {'start':8,'end':25,'text':'灯又亮了。'},
            {'start':28,'end':52,'text':'我听见回声。'}]}
        query={'source':'base.scene.json','edits':[edit],'focus':{'find':'回声'}}
        first=self.run_plan(query,'spoken.scene.json','--sheet','before.png')
        self.assertEqual(first['focus']['matches'][0]['frames'],[68,92])
        self.assertEqual(first['sheetFrames'],[40,76,111])
        changes={'shot':1,'caption':1,'text':'是你在叫我吗？','shift':-2}
        patch={'source':'spoken.scene.json','edits':[changes],'focus':{'shot':1,'caption':1}}
        last=self.run_plan(patch,'fixed.scene.json','--sheet','after.png')
        self.assertEqual(last['focus']['frames'],[66,90])
        self.assertEqual(last['sheetFrames'],first['sheetFrames'])
        with Image.open(self.folder/'before.png') as a, Image.open(self.folder/'after.png') as b:
            self.assertEqual(a.size,b.size)
            box=ImageChops.difference(a.convert('RGB'),b.convert('RGB')).getbbox()
            self.assertIsNotNone(box)
            self.assertGreaterEqual(box[0],a.width//3)
            self.assertLessEqual(box[2],a.width*2//3)
        before=json.loads((self.folder/'spoken.scene.json').read_bytes())
        before['shots'][1]['captions'][1]={'start':26,'end':50,'text':changes['text']}
        self.assertEqual(before,json.loads((self.folder/'fixed.scene.json').read_bytes()))
        raw=(self.folder/'after.png').read_bytes()
        self.run_plan(patch,'not-saved.json','--sheet','after.png',code=1)
        self.assertFalse((self.folder/'not-saved.json').exists())
        self.assertEqual(raw,(self.folder/'after.png').read_bytes())

    def test_single_actor_frame_and_ambiguous_shots(self):
        query={'source':'base.scene.json','focus':{'shot':1,'actor':1,'frame':40}}
        result=self.run_plan(query,'--sheet','one.png')
        self.assertEqual(result['sheetFrames'],[88])
        with Image.open(self.folder/'one.png') as image:
            self.assertEqual(image.format,'PNG')
        rejected=self.run_plan({'source':'base.scene.json'},'--sheet','many.png',code=1)
        self.assertEqual(rejected['at'],'focus')
        self.assertFalse((self.folder/'many.png').exists())
