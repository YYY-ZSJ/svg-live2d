"""Compare projected material locations in the saved editor and player."""
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest

from observe import HERE,browser_for,open_page,pack,sync_playwright


CASES="""import {importedMesh} from './test_interop_mesh_fixture.mjs';
import {grip} from './example-grip.mjs';
import {elbowLesson} from './example-elbow.mjs';
import {weightsHelp} from './ai-weights.mjs';
import {flipArm} from './test_projection_scene.mjs';
import {documentSession} from './model.mjs';
const mirror=flipArm();
documentSession(mirror).dispatch({op:'constraint.set',
    value:{id:'aim',type:'ik',bones:['upper','lower'],target:[95,70],mix:1}});
const sleeve={id:'sleeve',at:1.6,pick:[182,149],move:[-5,2],radius:22,key:'power-up'};
const cloth={id:'sleeve',at:1,pick:[56,48],radius:17,move:[3,-2],also:['lining','trim']};
const folds={id:'sleeve',at:1.5,material:[65,2],radius:29,move:[2,1]};
console.log(JSON.stringify([
    ['band',importedMesh('swing').model,weightsHelp.deform],
    ['grip',grip(),{weights:{deform:sleeve}}],
    ['cloth',elbowLesson(),{weights:{from:.8,to:1.2,deform:cloth}}],
    ['mirror',mirror,{weights:{from:1.3,to:1.7,deform:folds}}]
]));"""

# Recompute the posed location directly from the rendered material triangle.
POINT="""({id,at,material:[x,y]})=>{
    const state=studio.seek(at);
    const mesh=studio.preview(state.pose,{time:at,animation:true,inspectGeometry:true}).modeling.meshes[id];
    const {source,triangles,svg}=mesh.surfaceMap;
    for(const row of triangles){
        const [[a,b],[c,d],[e,f]]=row.map(i=>source[i]);
        const det=(c-a)*(f-b)-(d-b)*(e-a);
        const u=((x-a)*(f-b)-(y-b)*(e-a))/det;
        const v=((c-a)*(y-b)-(d-b)*(x-a))/det;
        if(u < -1e-8||v < -1e-8||u+v>1+1e-8)continue;
        const [p,q,r]=row.map(i=>svg[i]);
        return [0,1].map(i=>(1-u-v)*p[i]+u*q[i]+v*r[i]);
    }
    throw Error('missing material triangle');
}"""

CHECK="""({id,at,material,duration})=>{
    let folds=0,unresolved=0,count=0;
    const point=(%s),trace=[];
    for(let i=0;i<=Math.round(duration*60);i++){
        const frame=studio.seek(i/60).modeling;
        folds+=frame.folded[id]?.length??0;
        unresolved+=frame.meshes[id]?.guard?.unresolved.length??0;
        if(!frame.meshes[id].projection?.edgeOn)trace.push(...point({id,at:i/60,material}));
        count++;
    }
    return {folds,unresolved,count,trace,p:point({id,at,material})};
}""" % POINT


class DeformViews(unittest.TestCase):
    def test_direct_slider_projected(self):
        inputs=json.loads(subprocess.check_output(['node','--input-type=module','-e',CASES],cwd=HERE,timeout=20))
        with TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            for name,model,request in inputs:
                with self.subTest(name=name):
                    self.check_case(Path(tmp),browser,name,model,request)

    def check_case(self,root,browser,name,model,request):
        source=root/(name+'.json')
        source.write_text(json.dumps(model),encoding='utf8')
        editor=root/(name+'.editor.html')
        pack(source,editor,'editor')
        page=open_page(browser,editor,(1340,820),False)
        d=request['weights']['deform']
        query={k:d[k] for k in ['id','at','material','pick'] if k in d}
        before=page.evaluate('q=>studio.ai.weights(q)',query)
        point={**query,'material':before['material'],'duration':model['animation']['duration']}
        start=page.evaluate(POINT,point)
        prior=page.evaluate('studio.snapshot().animation')
        trial=page.evaluate('r=>studio.ai.preview(r,r.weights.deform.at)',request)
        page.evaluate('studio.ai.discard()')
        self.assertEqual(page.evaluate('studio.snapshot().animation'),prior)
        commit=page.evaluate('r=>studio.ai.apply(r)',request)
        self.assertEqual(trial['weights'],commit['weights'])
        checked=page.evaluate(CHECK,point)
        self.assertEqual(checked['folds'],0)
        self.assertEqual(checked['unresolved'],0)
        moved=[b-a for a,b in zip(start,checked['p'],strict=True)]
        peak=max(abs(a-b) for a,b in zip(moved,d['move'],strict=True))
        self.assertLess(peak,1e-4)
        def check_aligned(view,expected):
            for other in d.get('also',[]):
                anchor=view.evaluate(POINT,{**point,'id':other})
                self.assertLess(max(abs(a-b) for a,b in zip(expected,anchor,strict=True)),1e-9)
        check_aligned(page,checked['p'])
        edited=page.evaluate('studio.snapshot()')
        self.assertEqual(edited['rig'],model['rig'])
        self.assertNotEqual(edited['animation'],prior)
        page.locator('#undo').click()
        self.assertEqual(page.evaluate('studio.snapshot().animation'),prior)
        page.locator('#redo').click()
        self.assertEqual(page.evaluate('studio.snapshot().animation'),edited['animation'])
        page.close()
        saved=root/(name+'.edited.json')
        saved.write_text(json.dumps(edited),encoding='utf8')
        player=root/(name+'.player.html')
        pack(saved,player)
        page=open_page(browser,player,(1230,738),False)
        replay=page.evaluate(CHECK,point)
        check_aligned(page,replay['p'])
        page.close()
        # Viewport transforms round differently at the two SVG sizes.
        trace=checked.pop('trace')+checked.pop('p')
        player_trace=replay.pop('trace')+replay.pop('p')
        self.assertEqual(checked,replay)
        delta=max(abs(a-b) for a,b in zip(trace,player_trace,strict=True))
        self.assertLess(delta,1e-9)
        print(name,json.dumps({**checked,'locations':len(trace)//2-1,'moved':moved,'peak':peak,'delta':delta}))


if __name__=='__main__':
    unittest.main()
