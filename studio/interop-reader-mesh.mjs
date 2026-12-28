// Run only with an explicitly supplied local official Spine 4.2 reader.
import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {importedMesh,importedLinks} from './test_interop_mesh_fixture.mjs';
import {importedOffsets} from './test_interop_offset_fixture.mjs';
import {exportFormat} from './interop.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {externalOrder,subdivide,nativeMesh,readMesh,spineMesh} from './interop-reader-refine.mjs';
import {refinePositions} from './skin-refinement.mjs';

const core=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nspine;',{console,performance});
const linked=process.argv.includes('--links');
const detached=linked&&process.argv.includes('--detach');
const mixed=process.argv.includes('--mixed');
const retouch=mixed||process.argv.includes('--retouch');
if(linked&&retouch)throw Error('主轴修形样本请单独使用 --retouch 或 --mixed');
const sparse=process.argv[3]==='--offsets';
if(sparse&&process.argv.length!==6)throw Error('--offsets 需要修改后角色工程和导出的 Spine JSON');
const {model:project,data,session}=sparse?importedOffsets():linked?importedLinks():importedMesh(retouch?'swing':false);
if(detached)for(const {id} of [...project.rig.meshLinks])session.dispatch({op:'meshLink.detach',id});
const overlay=process.argv.includes('--overlay');
const refine=overlay||process.argv.includes('--refine');
function reader(input,name,skin){
  return spineMesh(core,readMesh(core,input),name,skin,project.interop['spine-4.2'].origin);
}
function compare(edited){
  const model=sparse&&edited?JSON.parse(fs.readFileSync(process.argv[4],'utf8')):structuredClone(project);
  if(refine)subdivide(model,overlay);
  const direct=sparse&&edited?JSON.parse(fs.readFileSync(process.argv[5],'utf8')):exportFormat(model,'spine-4.2').data;
  const roundtrip=mixed&&edited?exportMixedSpine(model,{bake:{deforms:['blue'],tolerance:.00015}}).data:direct;
  if(mixed){
    assert.deepEqual(roundtrip.animations.swing.events,direct.animations.swing.events);
    assert.deepEqual(roundtrip.animations.swing.events.map(({time,name,int})=>({time,name,int})),data.animations.swing.events);
  }
  const report={linked,detached,edited,comparisons:0,points:0,maxVsStudio:0,maxVsOriginal:0,skinDifference:{}};
  if(sparse)report.maxUnselected=0;
  for(const clip of model.animation.clips){
    if(mixed&&clip.id==='retouch1')continue;
    for(const [j,s] of data.skins.entries()){
      const link=linked&&j?model.rig.meshLinks[j-1]:null;
      const skin=link?model.rig.skins.find(s=>s.id===link.source):model.rig.skins[j];
      const from=reader(data,clip.label,s.name),to=reader(roundtrip,clip.label,s.name);
      const owner=(retouch||sparse)&&clip.label===model.interop['spine-4.2'].master?model.animation:clip;
      const native=nativeMesh(model,owner,skin,link?.ownDeform?link.id:null);
      const order=externalOrder(skin.mesh)??skin.mesh.vertices.map((_,i)=>i);
      const plain=mixed?reader(direct,clip.label,s.name):null;
      const fps=mixed?960:120;
      for(let i=0;i<=fps;i++){
        const t=i/fps,original=from(t),output=to(t),sample=native(t);
        const expanded=refinePositions(skin.mesh,Array.from({length:original.length/2},(_,i)=>original.slice(i*2,i*2+2)));
        const input=order.flatMap(i=>expanded[i]),actual=order.flatMap(i=>sample[i]);
        assert.equal(input.length,actual.length);assert.equal(actual.length,output.length);
        report.points+=order.length;
        if(plain)for(const [k,v] of plain(t).entries())report.unbaked=Math.max(report.unbaked??0,Math.abs(v-actual[k]));
        for(const [k,v] of output.entries()){
          if(Math.abs(v-actual[k])>report.maxVsStudio){
            report.maxVsStudio=Math.abs(v-actual[k]);
            report.peak={name:clip.label,skin:s.name,t,k,studio:actual[k],official:v};
          }
          const diff=Math.abs(v-input[k]);
          if(sparse&&(s.name!=='default'||clip.label!=='ripple'||![3,4].includes(Math.floor(k/2))))
            report.maxUnselected=Math.max(report.maxUnselected,diff);
          report.skinDifference[s.name]=Math.max(report.skinDifference[s.name]??0,diff);
          report.maxVsOriginal=Math.max(report.maxVsOriginal,diff);
        }
        report.comparisons++;
      }
    }
  }
  console.log(JSON.stringify(report));
  assert.ok(report.maxVsStudio<.001);
  assert.ok(edited?report.maxVsOriginal>1:report.maxVsOriginal<.001);
  if(sparse)assert.ok(report.maxUnselected<.001);
  if(retouch)assert.ok(report.skinDifference.special<.001);
  if(mixed&&edited)assert.ok(report.unbaked>1);
  if(linked&&edited){
    if(detached)assert.ok(report.skinDifference.jade<.001);
    else assert.ok(Math.abs(report.skinDifference.default-report.skinDifference.jade)<.001);
    assert.ok(report.skinDifference.special>1);
  }
}
compare(false);
if(retouch){
  const {prepareEdit}=await import('./ai-task.mjs');
  const {weightsHelp}=await import('./ai-weights.mjs');
  const deform={id:'blue',at:.4,pick:[120,62],move:[3,-2],radius:32,bone:'arm'};
  const edit=mixed?{weights:{from:.2,to:.65,deform}}:weightsHelp.deform;
  session.dispatch(prepareEdit(session,edit).command);
}else if(!sparse){
  const clip=project.animation.clips[0],row=clip.propertyTracks[0],value=structuredClone(row.keys[1][1]);
  value[2][2].arm[1]+=2.75;
  const changes=[
    {op:'skin.weight',id:row.target,bone:'arm',vertex:2,weight:.75},
    {op:'property-key',clip:clip.id,id:row.id,time:.4,value,curve:'linear'}
  ];
  if(linked){
    const gold=clip.propertyTracks[1],offset=structuredClone(gold.keys[1][1]);
    offset[1][0]+=2;
    changes.push({op:'property-key',clip:clip.id,id:gold.id,time:.4,value:offset,curve:'linear'});
  }
  session.dispatch({op:'batch',commands:changes});
}
compare(true);
