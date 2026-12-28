"""Reopen an editable silk panel and measure the shared gem in SVG coordinates."""
import math
from pathlib import Path
import subprocess
import tempfile
import unittest

from observe import HERE, browser_for, open_page, pack, sync_playwright


class MaterialBake(unittest.TestCase):
    def test_moving_interior(self):
        with tempfile.TemporaryDirectory() as folder, sync_playwright() as api, browser_for(api) as browser:
            source, editor = (Path(folder)/f for f in ('silk.json', 'silk.html'))
            js = "import {weightedSilk} from './examples/weighted-silk.mjs'; console.log(JSON.stringify(weightedSilk(true)))"
            source.write_bytes(subprocess.check_output(['node', '--input-type=module', '-e', js], cwd=HERE, timeout=20))
            pack(source, editor, 'editor')
            page = open_page(browser, editor, (1380, 860), capture=False, offline=True)
            times = [i/240 for i in range(241)]
            for t in (.444771, .444772, .444774):
                times.extend((math.nextafter(t, 0), t, math.nextafter(t, 1)))
            result = page.evaluate(CHECK, sorted(times))
            self.assertGreater(result['before'], 4)
            self.assertLess(result['before'], 5)
            self.assertLess(result['after'], .1)
            self.assertLess(result['split'], 1e-4)
            self.assertGreater(result['tiles'], 240)
            self.assertEqual(result['folds'], 0)
            print('silk-dom', result)


CHECK = """async times=>{
  const rest=document.getElementById('gem'),point=new DOMPoint(rest.cx.baseVal.value,rest.cy.baseVal.value);
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  let split=0,folds=0,tiles=0;
  function sample(t){
    const {modeling}=studio.seek(t);
    folds+=modeling.folded.silk?.length??0;
    const faces=[...document.querySelectorAll('#drawing use[data-model-object="silk"]')];
    // Applying a batch remounts the drawing. Read the current SVG for each run.
    const project=el=>point.matrixTransform(el.ownerSVGElement.getScreenCTM().inverse().multiply(el.getScreenCTM()));
    if(!faces.length)return [project(document.getElementById('gem'))];
    if(faces.length===4)tiles++;
    const points=faces.map(project);
    for(const p of points)split=Math.max(split,distance(p,points[0]));
    return points;
  }
  const original=times.map(sample);
  async function compare(marks){
    await studio.ai.apply({dynamics:{bones:'handle',bake:{id:'press',layer:true,marks}}});
    let peak=0;
    for(const [i,t] of times.entries()){
      const a=original[i],b=sample(t);
      for(let j=0;j<Math.max(a.length,b.length);j++)
        peak=Math.max(peak,distance(a[j]??a[0],b[j]??b[0]));
    }
    return peak;
  }
  const before=await compare();
  await studio.dispatch({op:'undo'});
  tiles=0;
  const after=await compare(['silk']);
  return {before,after,split,folds,tiles};
}"""
