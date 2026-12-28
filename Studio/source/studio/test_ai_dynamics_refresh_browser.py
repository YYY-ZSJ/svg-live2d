"""Open a saved local rebake in the standalone editor and release one joint."""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from observe import HERE,browser_for,open_page,sync_playwright


def edit(source,recipe,*options):
    cmd=['node',HERE/'cli.mjs','ai',source,'do',HERE/'examples'/recipe,'--brief',*options]
    return json.loads(subprocess.check_output(cmd,cwd=HERE,timeout=60))


class RefreshInStudio(unittest.TestCase):
    def test_saved_ribbon(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            base,output,editor=(root/f for f in ('ribbon.json','wind.json','wind.html'))
            edit(HERE/'examples'/'ai-ribbon.svgrig.json','ai-ribbon.rig.json','--out',base)
            prior=base.read_bytes()
            recipe='ai-ribbon.gust.json'
            preview=edit(base,recipe)
            result=edit(base,recipe,'--out',output,'--html',editor)
            self.assertEqual(base.read_bytes(),prior)
            self.assertEqual(preview['dynamics'],result['dynamics'])
            saved=json.loads(output.read_bytes())
            before=json.loads(prior)
            for field in ('rig','source','pose'):
                self.assertEqual(saved[field],before[field])
            bake=result['dynamics']['bake']
            self.assertGreater(bake['refresh']['beforeError'],8)
            self.assertLessEqual(bake['maxError'],.1)
            with sync_playwright() as api,browser_for(api) as browser:
                page=open_page(browser,editor,(1280,840),False)
                page.context.set_offline(True)
                self.assertEqual(page.evaluate('studio.snapshot().animation'),saved['animation'])
                stats=page.evaluate(CHECK,bake)
                self.assertEqual(page.evaluate('studio.snapshot().animation'),before['animation'])
                page.evaluate("studio.dispatch({op:'redo'})")
                self.assertEqual(page.evaluate('studio.snapshot().animation'),saved['animation'])
                page.evaluate("studio.dispatch({op:'undo'})")
                request=json.loads((HERE/'examples'/recipe).read_bytes())
                trial=page.evaluate('r=>studio.ai.preview(r,.79)',request)
                self.assertLessEqual(trial['dynamics']['bake']['maxError'],.1)
                self.assertEqual(page.evaluate('studio.snapshot().animation'),before['animation'])
                page.evaluate('studio.ai.discard()')
                local=page.evaluate('r=>studio.ai.apply(r)',request)
                self.assertEqual(local['dynamics'],trial['dynamics'])
                current=page.evaluate('studio.snapshot().animation')
                stats['maxKeyDifference']=self.compare_recomputed(current,saved['animation'])
                self.assertGreater(stats['movement'],8)
                self.assertLessEqual(stats['peak'],.1)
                self.assertLess(stats['outside'],1e-8)
                self.assertEqual(stats['folds'],0)
                print('ribbon-refresh',json.dumps(stats))

    def compare_recomputed(self,actual,expected):
        # Recomputing trigonometric transforms in two JS engines can differ
        # by roundoff. Only the six refreshed channels may vary.
        def channels(animation):
            rows=animation['clips'][0]['propertyTracks']
            keys=next(r for r in rows if r['id']=='final-r3')['keys']
            return [key.pop(1) for key in keys]
        actual,expected=deepcopy(actual),deepcopy(expected)
        live,baked=channels(actual),channels(expected)
        self.assertEqual(actual,expected)
        delta=max(abs(x-y) for a,b in zip(live,baked,strict=True) for x,y in zip(a,b,strict=True))
        self.assertLess(delta,1e-10)
        return delta


CHECK="""async ({from,to,refresh})=>{
  const [left,right]=refresh.range;
  const times=[...new Set([left,right,from,to,refresh.beforeWorst.time,
    ...Array.from({length:361},(_,i)=>i/240)])].sort((a,b)=>a-b);
  let folds=0;
  const frames=()=>times.map(t=>{
    const model=studio.seek(t).modeling;
    folds+=model.folded.silk?.length??0;
    return model.bones.r3;
  });
  const fixed=frames();
  await studio.dispatch({op:'property-remove',clip:'sway',id:'final-r3'});
  const moving=frames();
  await studio.dispatch({op:'undo'});
  await studio.dispatch({op:'undo'});
  const prior=frames();
  function distance(a,b){
    const [x,y,u,v,dx,dy]=a.map((n,i)=>n-b[i]);
    return Math.max(Math.hypot(dx,dy),Math.hypot(dx+36*x,dy+36*y),Math.hypot(dx+36*u,dy+36*v));
  }
  let movement=0,peak=0,outside=0;
  times.forEach((t,i)=>{
    if(from<=t&&t<=to)peak=Math.max(peak,distance(fixed[i],moving[i]));
    if(t<=left||t>=right)outside=Math.max(outside,distance(fixed[i],prior[i]));
    movement=Math.max(movement,distance(fixed[i],prior[i]));
  });
  return {times:times.length,peak,movement,outside,folds};
}"""
