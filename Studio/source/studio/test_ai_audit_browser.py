"""The same draft is diagnosed and proofed before allowing a write."""
import hashlib
import io
import json
import math
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from PIL import Image

from ai_proof import diagnosis, make_sheet, preview_times
from observe import HERE, browser_for, open_page, pack, sync_playwright
from test_export_display import export_bytes


class Summary(unittest.TestCase):
    def test_issues_at_boundary_and_peak(self):
        issue = dict(code='contact-gap', id='hinge')
        report = dict(passed=False, summary=[dict(issue, firstTime=0, peakTime=.5)],
                      frames=[dict(time=i/4, issues=[dict(issue, reason='detail')]) for i in range(5)])
        self.assertEqual(preview_times(report,[0]), [0,.25,.5,.75])
        detail = diagnosis(report)
        self.assertEqual(detail['first'][0]['reason'],'detail')
        self.assertEqual(detail['findings'],5)
        clean = dict(passed=True,summary=[],frames=[dict(time=0,issues=[])])
        self.assertEqual(preview_times(clean,[None]),[0])
        self.assertEqual(preview_times(clean,[.5]),[.5])


    def test_runtime_failure_cannot_recycle_or_score_an_old_frame(self):
        def draw(page, region, time, transparent=False):
            self.assertFalse(transparent)
            if page=='new' and time==.5:
                self.fail('不应再次渲染已失败的帧')
            return Image.new('RGB',(120,120), 'black' if page=='old' else 'white')

        with tempfile.TemporaryDirectory() as folder, patch('ai_proof.open_page',side_effect=['old','new']), \
                patch('ai_proof.capture',side_effect=draw):
            result = make_sheet(None, Path(folder), [0,.5,1], [0,0,1,1], failed={.5})
            self.assertEqual(result['failedTimes'],[.5])
            self.assertEqual(result['changedPixels'],[14400,None,14400])
            self.assertEqual(result['peakAt'],0)
            self.assertTrue((Path(folder)/'sheet.png').is_file())


