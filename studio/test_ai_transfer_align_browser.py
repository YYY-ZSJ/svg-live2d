"""Verify the moving rim on real SVG faces after a layered artwork revision."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from observe import HERE, browser_for, open_page, sync_playwright


def edit(root, source, request, *outputs):
    cmd = ['node', HERE/'cli.mjs', 'ai', source, 'do', json.dumps(request), '--brief', *outputs]
    return json.loads(subprocess.check_output(cmd, cwd=root, timeout=60))


class CollarTransfer(unittest.TestCase):
    def test_partial_then_patch(self):
        with tempfile.TemporaryDirectory() as folder, sync_playwright() as api, browser_for(api) as browser:
            root = Path(folder)
            subprocess.run(['node', HERE/'examples/split-collar.mjs', root], timeout=20, check=True)
            old = json.loads((root/'old.json').read_bytes())
            compact = [s['mesh']['triangles'] for s in old['rig']['skins']]
            transfer = dict(parts={'neck':'neck', 'stand':'stand'}, forms=False)
            transfer['from'] = 'old.json'
            take = dict(transfer, motion='main', play=True)
            trim = {'from':'trim.svg', 'map':'cinnabar=stand'}
            bad = edit(root, 'draft.json', dict(reimport=trim, transfer=dict(take, allowPartial=True)),
                       '--out', 'broken.json')
            self.assertEqual(bad['transfer']['skipped'], 1)
            good = edit(root, 'draft.json', dict(reimport=trim, transfer=dict(take, alignSeams=True)),
                        '--player', 'direct.html')
            self.assertEqual(good['transfer']['aligned'], {'added':2, 'meshes':2, 'pairs':11})
            patch = edit(root, 'broken.json', dict(transfer=dict(transfer, alignSeams=True)),
                         '--html', 'patch.html')
            self.assertEqual(patch['commands'], 3)
            page = open_page(browser, root/'patch.html', (1380, 860), capture=False, offline=True)
            fixed = page.evaluate(CHECK, compact)
            page.evaluate("studio.dispatch({op:'undo'})")
            broken = json.loads((root/'broken.json').read_bytes())
            self.assertEqual(page.evaluate('studio.snapshot().animation'), broken['animation'])
            before = page.evaluate(CHECK, compact)
            self.assertGreater(before['locked'], 9)
            self.assertLess(fixed['locked'], .001)
            self.assertGreater(fixed['right'], 17)
            self.assertEqual(fixed['folds'], 0)
            page.evaluate("studio.dispatch({op:'redo'})")
            self.assertEqual(fixed, page.evaluate(CHECK, compact))
            player = open_page(browser, root/'direct.html', (1380, 860), capture=False, offline=True)
            playback = player.evaluate(CHECK, compact)
            for k in fixed:
                self.assertAlmostEqual(fixed[k], playback[k], places=5)
            print('collar-dom', before, fixed)


CHECK = """compact=>{
  const {rig}=studio.snapshot(),rule=rig.sharedEdges?.[0];
  const layers=rig.skins.map(({id,mesh},i)=>{
    const indices=(i?rule?.targetEdge:rule?.sourceEdge)??(i?[0,1,2,8]:[27,28,29,35]);
    const selected=[...indices.slice(0,rule?4:3),indices.at(-1)];
    return ()=>{
      const tiles=[...document.querySelectorAll('#drawing use[data-model-object="'+id+'"]')];
      const faces=tiles.length===mesh.triangles.length?mesh.triangles:compact[i];
      if(tiles.length&&tiles.length!==faces.length)throw Error('未找到对应的绘制面 '+id);
      return selected.map(v=>{
        const support=mesh.refinements?.find(r=>r.vertex===v);
        let face=faces.findIndex(t=>t.includes(v));
        if(face<0&&support)face=faces.findIndex(t=>support.from.every(j=>t.includes(j)));
        const el=tiles.length?tiles[face]:document.getElementById(id);
        const m=el.ownerSVGElement.getScreenCTM().inverse().multiply(el.getScreenCTM());
        return new DOMPoint(...mesh.vertices[v]).matrixTransform(m);
      });
    };
  });
  let locked=0,right=0,folds=0;
  for(let i=0;i<=120;i++){
    const {modeling}=studio.seek(i/30),[a,b]=layers.map(read=>read());
    const gaps=a.map((p,j)=>Math.hypot(p.x-b[j].x,p.y-b[j].y));
    right=Math.max(right,gaps.pop());
    locked=Math.max(locked,...gaps);
    for(const {id} of rig.skins)folds+=modeling.folded[id]?.length??0;
  }
  return {locked,right,folds};
}"""
