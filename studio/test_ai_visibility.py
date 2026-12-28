"""Test the actual Studio renderer, including save refusal and a local repair."""
import json
import math
from pathlib import Path
import tempfile
import unittest

from ai_proof import preview_times
from verify_cli_cost import Calls, HERE, read


class Watch(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.file = self.folder/'eye.json'
        self.model = read(HERE/'examples/ai-arm.svgrig.json')
        self.model['source']['svg'][2:] = [
            ['rect', {'width':'180', 'height':'120', 'fill':'black'}],
            ['rect', {'id':'eye', 'x':'40', 'y':'30', 'width':'20', 'height':'10',
                      'style':'fill:white;opacity:1!important'}],
            ['rect', {'id':'rod', 'x':'60', 'y':'30', 'width':'20', 'height':'10', 'fill':'red'}],
            ['rect', {'id':'same', 'x':'110', 'y':'30', 'width':'20', 'height':'10', 'fill':'black'}]
        ]
        self.original = json.dumps(self.model).encode()
        self.file.write_bytes(self.original)
        self.call = Calls(self.folder,None).call
        self.audit = {'fps':4,'watch':{'ids':['eye'],'front':'rod','maxLoss':.25,'minPixels':100}}
        self.task = {'rig':[{'id':'bar','root':[60,30],'targets':['rod']}],
                     'keys':{'times':[0,.5,1],'bones':{'bar':{'dx':[0,-20,0]}}}}

    def test_front_crossing_repair_and_reopen(self):
        bad = self.call('ai','eye.json','do',self.task,'--audit',self.audit,'--apply',
                        '--sheet','bad.png','--report','bad.json','--brief',fail=True)
        self.assertFalse(bad['audit']['passed'])
        self.assertEqual(bad['times'],[0,.25,.5,.75])
        self.assertEqual({p.name for p in self.folder.iterdir()},{'eye.json','bad.json','bad.png'})
        rows = read(self.folder/'bad.json')['details']['frames']
        self.assertEqual([f['watch'][0]['pixels'] for f in rows],[200,100,0,100,200])
        self.assertEqual([f['watch'][0]['loss'] for f in rows],[0,.5,1,.5,0])
        r = self.call('ai','bad.json','issues',{'kind':'watch','id':'eye','at':'peak'})
        self.assertEqual((r['time'],r['items'][0]['box']),(.5,[40,30,20,10]))
        # Shift only the rod's middle key. The same picture must pass on disk.
        self.task['keys']['bones']['bar']['dy'] = [0,-24,0]
        good = self.call('ai','eye.json','do',self.task,'--audit',self.audit,'--brief','--out','fixed.json')
        self.assertTrue(good['audit']['passed'])
        check = self.call('ai','fixed.json','see','--audit',self.audit,'--brief')
        self.assertEqual(good['audit'],check['audit'])
        self.assertEqual(check['audit']['watch']['items'],[{'id':'eye','time':0,'pixels':200,'loss':0}])
        self.assertEqual(self.file.read_bytes(),self.original)

    def test_partial_alpha_and_no_reference(self):
        self.model['source']['svg'][4][1].update(x='40',opacity='.5')
        self.file.write_text(json.dumps(self.model),encoding='utf8')
        watch = {'ids':['eye','same'],'front':'rod','pixels':[360,240]}
        audit = {'fps':2,'watch':watch}
        trial = self.call('ai','eye.json','see','--audit',audit,'--report','trial.json','--brief')
        self.assertTrue(trial['audit']['passed'])
        eye, same = trial['audit']['watch']['items']
        self.assertEqual(eye['pixels'],800)
        self.assertAlmostEqual(eye['loss'],.5,delta=.01)
        self.assertEqual((same['unmeasured'],same['pixels']),(3,0))
        self.assertIsNone(read(self.folder/'trial.json')['details']['frames'][0]['watch'][1]['loss'])
        watch.update(maxLoss=1)
        refused = self.call('ai','eye.json','do',self.task,'--audit',audit,'--out','out.json',fail=True)
        self.assertEqual(refused['audit']['first'][0]['code'],'visibility-unmeasurable')
        self.assertFalse((self.folder/'out.json').exists())
        audit['watch'] = {'ids':['eye'],'minPixels':201}
        result = self.call('ai','eye.json','see','--audit',audit)
        self.assertEqual(result['audit']['first'][0]['code'],'low-visibility')
        self.assertNotIn('loss',result['audit']['watch']['items'][0])

    def test_mesh_and_its_inner_paint_match_at_the_same_clock(self):
        ribbon = read(HERE/'examples/ai-ribbon.svgrig.json')
        silk = next(n for n in ribbon['source']['svg'][2:] if n[1]['id']=='silk')
        silk[3][1]['id'] = 'band'
        self.file.write_text(json.dumps(ribbon),encoding='utf8')
        task = {'sculpt':{'target':'silk','grid':[6,12],'forms':{'bend':[[93,94,43,58,12,-2]]}},
                'cues':[{'at':.75,'in':.75,'out':.75,'values':{'bend':1}}]}
        options = ['ai','eye.json','do',task,'--brief','--audit']
        self.call(*options,{'fps':4},'--report','reference.json')
        watch = {'ids':['silk','band'],'minPixels':5}
        self.call(*options,{'fps':4,'watch':watch},'--report','observed.json')
        reference, observed = (read(self.folder/name)['details'] for name in ['reference.json','observed.json'])
        self.assertEqual(reference['rendering'],observed['rendering'])
        for row in observed['frames']:
            whole, inner = row.pop('watch')
            self.assertGreater(whole['pixels'],inner['pixels'])
            self.assertGreater(inner['pixels'],5)
        self.assertEqual(reference['frames'],observed['frames'])

    def test_adjacent_samples_and_hard_cut(self):
        adjacent = math.nextafter(.5,1)
        frames = [dict(time=t,watch=[{'loss':1}],issues=[]) for t in [0,.25,.5,adjacent,.75,1]]
        report = dict(passed=False,frames=frames,summary=[dict(firstTime=.5,peakTime=.5)])
        self.assertEqual(preview_times(report,[None]),[.25,.5,.75])
        frames[3]['watch'][0]['loss'] = 0
        self.assertEqual(preview_times(report,[None]),[.25,.5,adjacent])