"""Verify independent bone corrections in both standalone HTML outputs."""
import json
from pathlib import Path
import tempfile
import unittest

from observe import HERE,browser_for,open_page,sync_playwright
from test_ai_dynamics_refresh_browser import edit

FRAMES="""times=>times.map(t=>{
  const m=studio.seek(t).modeling;
  const silk=document.getElementById('silk'),clamp=document.getElementById('clamp');
  const order=!!(silk.compareDocumentPosition(clamp)&Node.DOCUMENT_POSITION_FOLLOWING);
  return {order,tip:m.bones.r3,parent:m.bones.r2,folds:m.folded.silk?.length??0};
})"""


class InstanceExport(unittest.TestCase):
    def test_play_order_and_events(self):
        with tempfile.TemporaryDirectory() as tmp:
            d=Path(tmp)
            base,shared,output=(d/f for f in ('base.json','shared.json','patch.json'))
            prior,studio,player=(d/f for f in ('prior.html','studio.html','player.html'))
            edit(HERE/'examples/ai-ribbon.svgrig.json','ai-ribbon.rig.json','--out',base)
            edit(base,'ai-ribbon.repeat.json','--out',shared,'--player',prior)
            original=shared.read_bytes()
            result=edit(shared,'ai-ribbon.return.json','--out',output,'--html',studio,'--player',player)
            self.assertEqual(shared.read_bytes(),original)
            start,end=result['dynamics']['bake']['refresh']['range']
            before=json.loads(original)['animation']
            saved=json.loads(output.read_bytes())['animation']
            self.assertEqual(before['clips'],saved['clips'][:-1])
            self.assertEqual(before['layers'],saved['layers'][:-1])
            times=sorted(set([start,end,2.38,2.5-1e-8,2.5+1e-8,3.38]+[i/30 for i in range(106)]))
            results=[]
            with sync_playwright() as api,browser_for(api) as browser:
                for path in (prior,studio,player):
                    p=open_page(browser,path,(1230,770),capture=False,offline=True)
                    results.append(p.evaluate(FRAMES,times))
                    if path==studio:
                        self.assertEqual(p.evaluate('studio.snapshot().animation'),saved)
                        p.evaluate("studio.dispatch({op:'undo'})")
                        self.assertEqual(p.evaluate('studio.snapshot().animation'),before)
                        p.evaluate("studio.dispatch({op:'redo'})")
                        self.assertEqual(p.evaluate(FRAMES,times),results[-1])
                    p.close()
            original,editor,actor=results
            self.assertEqual(editor,actor)
            self.assertEqual({row['order'] for row in actor},{True,False})
            changed=0
            for t,a,b in zip(times,original,actor,strict=True):
                self.assertEqual(b['folds'],0)
                self.assertEqual(a['order'],b['order'])
                self.assertEqual(a['parent'],b['parent'])
                if t<=start or t>=end:
                    self.assertEqual(a['tip'],b['tip'])
                elif a['tip']!=b['tip']:
                    changed+=1
            self.assertGreater(changed,0)
            print('ribbon-instance',json.dumps(dict(times=len(times),changed=changed)))
