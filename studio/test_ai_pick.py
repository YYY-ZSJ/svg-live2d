"""检查 AI 短入口沿用实际 SVG 可见覆盖，保存判断时对照修订和指纹。"""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from test_source_samples import REST_ART, REST_POINTS, PAINT_CASE, PAINT_POINTS
from verify_cli_cost import Calls, compact, read


class MaterialPoints(unittest.TestCase):
    def test_rest_alpha_and_local_marking(self):
        with TemporaryDirectory() as folder:
            d=Path(folder)
            calls=Calls(d,None)
            (d/'base.svg').write_text(REST_ART,encoding='utf8')
            (d/'brief').mkdir()
            argv=['base.svg','pick',dict(points=REST_POINTS,side=128,detail=True),'--report','brief/look.json']
            checked=calls.call('ai',*argv)
            a,b,c,e,f=checked['rows']
            self.assertEqual(a[1:5],['paint-observed','paper',255,[255,255,255]])
            self.assertGreater(a[-1],0)
            self.assertEqual([b[1],c[1]],['unresolved-paint']*2)
            self.assertEqual(e[1:5],['source-empty',None,0,[255,255,255]])
            self.assertEqual(f[1:4],['outside-view',None,None])
            self.assertEqual([v['id'] for v in checked['layers']],['paper'])
            self.assertNotIn('runs',compact(checked))
            table=calls.call('ai','base.svg','pick',dict(points=REST_POINTS,side=128,detail='table'))['layers']
            self.assertEqual(dict(zip(table['cols'],table['rows'][0])),checked['layers'][0])
            calls.call('ai',*argv,fail=True)
            def submit(items,source='base.svg',*opts,fail=False):
                request={'marks':{'report':'look.json','items':items}}
                (d/'brief/task.json').write_text(compact(request),encoding='utf8')
                return calls.call('ai',source,'do','brief/task.json',*opts,fail=fail)
            label=[0,'accessory','方形纸片在叠色之外']
            reject=submit([label,[1,'clothing','交界']],'base.svg','--out','bad.json',fail=True)
            self.assertEqual(reject['at'],'marks.items[1]')
            self.assertFalse((d/'bad.json').exists())
            submit([label],'base.svg','--out','marked.json')
            model=read(d/'marked.json')
            mark=model['structure']['paintWitnesses'][0]
            self.assertEqual(mark['target'],'paper')
            self.assertTrue(mark['note'].startswith('AI · '))
            self.assertEqual(mark['supportPixels'],a[-1])
            bad=submit([label],'marked.json','--apply',fail=True)
            self.assertIn('修订',bad['error'])
            self.assertEqual(model,read(d/'marked.json'))
            calls.call('undo','marked.json')
            self.assertFalse(read(d/'marked.json').get('structure',{}).get('paintWitnesses'))
            calls.call('redo','marked.json')
            self.assertEqual(model['structure'],read(d/'marked.json')['structure'])
            self.assertEqual(REST_ART,(d/'base.svg').read_text(encoding='utf8'))

    def test_dominant_color_and_multi_point_mark(self):
        with TemporaryDirectory() as folder:
            d=Path(folder)
            calls=Calls(d,None)
            (d/'line.svg').write_text(PAINT_CASE,encoding='utf8')
            sample=calls.call('ai','line.svg','pick',dict(points=PAINT_POINTS,side=128),'--report','ink.json')
            self.assertEqual([v[2] for v in sample['rows']],['base',None,'line'])
            task={'marks':{'report':'ink.json','items':[[0,'background','贯穿底色'],[2,'accessory','下方渐变笔触']]}}
            calls.call('ai','line.svg','do',task,'--out','new.json')
            model=read(d/'new.json')
            self.assertEqual([r['target'] for r in model['structure']['paintWitnesses']],['base','line'])
            self.assertEqual(model['history']['cursor'],1)
            self.assertEqual(calls.call('ai','line.svg','do',{'marks':{'report':'ink.json','items':[[0,'hair','a'],[0,'hair','b']]}},fail=True)['at'],'marks.items[1]')