class Gate(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.file = self.folder/'arm.json'
        self.original = (HERE/'examples/ai-arm.svgrig.json').read_bytes()
        self.file.write_bytes(self.original)
        self.task = {'rig':[{'id':'forearm','root':[20,40],'targets':['hand']}],
                     'cues':[{'at':.5,'in':.5,'out':.5,'bones':{'forearm':{'angle':30}}}]}
        self.audit = {'fps':8,'contacts':[{'id':'touch','a':{'target':'hand','point':[0,0]},
                                          'b':{'world':[130,45]}}]}

    def call(self,*args,code=0):
        cmd = [a if isinstance(a,str) else json.dumps(a) for a in args]
        r = subprocess.run(['node', str(HERE/'cli.mjs'), 'ai', 'arm.json', *cmd], cwd=self.folder,
                           capture_output=True)
        self.assertEqual(r.returncode,code,(r.stderr+r.stdout)[:550].decode('utf-8',errors='replace'))
        self.assertFalse(r.stdout if code else r.stderr)
        return json.loads(r.stderr if code else r.stdout)

    def test_failed_audit_saves_only_requested_evidence(self):
        result = self.call('do',self.task,'--audit',self.audit,'--apply','--html','stale.html',
                           '--player','stale-player.html','--commands','bad-ops.json','--sheet','bad.png',
                           '--report','bad.json','--brief',code=2)
        self.assertFalse(result['ok'])
        first = result['audit']['first'][0]
        self.assertEqual((first['id'],first['code'],first['peakTime']),('touch','contact-gap',.5))
        self.assertAlmostEqual(first['peakError'],2*math.hypot(110,5)*math.sin(math.pi/12),places=3)
        self.assertIn(.5,result['times'])
        self.assertIn(.375,result['times'])
        self.assertIn(.625,result['times'])
        self.assertEqual(self.file.read_bytes(),self.original)
        self.assertEqual({p.name for p in self.folder.iterdir()},{'arm.json','bad.json','bad.png'})
        report = json.loads((self.folder/'bad.json').read_bytes())
        self.assertEqual(len(report['details']['frames']),result['audit']['frames'])
        self.assertFalse(report['details']['passed'])
        issue = subprocess.check_output(['node',str(HERE/'cli.mjs'),'ai','bad.json','issues',
                                         '{"id":"touch","at":"peak"}'],cwd=self.folder)
        peak = json.loads(issue)
        self.assertEqual(peak['time'],.5)
        self.assertAlmostEqual(peak['contact']['error'],first['peakError'])
        self.assertEqual(peak['items'][0]['code'],'contact-gap')

    def test_read_only_and_explicit_contact(self):
        checked = self.call('see','--audit',self.audit)
        self.assertTrue(checked['audit']['passed'])
        self.assertEqual([self.file],list(self.folder.iterdir()))
        # A hand can move while staying on the same point of its assigned bone.
        self.audit['contacts'][0]['b']={'bone':'forearm','point':[110,5]}
        saved = self.call('do',self.task,'--audit',self.audit,'--out','result.json','--brief')
        self.assertTrue(saved['audit']['passed'])
        self.assertEqual(saved['mode'],'saved')
        self.assertEqual(self.file.read_bytes(),self.original)
        self.assertTrue((self.folder/'result.json').exists())

    def test_local_pixel_gate_rejects_no_effect_and_spill_before_apply(self):
        check = dict(frames=[0,4],fps=4,change=dict(only=[1,3],minPeak=25,pixels=[240,140]))
        unchanged = self.call('do',dict(rig=self.task['rig']),'--audit',check,'--apply',
                              '--player','stale.html','--report','no-change.json',code=2)
        self.assertEqual(unchanged['audit']['first'][0]['code'],'change-missing')
        self.assertFalse((self.folder/'stale.html').exists())
        self.assertEqual(self.file.read_bytes(),self.original)
        check['change']['only'] = [2,2]
        spill = self.call('do',self.task,'--audit',check,'--apply',code=2)
        self.assertEqual(spill['audit']['first'][0]['code'],'change-spill')
        self.assertEqual(self.file.read_bytes(),self.original)
        check['change']['only'] = [1,3]
        result = self.call('do',self.task,'--audit',check,'--out','saved.json','--brief')
        info = result['audit']['change']
        self.assertEqual((info['checked'],info['outside']['pixels']),(5,0))
        repeat = self.call('see','--audit',check,'--compare','saved.json','--report','saved-compare.json')
        self.assertEqual(repeat['audit']['change'],info)
        same = dict(frames=[1,1],fps=29.97,change=dict(maxPixels=0))
        self.assertTrue(self.call('see','--audit',same,'--compare','arm.json')['audit']['passed'])
        self.assertIn('--compare',self.call('see','--audit',same,code=1)['error'])

    def test_paint_outside_the_crop_cannot_satisfy_minimum_change(self):
        model = json.loads(self.original)
        model['source']['svg'].append(['rect', dict(id='mark', x='80', y='80', width='10', height='6', fill='red')])
        model['view'] = [20,90,160,20]
        self.file.write_text(json.dumps(model), encoding='utf8')
        original = self.file.read_bytes()
        task = dict(paint=[dict(id='mark',attrs=dict(fill='blue'))])
        check = dict(frames=[0,0],fps=30,change=dict(minPeak=1))
        natural = self.call('do',task,'--audit',check,'--sheet','normal.png','--brief')
        self.assertGreater(natural['pixels'][0], 0)
        self.assertEqual(natural['pixels'], [natural['audit']['change']['peak']['pixels']])
        task['region'] = model['view']
        blocked = self.call('do',task,'--audit',check,'--apply','--sheet','outside.png',code=2)
        self.assertEqual(blocked['audit']['first'][0]['code'], 'change-missing')
        self.assertEqual(blocked['audit']['change']['peak']['pixels'], 0)
        self.assertEqual(blocked['changedPixels'], [0])
        self.assertEqual(self.file.read_bytes(), original)
        task['region'] = [20,80,160,20]
        inside = self.call('do',task,'--audit',check,'--sheet','inside.png','--matte','both','--brief')
        peak = inside['audit']['change']['peak']
        self.assertGreater(peak['pixels'], 0)
        self.assertEqual(inside['pixels'], [peak['pixels']])

    def test_replay_and_visibility_use_the_same_camera_as_export(self):
        model = json.loads(self.original)
        model['view'] = [20,90,160,20]
        model['source']['svg'].append(['rect',dict(id='mark',x='80',y='80',width='10',height='6',fill='red')])
        self.file.write_text(json.dumps(model),encoding='utf8')
        html = self.folder/'player.html'
        pack(self.file,html)
        with sync_playwright() as api, browser_for(api) as browser:
            page = open_page(browser,html,(520,350),False,offline=True)
            for crop in [False,True]:
                options = dict(width=420,height=120)
                if crop:
                    options['view'] = model['view']
                data = export_bytes(page,dict(options,time=0,rasterizer='canvas'))
                rgba = Image.open(io.BytesIO(data)).convert('RGBA').tobytes()
                reading = page.evaluate('''async opts=>{
                  const spec={schema:1,commands:[],times:[0],views:[{id:'test',...opts}],
                    audit:{watch:{ids:['mark'],minPixels:1}}};
                  const report=await studio.auditMotion(spec);
                  const replay=(await studio.replay(spec)).report.views[0];
                  return [report.passed,report.watch.items[0].pixels,replay.frames[0].rgbaSha256];
                }''', options)
                passed, visible, digest = reading
                self.assertEqual(passed, not crop)
                self.assertEqual(visible>0, not crop)
                self.assertEqual(digest, hashlib.sha256(rgba).hexdigest())

    def test_saved_report_tracks_the_actual_mesh_method_without_inflating_the_receipt(self):
        self.file.write_bytes((HERE/'examples/ai-ribbon.svgrig.json').read_bytes())
        task = {'sculpt':{'target':'silk','grid':[6,12],'forms':{'bend':[[93,94,43,58,12,-2]]}},
                'cues':[{'at':.75,'in':.75,'out':.75,'values':{'bend':1}}]}
        result = self.call('do',task,'--audit',{'fps':8},'--report','draw.json','--brief')
        self.assertTrue(result['audit']['passed'])
        self.assertNotIn('rendering',result['audit'])
        report = json.loads((self.folder/'draw.json').read_bytes())['details']
        runs = report['rendering']['silk']
        self.assertLess(len(runs),len(report['frames']))
        self.assertEqual(runs[0]['draw']['method'],'source-affine')
        self.assertEqual(sum(r['to']-r['from']+1 for r in runs),len(report['frames']))
        receipt = subprocess.check_output(['node',str(HERE/'cli.mjs'),'ai','draw.json','issues',
                                           '{"kind":"rendering","id":"silk","at":0.75}'],cwd=self.folder)
        item = json.loads(receipt)['items'][0]
        self.assertEqual((item['triangles'],item['method']),(144,'bezier-paths'))

    def test_supports_sample_off_grid_boundaries_and_ignore_lift(self):
        anchor = {'target':'hand','point':[0,0]}
        contacts = [{'id':'toe','a':anchor,'b':{'maxY':45}},
                    {'id':'heel','a':anchor,'b':{'hold':[[0,.16],[.76,1]]}}]
        task = {'rig':self.task['rig'],'keys':{'times':[0,.16,.4,.5,.76,1],
                'bones':{'forearm':{'dx':[0,0,10,20,30,30],'dy':[0,0,-4,-12,0,0]}}}}
        for report,wrong in [('bad.json',True),('good.json',False)]:
            motion = task['keys']['bones']['forearm']
            motion['dy'][3] = 3 if wrong else -12
            motion['dx'][-1] = 31 if wrong else 30
            result = self.call('do',task,'--audit',{'fps':4,'contacts':contacts},
                               '--report',report,'--out','done.json','--brief',code=2 if wrong else 0)
            self.assertEqual(result['audit']['passed'],not wrong)
            first = {r['code']:r['peakError'] for r in result['audit']['first']}
            self.assertEqual(first,{'contact-bound':3,'contact-slide':1} if wrong else {})
            self.assertEqual((self.folder/'done.json').exists(),not wrong)
        rows = json.loads((self.folder/'good.json').read_bytes())['details']['frames']
        self.assertEqual([f['time'] for f in rows if len(f['contacts'])==2],[0,.16,.76,1])
        self.assertEqual(self.file.read_bytes(),self.original)

    def test_unknown_check_is_not_silently_ignored(self):
        self.call('do',self.task,'--audit',{'framesPerSecond':30},'--apply',code=1)
        self.assertEqual([self.file],list(self.folder.iterdir()))
