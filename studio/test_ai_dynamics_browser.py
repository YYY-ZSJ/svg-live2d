"""Compare a baked final layer with the original simulated joints in Studio."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from observe import HERE,browser_for,open_page,sync_playwright


class AiDynamics(unittest.TestCase):
    def test_three_segments(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            root=Path(tmp)
            source=HERE/'examples'/'ai-ribbon.svgrig.json'
            self.compare(browser,source,root/'ribbon.html',curved=False)
            source=root/'rail.svgrig.json'
            js="import {curvedRibbon} from './ai-ribbon.fixture.mjs';console.log(JSON.stringify(curvedRibbon().model))"
            source.write_bytes(subprocess.check_output(['node','--input-type=module','-e',js],cwd=HERE,timeout=20))
            self.compare(browser,source,root/'rail.html',curved=True)

    def compare(self,browser,source,editor,curved):
        recipe=HERE/'examples'/'ai-ribbon.rig.json'
        cmd=['node',HERE/'cli.mjs','ai',source,'do',recipe,'--brief','--html',editor]
        result=json.loads(subprocess.check_output(cmd,cwd=HERE,timeout=60))
        self.assertLessEqual(result['dynamics']['bake']['maxError'],.1)
        page=open_page(browser,editor,(1380,860),False)
        stats=page.evaluate("""async curved=>{
            const ids=['r1','r2','r3'],length=36;
            let maxError=0,folds=0,peakRelativeX=0;
            const frames=()=>{
                const times=Array.from({length:361},(_,i)=>i/240);
                if(curved)times.push(.7552083333333333);
                return times.sort((a,b)=>a-b).map(time=>{
                    const {modeling:m}=studio.seek(time);
                    folds+=m.folded.silk?.length??0;
                    const tip=m.bones.r3;
                    peakRelativeX=Math.max(peakRelativeX,Math.abs(tip[4]+length*tip[0]-m.bones.carrier[4]));
                    return ids.map(id=>m.bones[id]);
                });
            };
            const baked=frames();
            await studio.dispatch({op:'motion-layer',id:'take-sway',enabled:false});
            const original=frames();
            for(let i=0;i<baked.length;i++)for(let j=0;j<3;j++){
                const d=original[i][j].map((v,n)=>v-baked[i][j][n]);
                for(const [x,y] of [[0,0],[length,0],[0,length]])
                    maxError=Math.max(maxError,Math.hypot(d[0]*x+d[2]*y+d[4],d[1]*x+d[3]*y+d[5]));
            }
            return {maxError,folds,peakRelativeX};
        }""",curved)
        page.close()
        self.assertLessEqual(stats['maxError'],.1)
        self.assertGreater(stats['peakRelativeX'],1)
        self.assertEqual(stats['folds'],0)
        print(editor.stem,json.dumps(stats))


if __name__=='__main__':
    unittest.main()
