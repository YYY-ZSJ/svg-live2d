"""批量分件图保持全局顺序，只有整套生成成功才留下文件。"""
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from PIL import Image, ImageDraw, ImageFont

from ai_part_sheet import GAP, HEADER, INK, MINT, heading, layout
from import_svg import import_project
from verify_cli_cost import Calls, HERE, compact


def circles(names):
    return ''.join(f'<circle id="{name}" cx="{5+i%100}" cy="15" r="3"/>' for i,name in enumerate(names))


class PartPages(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.calls = Calls(self.root,None)
        self.source = self.root/'art.svg'
        self.write(circles(f'part{i}' for i in range(13)))

    def write(self,body):
        self.source.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 30">'
                               f'<g id="layer1">{body}</g></svg>',encoding='utf8')

    def find(self,*args,**kwargs):
        return self.calls.call('ai','art.svg','find',*args,**kwargs)

    def test_default_pages_match_first_screen_and_stop_at_end(self):
        original = self.source.read_bytes()
        old = self.find('--sheet','old.png','--brief')
        self.assertEqual(old['ids'],[f'part{i}' for i in range(12)])
        self.assertEqual(old['next'],12)
        result = self.find(dict(pages=4),'--brief','--sheet','原图.PNG')
        self.assertEqual(result,dict(revision=0,parts='layer1',total=13,pages=[
            dict(sheet='原图.PNG',range=[0,11]),dict(sheet='原图-02.PNG',range=[12,12])]))
        self.assertEqual((self.root/'原图.PNG').read_bytes(),(self.root/'old.png').read_bytes())
        self.assertFalse((self.root/'原图-03.PNG').exists())
        self.assertEqual(self.source.read_bytes(),original)
        empty = self.find(dict(pages=2,cursor=13),'--sheet','empty.png','--brief')
        self.assertEqual(empty,dict(revision=0,parts='layer1',total=13,pages=[]))
        self.assertFalse((self.root/'empty.png').exists())

    def test_cursor_and_full_detail_preserve_order_and_original(self):
        query = dict(parts='layer1',cursor=2,limit=2,pages=2)
        result = self.find(query,'--sheet','part.png')
        self.assertEqual(result['next'],6)
        self.assertEqual([p['range'] for p in result['pages']],[[2,3],[4,5]])
        _,_,span,size = layout(2)
        x = GAP+span*(size+GAP)
        covers = []
        for page in result['pages']:
            start = page['range'][0]
            reference = self.find(dict(parts='layer1',cursor=start,limit=2))
            for key in ('cols','rows','common'):
                self.assertEqual(page.get(key),reference.get(key))
            with Image.open(self.root/page['sheet']) as pic:
                covers.append(pic.crop((GAP,GAP,x-GAP,x-GAP)).tobytes())
                expected = Image.new('RGB',(33,HEADER),INK)
                ImageDraw.Draw(expected).text((9,8),f'{start:02}',fill=MINT,font=ImageFont.load_default(size=16))
                self.assertEqual(pic.crop((x,GAP,x+33,GAP+HEADER)).tobytes(),expected.tobytes())
        self.assertEqual(covers[0],covers[1])

    def test_ambiguous_truncated_ids_and_font_fallback(self):
        prefix = 'same_label_'*5
        names = ['left',prefix+'1',prefix+'2','眼白']
        self.write(circles(names))
        result = self.find(dict(ids=names+['notThere'],limit=2,pages=3),'--sheet','ids.png','--brief')
        self.assertEqual(result['missing'],['notThere'])
        first,last = result['pages']
        self.assertEqual(first['labels'],[[1,names[1]]])
        self.assertEqual(last['labels'][0],[2,names[2]])
        self.assertNotIn('ids',first)
        with patch('ai_part_sheet.cjk_font',return_value=None):
            self.assertEqual(heading('眼白','circle',True),('circle',None))

    def test_unnamed_position_and_three_digit_number(self):
        self.write('<rect width="4" height="4"/>'*100+'<circle cx="6" cy="7" r="4"/>')
        # New SVG imports assign IDs. Older projects still contain unlabelled children.
        model = import_project(self.source)
        for child in model['source']['svg'][2][2:]:
            del child[1]['id']
        (self.root/'anon.json').write_text(compact(model),encoding='utf8')
        query = dict(parts='layer1',unnamed=True,pages=1,cursor=100)
        result = self.calls.call('ai','anon.json','find',query,'--sheet','anon.png')
        page, = result['pages']
        self.assertEqual(page['range'],[100,100])
        self.assertEqual(page['rows'][0][:2],[[100],'circle'])
        self.assertNotIn('labels',page)
        expected = Image.new('RGB',(40,HEADER),INK)
        ImageDraw.Draw(expected).text((9,8),'100',fill=MINT,font=ImageFont.load_default(size=16))
        with Image.open(self.root/'anon.png') as pic:
            x = 2*GAP+layout(1)[-1]
            self.assertEqual(pic.crop((x,GAP,x+40,GAP+HEADER)).tobytes(),expected.tobytes())

    def test_invalid_requests_and_existing_suffix_do_not_write(self):
        flag = ['--sheet','set.png']
        for count in (0,-1,5,1.5,'2',True,None):
            self.find(dict(pages=count),*flag,fail=True)
        self.find(dict(pages=1),fail=True)
        self.find(dict(pages=2,limit=49),*flag,fail=True)
        self.find(dict(pages=2,kind='bones'),*flag,fail=True)
        self.find(dict(pages=2,cursor=-1),*flag,fail=True)
        suffix = self.root/'set-02.png'
        suffix.write_bytes(b'keep')
        self.find(dict(pages=2),*flag,fail=True)
        self.assertFalse((self.root/'set.png').exists())
        self.assertEqual(suffix.read_bytes(),b'keep')

    def test_failure_rendering_second_page_does_not_publish_first(self):
        self.write('<circle id="a" r="3" style="opacity:1!important"/><circle id="b" r="4"/>')
        result = self.find(dict(pages=2,limit=1),'--sheet','set.png',fail=True)
        self.assertIn('样式阻止独显',str(result))
        self.assertEqual(list(self.root.iterdir()),[self.source])

    def test_late_file_conflict_rolls_back_first_only(self):
        # Simulate another writer winning the second name after preflight.
        script = """
            import fs from 'node:fs';
            import assert from 'node:assert/strict';
            const {runAI}=await import(process.argv[1]);
            const link=fs.linkSync;
            fs.linkSync=(from,to)=>{
              if(to.endsWith('set-02.png'))fs.writeFileSync(to,'keep',{flag:'wx'});
              return link(from,to);
            };
            await assert.rejects(runAI(['art.svg','find','{"pages":2,"limit":1}','--sheet','set.png']),
                                 {code:'EEXIST'});
        """
        subprocess.run(['node','--input-type=module','-e',script,(HERE/'ai-cli.mjs').as_uri()],
                       cwd=self.root,check=True)
        self.assertEqual(sorted(p.name for p in self.root.iterdir()),['art.svg','set-02.png'])
        self.assertEqual((self.root/'set-02.png').read_bytes(),b'keep')


if __name__=='__main__':
    unittest.main()
