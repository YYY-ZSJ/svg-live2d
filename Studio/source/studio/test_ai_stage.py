"""Visual hosts receive resolved controls, not document history or a model-provided program."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from playwright.sync_api import Error as BrowserError, sync_playwright
from ai_stage import visual_reader
from PIL import Image
from observe import HERE, browser_for

FIXTURE = """<!doctype html><script>
window.studioProof=async input=>{
  const {width,height,view,region,pose,time,rest,attributes}=input;
  if(input.history||input.source||location.protocol==='file:'||navigator.onLine||
     view[2]!==200||attributes['data-rig']!=='example'||rest.turn!==0)
    throw Error('unexpected stage input');
  if(region[2]!==200||height!==(time===null?504:252))throw Error('wrong region');
  const c=document.createElement('canvas');c.width=width;c.height=height;
  const ctx=c.getContext('2d');
  ctx.fillStyle='white';
  ctx.fillRect(50+Math.round(pose.turn),24,60,48);
  if(time===null)ctx.fillRect(0,0,4,4);
  return c;
};
</script>"""


class ProofStage(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        src = """import {modelingFixture} from './test_modeling_fixture.mjs';
         const m=modelingFixture();m.source.svg[1]['data-rig']='example';
         console.log(JSON.stringify(m));"""
        self.original = subprocess.check_output(['node','--input-type=module','-e',src], cwd=HERE, timeout=30)
        (self.folder/'m.json').write_bytes(self.original)
        (self.folder/'view.html').write_text(FIXTURE, encoding='utf8')

    def run_ai(self, *args, ok=True):
        data = subprocess.run(['node',str(HERE/'cli.mjs'),'ai','m.json',*args],
                              cwd=self.folder, capture_output=True, timeout=120)
        if not ok:
            self.assertNotEqual(data.returncode, 0)
            return data.stderr.decode()
        self.assertEqual(data.returncode, 0, data.stderr.decode()[-440:])
        return json.loads(data.stdout)

    def test_compare_explicit_host_on_two_papers(self):
        job = {'keys':{'params':{'turn':[[0,18],[1.5,-12],[3,0]]}},'times':[0,1.5,3]}
        result = self.run_ai('do',json.dumps(job),'--sheet','delta.png','--matte','both','--stage','view.html','--brief')
        self.assertEqual(result['stage'],'view.html')
        self.assertEqual(result['pixels'],[18*48*2,40*48*2,0])
        self.assertEqual(result['matte'],'both')
        self.assertNotIn('times',result)
        del job['times']
        implicit = self.run_ai('do',json.dumps(job),'--sheet','auto.png','--matte','both','--stage','view.html','--brief')
        self.assertEqual(implicit['times'],[0,1.5,3])
        self.assertEqual(implicit['pixels'],result['pixels'])
        self.assertEqual((self.folder/'m.json').read_bytes(), self.original)
        with Image.open(self.folder/'delta.png') as pic:
            self.assertEqual(pic.size,(3*428+8,4*290+8))

    def test_static_and_six_poses(self):
        default = self.run_ai('see','--sheet','single.png','--stage','view.html')
        self.assertEqual(default['matte'],'dark')
        self.assertEqual(default['alpha'][0]['clear'],840*504-60*48-16)
        args = json.dumps({'times':[0,.4,.8,1.2,1.6,2]})
        self.run_ai('see',args,'--sheet','six.png','--stage','view.html')
        with Image.open(self.folder/'six.png') as pic:
            self.assertEqual(pic.size,(3*428+8,2*290+8))

    def test_stage_and_native_audit(self):
        audit = json.dumps({'from':0,'to':.15,'fps':10})
        reply = self.run_ai('see','{"times":[0,0.1]}','--audit',audit,
                            '--sheet','checked.png','--stage','view.html','--brief')
        self.assertGreaterEqual(reply['audit']['frames'],2)
        self.assertEqual(reply['stage'],'view.html')

    def test_stage_frame_gate_without_contact_sheet(self):
        job = {'keys':{'params':{'turn':[[0,18],[1.5,-12],[3,0]]}}}
        check = {'frames':[0,2],'fps':2/3,'change':{'minPeak':3840}}
        args = ['do',json.dumps(job),'--stage','view.html','--brief','--audit']
        reply = self.run_ai(*args,json.dumps(check))
        self.assertEqual(reply['stage'],'view.html')
        change = reply['audit']['change']
        self.assertEqual((change['checked'],change['peak']['pixels']),(3,3840))
        check['change']['minPeak'] += 1
        failed = json.loads(self.run_ai(*args,json.dumps(check),'--apply',ok=False))
        self.assertEqual(failed['audit']['first'][0]['code'],'change-missing')
        self.assertEqual((self.folder/'m.json').read_bytes(),self.original)

    def test_unresponsive_host_cancels_one_sample(self):
        with sync_playwright() as api, browser_for(api) as browser, patch('ai_stage.FRAME_TIMEOUT_MS',100):
            player = browser.new_page(offline=True)
            player.set_content("""<script>window.studio={
              snapshot:()=>({pose:{},view:[0,0,4,4],source:{svg:['svg',{}]}}),
              seek:()=>({pose:{}})}</script>""")
            stalled = '<script>window.studioProof=()=>new Promise(()=>{})</script>'
            draw = visual_reader(browser,player,stalled,[0,0,4,4],(4,4))
            with self.assertRaisesRegex(BrowserError,'未完成'):
                draw(.5)

    def test_script_failure_names_the_take_and_time_without_trace_or_source(self):
        script = r"""<script>window.studioProof=({width,height,time,pose})=>{
          if(time===.5 && pose.turn===-12)throw Error("缺少绘片 C:/private/layout.js\nwindow.secret=1");
          return Object.assign(document.createElement("canvas"),{width,height});
        }</script>"""
        (self.folder/'bad.html').write_text(script, encoding='utf8')
        edit = json.dumps(dict(keys=dict(params=dict(turn=[[.5,-12]]))))
        audit = json.dumps(dict(frames=[1,1],fps=2,change=dict(maxPixels=0)))
        error = self.run_ai('do',edit,'--stage','bad.html','--audit',audit,'--apply',ok=False)
        self.assertEqual(json.loads(error)['error'], '校样生成失败。修订版第 0.5 秒，缺少绘片')
        self.assertEqual((self.folder/'m.json').read_bytes(), self.original)

    def test_stage_errors_block_output_and_apply(self):
        (self.folder/'bad.html').write_text('<script>window.studioProof=()=>document.createElement("canvas")</script>',encoding='utf8')
        error = self.run_ai('do','{"values":{"turn":3}}','--stage','bad.html','--sheet','bad.png','--apply',ok=False)
        self.assertIn('canvas', error)
        self.assertIn('原版静态姿态', error)
        self.assertEqual((self.folder/'m.json').read_bytes(), self.original)
        self.assertFalse((self.folder/'bad.png').exists())
        self.assertIn('--stage', self.run_ai('do','{}','--stage','view.html',ok=False))
        self.assertIn('--stage', self.run_ai('see','--stage','missing.html','--sheet','no.png',ok=False))


if __name__=='__main__':
    unittest.main()
