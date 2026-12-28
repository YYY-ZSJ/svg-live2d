"""Compare compact material edits against DOM playback after saving and reopening."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from observe import HERE,browser_for,open_page,pack,sync_playwright

BUILD="""import {elbowFixture} from './test_elbow_fixture.mjs';
import {seamFixture} from './test_modeling_seam_fixture.mjs';
import {curvedRibbon} from './ai-ribbon.fixture.mjs';
import {weightsHelp} from './ai-weights.mjs';
const rail=curvedRibbon();
rail.request.weights={stroke:{id:'silk',bone:'r3',mode:'smooth',path:[[-1,60],[3,76]],radius:12}};
console.log(JSON.stringify([
  {model:elbowFixture(),request:weightsHelp.examples[0]},
  {model:seamFixture(),request:weightsHelp.examples[1]},rail
]));"""

CHECK="""({name,duration})=>{
    let folds=0,minimum=Infinity,unresolved=0,maxGap=0;
    for(let i=0;i<=Math.round(duration*60);i++){
        const m=studio.seek(i/60).modeling;
        for(const [id,row] of Object.entries(m.meshes)){
            folds+=m.folded[id]?.length??0;
            if(!row.guard)continue;
            unresolved+=row.guard.unresolved.length;
            if(i%2===0)minimum=Math.min(minimum,row.guard.minimumBefore);
        }
        if(name==='seam')maxGap=Math.max(maxGap,m.sharedEdges.waist.finalGapPx);
    }
    if(name==='seam')for(let i=-20;i<=20;i++){
        const {meshes}=studio.preview({swing:i/20},{inspectGeometry:true}).modeling;
        const a=meshes.bodice.surfaceMap.svg,b=meshes.skirt.surfaceMap.svg;
        for(let j=0;j<7;j++)maxGap=Math.max(maxGap,Math.hypot(a[14+j][0]-b[j][0],a[14+j][1]-b[j][1]));
    }
    return {folds,minimum:Number.isFinite(minimum)?minimum:null,unresolved,maxGap};
}"""


class AIWeights(unittest.TestCase):
    def test_edit_reopen(self):
        fixtures=json.loads(subprocess.check_output(['node','--input-type=module','-e',BUILD],cwd=HERE,timeout=20))
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            root=Path(tmp)
            for name,entry in zip(['sleeve','seam','rail'],fixtures,strict=True):
                with self.subTest(name=name):
                    self.check_case(root,browser,name,entry)

    def check_case(self,root,browser,name,entry):
        source=root/(name+'.json')
        source.write_text(json.dumps(entry['model']),encoding='utf8')
        request=entry['request']
        cmd=['node',HERE/'cli.mjs','ai',source,'do','-','--brief']
        saved=root/(name+'.out.json')
        editor=root/(name+'.editor.html')
        if name!='rail':
            strict={'weights':{**request['weights'],'strict':True}}
            error=subprocess.run([*cmd,'--out',saved],cwd=HERE,capture_output=True,
                                 input=json.dumps(strict).encode(),timeout=60)
            self.assertEqual(error.returncode,1)
            self.assertIn('hint',json.loads(error.stderr))
            self.assertFalse(saved.exists())
        receipt=json.loads(subprocess.check_output([*cmd,'--out',saved,'--html',editor],cwd=HERE,
                                                   input=json.dumps(request).encode(),timeout=60))
        report=receipt['weights']
        args={'name':name,'duration':entry['model']['animation']['duration']}
        page=open_page(browser,editor,(1336,820),False)
        actual=page.evaluate(CHECK,args)
        self.assertEqual(actual['folds'],0)
        self.assertEqual(actual['unresolved'],0)
        self.assertLess(actual['maxGap'],5e-5)
        if name=='sleeve':
            self.assertAlmostEqual(actual['minimum'],report['stroke']['verified']['minimum'],places=5)
        if name=='rail':
            self.assertGreater(report['final']['samples'],report['samples'])
            self.assertEqual(report['final']['folds'],0)
        old=page.evaluate('studio.snapshot().rig')
        page.locator('#undo').click()
        self.assertNotEqual(page.evaluate('studio.snapshot().rig'),old)
        page.locator('#redo').click()
        self.assertEqual(page.evaluate('studio.snapshot().rig'),old)
        page.close()
        player=root/(name+'.player.html')
        pack(saved,player)
        page=open_page(browser,player,(1210,798),False)
        replay=page.evaluate(CHECK,args)
        page.close()
        self.assertEqual(replay['folds'],0)
        self.assertEqual(replay['unresolved'],0)
        self.assertLess(replay['maxGap'],5e-5)
        if actual['minimum'] is not None:
            self.assertAlmostEqual(actual['minimum'],replay['minimum'],places=5)
        print(name,json.dumps({'editor':actual,'player':replay}))


if __name__=='__main__':
    unittest.main()
