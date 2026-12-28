"""从真实 CLI 将钟楼握把与踏板支撑存入编辑器，重放核对接触与交接。"""
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest

from observe import HERE, browser_for, open_page, pack, sync_playwright


def run_ai(folder, project, operation, request, *flags):
    cmd = ['node', HERE / 'cli.mjs', 'ai', project, operation, request, *flags]
    result = subprocess.run(cmd, cwd=folder, capture_output=True, timeout=80)
    if result.returncode:
        raise AssertionError((result.stdout + result.stderr)[:720])
    return json.loads(result.stdout)


# Use the actual wrist and lever matrices, independently of the pin's own error.
PROBE = """step=>{
    const [start,a,b,end,hz]=step?[.25,.375,.875,1,240]:[.5,.75,3.25,3.5,120];
    const at=(m,x,y)=>[m[4]+x*m[0]+y*m[2],m[5]+x*m[1]+y*m[3]];
    let peak=0,mix=0,holds=0,report=0;
    function sample(t){
        const model=studio.seek(t).modeling,pin=model.contacts['pin-1'];
        const {front,wrist,lever}=model.bones;
        const [x,y]=step?at(front,0,64):at(wrist,72,0);
        const [u,v]=step?[162,252]:at(lever,8,-3);
        const gap=Math.hypot(x-u,y-v);
        if(t>=a&&t<=b){
            peak=Math.max(peak,gap);holds++;
            mix=Math.max(mix,Math.abs(pin.weight-1));
        }
        if(t<=start||t>=end)mix=Math.max(mix,Math.abs(pin.weight));
        report=Math.max(report,Math.abs(gap-pin.error));
        return pin.weight;
    }
    for(let i=0;i<=480;i++)sample(i/hz);
    const half=[sample((start+a)/2),sample((end+b)/2)];
    return {peak,mix,holds,report,half};
}"""


class AIContactWorkflow(unittest.TestCase):
    def project(self, root, browser, name, query, edit):
        step = name == 'step'
        project = name + '.json'
        before = (root / project).read_bytes()
        initial = run_ai(root, project, 'contact', query + '.json')
        self.assertGreater(initial['peak'], 8)
        editor = root / (name + '.html')
        saved = name + '-saved.json'
        receipt = run_ai(root, project, 'do', edit + '.json', '--brief', '--html', editor, '--out', saved)
        self.assertEqual(receipt['commands'], 2)
        self.assertEqual(receipt['contact']['before'], initial['peak'])
        self.assertEqual((root / project).read_bytes(), before)
        check = json.dumps(dict(pin=receipt['contact']['id'], fps=240 if step else 120))
        reopened = run_ai(root, saved, 'contact', check)
        self.assertLess(reopened['peak'], 1e-8)
        self.assertEqual(initial['range'], reopened['range'])
        player = root / (name + '-player.html')
        pack(root / saved, player)
        for file in (editor, player):
            page = open_page(browser, file, (1310, 820), False)
            proof = page.evaluate(PROBE, step)
            self.assertLess(proof['peak'], 1e-8)
            self.assertLess(proof['mix'], 1e-8)
            self.assertLess(proof['report'], 1e-8)
            self.assertEqual(proof['holds'], 121 if step else 301)
            for weight in proof['half']:
                self.assertAlmostEqual(weight, .5)
            if file == editor:
                page.locator('#undo').click()
                original = json.loads(before)
                for key in ('rig', 'animation'):
                    self.assertEqual(page.evaluate('key=>studio.snapshot()[key]', key), original[key])
                page.locator('#redo').click()
                self.assertEqual(page.evaluate(PROBE, step), proof)
            print(file.stem, json.dumps(proof))
            page.close()

    def test_step_and_dial(self):
        with TemporaryDirectory() as folder, sync_playwright() as api, browser_for(api) as browser:
            root = Path(folder)
            code = "import {practiceContact} from './examples/ai-contact-demo.mjs';practiceContact(process.argv[1])"
            subprocess.run(['node', '--input-type=module', '-e', code, root], cwd=HERE, check=True, timeout=20)
            self.project(root, browser, 'step', 'heel', 'plant')
            self.project(root, browser, 'dial', 'hand', 'hold')


if __name__ == '__main__':
    unittest.main()
