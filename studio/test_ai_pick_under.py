"""只读查询不会把前景、混合边缘或暂时隐藏的绘片记录为原画材料。"""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from import_svg import import_project
from verify_cli_cost import Calls, compact, HERE

CROSS=HERE/'examples'/'find-unmatte'/'overlap.svg'
MIXED='''<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 0 160 64">
  <g transform="translate(10 0)">
    <rect id="glass" x="70" width="28" height="64" fill="blue" opacity=".5"/>
    <rect id="line" width="120" height="64" fill="#888"/>
    <rect id="veil" x="20" width="24" height="64" fill="red" opacity=".5"/>
  </g>
</svg>'''


class Backing(unittest.TestCase):
    def test_original_and_backing(self):
        with TemporaryDirectory() as folder:
            d=Path(folder);src=d/'cross.svg'
            src.write_bytes(CROSS.read_bytes())
            calls=Calls(d,None)
            request=dict(under='edge',points=[[36,36],[76,36],[115,36],[4,4],[161,36]],side=160)
            result=calls.call('ai','cross.svg','pick',{**request,'detail':'table'})
            front,clear,behind,miss,outside=result['rows']
            self.assertEqual(front[1:],['covered',255,0,'front',None,None,None])
            self.assertEqual(clear[1:],['clear',255,255,None,None,0,None])
            self.assertEqual(behind[1:],['backed',255,255,None,'behind',255,[192,60,56]])
            self.assertEqual([miss[1],outside[1]],['miss','outside-view'])
            self.assertEqual(len(result['layers']['rows']),3)
            calls.call('ai','cross.svg','pick',request,'--report','bad.json',fail=True)
            self.assertFalse((d/'bad.json').exists())
            for under in [False,[],{},'','no-such-paint']:
                calls.call('ai','cross.svg','pick',{**request,'under':under},fail=True)
            original=calls.call('ai','cross.svg','pick',dict(points=request['points'],side=160))
            self.assertEqual([v[2] for v in original['rows']],['front','edge','edge',None,None])
            self.assertEqual(src.read_bytes(),CROSS.read_bytes())
            self.assertEqual(list(d.iterdir()),[src])

    def test_overlap_not_a_unique_layer(self):
        with TemporaryDirectory() as folder:
            d=Path(folder);calls=Calls(d,None)
            src=d/'mix.svg';src.write_text(MIXED,encoding='utf8')
            def sample(id_):
                return calls.call('ai','mix.svg','pick',dict(under=id_,points=[[36,34],[92,34]],side=160))
            veil,glass=sample('line')['rows']
            self.assertEqual(veil[1],'mixed-cover')
            self.assertTrue(0<veil[3]<veil[2])
            self.assertEqual(veil[4:],[None]*4)
            self.assertEqual(glass[1],'mixed-backing')
            self.assertIsNone(glass[5])
            self.assertTrue(0<glass[6]<255)
            self.assertEqual(glass[7],[0,0,255])
            thin=sample('veil')['rows'][0]
            self.assertEqual(thin[1],'partial-ink')
            self.assertTrue(0<thin[2]<255)
            model=import_project(src)
            model['source']['svg'].append(['rect',{'width':'120','height':'64','fill':'red'}])
            (d/'anon.json').write_text(compact(model),encoding='utf8')
            unresolved=calls.call('ai','anon.json','pick',dict(under='line',points=[[36,34]],side=160))
            self.assertEqual(unresolved['reason'],'anonymous-paint')
            self.assertEqual(unresolved['rows'][0][1],'unresolved')
            src.write_text(MIXED.replace('</svg>','<style>rect{opacity:.4}</style></svg>'),encoding='utf8')
            refused=sample('line')
            self.assertEqual(refused['reason'],'dynamic-style')
            self.assertTrue(all(row[1]=='unresolved' for row in refused['rows']))


if __name__=='__main__':unittest.main()
