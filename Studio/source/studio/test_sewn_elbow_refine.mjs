import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {at} from './geometry.mjs';
import {documentSession} from './model.mjs';
import {materialSamples} from './ai-weights-plan.mjs';
import {prepareEdit} from './ai-task.mjs';
import {locateMaterial} from './material-transfer.mjs';
import {interpolate} from './skin-refinement.mjs';
import {seamFixture,seamRule} from './test_modeling_seam_fixture.mjs';

const distance=([x,y],[a,b])=>Math.hypot(x-a,y-b);
const read=name=>JSON.parse(readFileSync(new URL('./examples/sewn-elbow/'+name+'.json',import.meta.url)));

test('跨拓扑 · 迁移后每一个材料点都应落在原胶合面内同一位置，包括邻域和原始顶点',()=>{
  const s=documentSession(read('start.svgrig'));
  for(const name of ['answer','repair'])s.dispatch(prepareEdit(s,read(name)).command);
  const before=structuredClone(s.model);
  s.dispatch(prepareEdit(s,read('migrate')).command);
  const after=s.model,ids=new Set(['upper','fore']);
  const a=materialSamples(before,ids),b=materialSamples(after,ids);
  const references=after.rig.skins.slice(0,2).map((skin,i)=>
    skin.mesh.vertices.map(p=>locateMaterial(before.rig.skins[i].mesh,p)));
  const peak=[0,0];
  for(let i=0;i<=120;i++){
    const old=a(i/30),next=b(i/30);
    for(const [j,rows] of references.entries()){
      const base=old[j].state,moved=next[j].state;
      for(const [index,{from,weights}] of rows.entries()){
        const target=at(base.base,interpolate(base.points,from,weights));
        const actual=at(moved.base,moved.points[index]);
        peak[j]=Math.max(peak[j],distance(target,actual));
      }
    }
  }
  assert.ok(peak.every(n=>n<1e-7),String(peak));
  console.log({checks:121*references.flat().length,peak});
});

test('跨拓扑 · 轻回描不擦除弯肘权重和加密后的双向接缝主导权',()=>{
  const s=documentSession(read('start.svgrig'));
  const trace=(a,b,back)=>({path:back?[a,b,a]:[a,b],pressures:back?[1,.4,.1]:[1,.4],radius:12});
  const trial=spec=>prepareEdit(s,{weights:{strict:true,...spec}}).draft.model.rig;
  s.dispatch(prepareEdit(s,read('answer')).command);
  const stroke=back=>trial({stroke:{id:'fore',bone:'shoulder',weight:.12,...trace([5,-18],[52,24],back)}})
    .skins.find(r=>r.id==='fore').vertexWeights;
  const rows=stroke(false);
  assert.ok(rows[19].shoulder>.09);
  assert.deepEqual(stroke(true),rows);
  s.dispatch(prepareEdit(s,read('migrate')).command);
  const seam=back=>trial({seam:{id:'joint',maxGap:.001,brush:{
    side:'target',field:'priority',value:1,...trace([-4,-23],[3,22],back)}}}).sharedEdges[0].targetWeights;
  const priorities=seam(false);
  assert.equal(priorities.length,13);
  assert.deepEqual(seam(true),priorities);
});

function sample(model,id,rule){
  const s=documentSession(structuredClone(model));
  if(rule)s.dispatch({op:'seam.set',value:rule});
  return materialSamples(s.model,new Set([id]))(.8).find(row=>row.skin.id===id).state.points;
}

for(const [mode,side] of [['follow','target'],['both','target'],['both','source']]){
  test('接缝细分 · '+mode+' '+side+' 独立的周围涂权及解除从属必须生效',()=>{
    const s=documentSession(seamFixture()),id=seamRule[side],triangle=side==='source'?12:0;
    s.dispatch({op:'skin.topology',id,action:'splitFace',triangle});
    const {mesh}=s.model.rig.skins.find(skin=>skin.id===id);
    const {vertex,from,weights}=mesh.refinements.at(-1);
    const rule={...seamRule,mode};
    const free=sample(s.model,id),linked=sample(s.model,id,rule);
    assert.ok(distance(linked[vertex],interpolate(linked,from,weights))<1e-8);
    assert.ok(distance(linked[vertex],free[vertex])>.1);
    const explicit=mesh.vertices.map(()=>1);
    const inherited=sample(s.model,id,{...rule,[side+'Influence']:explicit});
    assert.deepEqual(inherited,linked);
    const influence=mesh.vertices.map((_,i)=>i===vertex?0:1);
    const painted=sample(s.model,id,{...rule,[side+'Influence']:influence});
    assert.ok(distance(painted[vertex],free[vertex])<1e-8);
    s.dispatch({op:'skin.topology',id,action:'release',vertex});
    const released=sample(s.model,id,rule);
    assert.ok(distance(released[vertex],free[vertex])>.1);
    assert.ok(distance(released[vertex],linked[vertex])>1e-4);
  });
}
