"""Use the file CLI and the actual offline editor to verify local-space rig probes."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from observe import HERE,browser_for,open_page,sync_playwright

BASE=HERE/'examples'/'ai-arm.svgrig.json'
RIG=HERE/'examples'/'ai-arm.rig.json'


def invoke(request,*flags,fail=False):
    run=subprocess.run(['node',HERE/'cli.mjs','ai',BASE,'do',request,*flags],capture_output=True,timeout=60)
    if run.returncode!=(1 if fail else 0):
        raise AssertionError((run.stdout+run.stderr)[:550])
    return json.loads(run.stderr if fail else run.stdout)


def compare(page):
    return page.evaluate("""()=>{
        let peak=0,unresolved=0,folded=0,prevented=0,correction=0;
        const frames=[];
        for(let i=0;i<=240;i++){
            const {modeling:m}=studio.seek(i/240);
            const r=m.meshes.sleeve.guard;
            peak=Math.max(peak,m.ik['arm.ik'].final.error);
            correction=Math.max(correction,r.maxDisplacement);
            unresolved+=r.unresolved.length;
            folded+=m.folded.sleeve?.length??0;
            if(i%4===0)prevented+=r.before;
            frames.push([...m.ik['arm.ik'].final.tip,r.maxDisplacement]);
        }
        return {peak,unresolved,folded,prevented,correction,frames};
    }""")


class AiRig(unittest.TestCase):
    def test_roundtrip(self):
        original=BASE.read_bytes()
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            root=Path(tmp)
            for extreme in [False,True]:
                config=json.loads(RIG.read_bytes())
                if extreme:
                    config['rig']['ik'][1]=[.5,35,50]
                config['rig']['strict']=True
                name='fold' if extreme else 'normal'
                request=root/(name+'.request.json')
                request.write_text(json.dumps(config),encoding='utf8')
                pre=invoke(request)
                self.assertEqual(pre['mode'],'preview')
                dest=root/(name+'.svgrig.json')
                html=root/(name+'.html')
                save=invoke(request,'--out',dest,'--html',html)
                self.assertEqual(pre['rig'],save['rig'])
                self.assertEqual(json.loads(dest.read_bytes())['history']['cursor'],1)
                page=open_page(browser,html,(1380,860),False)
                actual=compare(page)
                self.assertLess(actual['peak'],1e-7)
                self.assertEqual((actual['unresolved'],actual['folded']),(0,0))
                self.assertEqual(pre['rig']['check']['samples'],61)
                self.assertEqual(actual['prevented'],pre['rig']['check']['prevented'])
                self.assertAlmostEqual(max(row[2] for row in actual['frames'][::4]),pre['rig']['check']['correction'],places=6)
                if extreme:
                    self.assertGreater(actual['prevented'],0)
                page.locator('#undo').click()
                page.wait_for_function("!(studio.snapshot().rig.bones?.length)")
                page.locator('#redo').click()
                page.wait_for_function("studio.snapshot().rig.bones?.length===2")
                again=compare(page)
                for key in ['unresolved','folded','prevented']:
                    self.assertEqual(actual[key],again[key])
                delta=max(abs(x-y) for a,b in zip(actual['frames'],again['frames']) for x,y in zip(a,b))
                self.assertLess(delta,1e-9)
                page.close()
            self.assertEqual(BASE.read_bytes(),original)

    def test_reject_before_save(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest=Path(tmp)/'avoid.json'
            config=json.loads(RIG.read_bytes())
            config['rig']['strict']=True
            config['ops']=[{'op':'property-key','id':'arm.ik.targetX','time':.5,'value':175}]
            result=invoke(json.dumps(config,separators=(',',':')),'--out',dest,fail=True)
            self.assertEqual(result['at'],'rig.ik')
            self.assertIn('末端最大偏差',result['error'])
            self.assertFalse(dest.exists())


if __name__=='__main__':
    unittest.main()
