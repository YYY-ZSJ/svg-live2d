"""Run the file workflow from another directory and compare actual editor/player poses."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from observe import HERE,browser_for,open_page,pack,sync_playwright

SOURCE="""()=>Array.from({length:121},(_,i)=>{
    const p=studio.seek(i/120).modeling.bones;
    return [...p.arm.slice(0,4),...p.wrist.slice(0,2),p.hip[5]];
})"""

COMPARE="""rows=>{
    let maxError=0,folds=0,clearance=Infinity;
    for(const [i,[a,b,c,d,w,h,hip]] of rows.entries()){
        const m=studio.seek(i/120).modeling;
        const expected=[231-62*a+c-99*w,167+hip-182+62*b-d+99*h];
        const q=m.bones.handle,x=q[4]+99*q[0],y=q[5]+99*q[1];
        maxError=Math.max(maxError,Math.hypot(x-expected[0],y-expected[1]));
        clearance=Math.min(clearance,x-24,y-24,360-x-24,280-y-24);
        folds+=m.folded.mitt?.length??0;
    }
    return {maxError,folds,clearance};
}"""


def invoke(root,request,*opts,fail=False):
    work=root/'other'
    work.mkdir(exist_ok=True)
    run=subprocess.run(['node',HERE/'cli.mjs','ai',root/'courier.json','do',request,'--brief',*opts],
                       cwd=work,capture_output=True,timeout=60)
    if run.returncode!=(1 if fail else 0):
        raise AssertionError((run.stdout+run.stderr)[:480])
    return json.loads(run.stderr if fail else run.stdout)


class AITransfer(unittest.TestCase):
    def test_same_motion_new_controls(self):
        with tempfile.TemporaryDirectory() as temp,sync_playwright() as api,browser_for(api) as browser:
            root=Path(temp)
            setup="import {practice} from './examples/ai-transfer-demo.mjs';practice(process.argv[1])"
            subprocess.run(['node','--input-type=module','-e',setup,root],cwd=HERE,check=True,timeout=20)
            request=root/'take.json'
            source=root/'guard.json'
            original=source.read_bytes()
            target=root/'courier.json'
            before=target.read_bytes()
            draft=json.loads(request.read_bytes())
            del draft['transfer']['attachments']
            unknown=root/'miss.json'
            unknown.write_text(json.dumps(draft),encoding='utf8')
            saved=root/'actual.json'
            error=invoke(root,unknown,'--out',saved,fail=True)
            self.assertEqual(error['at'],'transfer.attachments.blade')
            self.assertIn('compass',error['hint'])
            self.assertFalse(saved.exists())
            editor=root/'courier.html'
            saved_result=invoke(root,request,'--out',saved,'--html',editor)
            self.assertEqual(saved_result['transfer']['firstBinding']['points'],[24,45])
            self.assertEqual(saved_result['commands'],8)
            self.assertEqual(source.read_bytes(),original)
            self.assertEqual(target.read_bytes(),before)
            old=root/'guard.html'
            pack(source,old)
            page=open_page(browser,old,(1180,802),False)
            data=page.evaluate(SOURCE)
            page.close()
            player=root/'again.html'
            pack(saved,player)
            for file in [editor,player]:
                page=open_page(browser,file,(1310,798),False)
                proof=page.evaluate(COMPARE,data)
                self.assertLess(proof['maxError'],1e-8)
                self.assertGreater(proof['clearance'],10)
                self.assertEqual(proof['folds'],0)
                if file==editor:
                    state=page.evaluate('studio.snapshot().rig')
                    page.locator('#undo').click()
                    self.assertEqual(page.evaluate('studio.snapshot().rig'),json.loads(before)['rig'])
                    page.locator('#redo').click()
                    self.assertEqual(page.evaluate('studio.snapshot().rig'),state)
                    self.assertEqual(page.evaluate(COMPARE,data),proof)
                print(file.stem,json.dumps(proof))
                page.close()


if __name__=='__main__':
    unittest.main()
