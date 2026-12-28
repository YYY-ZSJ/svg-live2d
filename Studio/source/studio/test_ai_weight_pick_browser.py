"""在实际 SVG 表面复算覆盖、锁和权重，核对编辑页的试算和提交。"""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
import unittest

from observe import browser_for, open_page, pack, sync_playwright


CHECK = """async () => {
    const api=studio.ai,pick=[56,48],at=1,bone='upper',radius=12;
    const hits=api.weights({pick,at}),[id,...also]=hits.items.map(r=>r.id);
    const query={id,pick,at,bone,radius},original=api.weights(query);
    const path=[[82,49],[46,66]],weights={
        lock:{...query,locked:true,also},
        stroke:{id,also,at,bone,path,radius:14,weight:.11}
    };
    const old=studio.snapshot().rig.skins;
    const f=studio.seek(at),mesh=studio.preview(f.pose,{time:at,animation:true,inspectGeometry:true}).modeling.meshes;
    const trial=api.preview({weights},at),preview=api.weights(query,true);
    const pending=api.weights(query);
    api.discard();
    const result=await api.apply({weights});
    const updated=studio.snapshot().rig.skins,committed=api.weights(query);
    const [a,b]=path,dx=b[0]-a[0],dy=b[1]-a[1],den=dx*dx+dy*dy;
    const upper=row=>(row.upper??0)/Object.values(row).reduce((n,w)=>n+w,0);
    let peak=0,badLocks=0,changes=0,tested=0,solo=0,naivePeak=0;
    for(const entry of hits.items){
        const source=old.find(s=>s.id===entry.id),current=updated.find(s=>s.id===entry.id);
        const map=mesh[source.target].surfaceMap;
        for(const [i,[x,y]] of map.svg.entries()){
            const locked=source.weightLocks.upper.includes(i)||Math.hypot(x-pick[0],y-pick[1])<radius;
            if(current.weightLocks.upper.includes(i)!==locked)badLocks++;
            const t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/den));
            const dist=Math.hypot(a[0]+t*dx-x,a[1]+t*dy-y);
            const coverage=locked||source.foldGuard.pins.includes(i)?0:Math.max(0,1-dist/14);
            const before=upper(source.vertexWeights[i]),actual=upper(current.vertexWeights[i]);
            const painted=before+(.11-before)*coverage*result.weights.stroke.share;
            naivePeak=Math.max(naivePeak,Math.abs(painted-actual));
            // Lowering the only positive share has no recipient. The stroke
            // must neither invent another influence nor leave a partial sum.
            const recipient=Object.entries(source.vertexWeights[i]).some(([id,v])=>id!=='upper'&&v>0);
            if(!recipient&&coverage>0){
                solo++;
                if(actual!==before)throw Error('unexpected transfer at '+entry.id+' '+i);
            }
            const expected=recipient?painted:before;
            peak=Math.max(peak,Math.abs(expected-actual));tested++;
            if(Math.abs(before-actual)>1e-10)changes++;
        }
    }
    return {tested,changes,peak,badLocks,solo,naivePeak,layers:hits.total,original,pending,preview,committed,
        changed:result.weights.stroke.count,trial:trial.weights.lock.vertices};
}"""


class PosedWeights(unittest.TestCase):
    def test_probe_lock_paint(self):
        with TemporaryDirectory() as folder, sync_playwright() as api, browser_for(api) as browser:
            root = Path(folder)
            source, editor = root / 'sleeve.json', root / 'sheet.html'
            setup = ("import {elbowLesson} from './example-elbow.mjs';"
                     "import {writeFileSync} from 'node:fs';"
                     "writeFileSync(process.argv[1],JSON.stringify(elbowLesson()),{flag:'wx'})")
            subprocess.run(['node', '--input-type=module', '-e', setup, source], cwd=Path(__file__).parent,
                           check=True, timeout=20)
            pack(source, editor, 'editor')
            page = open_page(browser, editor, (1350, 846), False)
            data = page.evaluate(CHECK)
            self.assertEqual(data['layers'], 3)
            self.assertEqual(data['original'], data['pending'])
            self.assertEqual(data['preview'], data['committed'])
            self.assertEqual(data['committed']['bone']['locked'], 6)
            self.assertEqual(data['trial'], 18)
            self.assertEqual(data['tested'], 165)
            self.assertEqual(data['changes'], 63)
            self.assertEqual(data['changed'], data['changes'])
            self.assertEqual(data['badLocks'], 0)
            self.assertEqual(data['solo'], 9)
            self.assertLess(data['peak'], 1e-7)
            current = page.evaluate('studio.snapshot().rig')
            page.locator('#undo').click()
            self.assertEqual(page.evaluate('studio.snapshot().rig'), json.loads(source.read_bytes())['rig'])
            page.locator('#redo').click()
            self.assertEqual(page.evaluate('studio.snapshot().rig'), current)
            print('cover', {key: data[key] for key in ['tested', 'changes', 'peak', 'badLocks', 'solo', 'naivePeak']})
            page.close()


if __name__ == '__main__':
    unittest.main()
