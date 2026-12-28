import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {readSource} from './face-plan.mjs';
import {prepareEdit} from './ai-task.mjs';
import {documentSession} from './model.mjs';
import {materialSamples} from './ai-weights-plan.mjs';
import {at} from './geometry.mjs';
import {transferMap} from './material-transfer.mjs';
import {signedArea} from './keyforms.mjs';

const read=name=>readSource(fileURLToPath(new URL('examples/find-unmatte/'+name,import.meta.url)));
const edit=(model,spec)=>prepareEdit(documentSession(model),spec);
const apply=(model,file)=>edit(model,read(file+'.json')).draft.model;
const art=read('cuff.svg'),turn=apply(art,'turn'),old=apply(turn,'fix'),next=apply(old,'ribbon');
const close=(a,b)=>assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])<1e-9);

test('穿口、V 形带尾和金饰随原骨运动，替换绶带网格可独立撤回',()=>{
  assert.deepEqual(next.animation,old.animation);
  assert.deepEqual(next.rig.bones,old.rig.bones);
  assert.deepEqual(next.rig.skins[0],old.rig.skins[0]);
  const opened=documentSession(JSON.parse(JSON.stringify(next)));
  const sample=(m,ids)=>materialSamples(m,new Set(ids),true);
  const before=sample(turn,['tie.ribbon']),after=sample(opened.model,['arm.cloth','tie.ribbon','tie.gold']);
  const {contacts}=read('ribbon-audit.json');
  const local=({a})=>a.point;
  const seam=contacts.filter(c=>c.b.target==='ribbon').map(local);
  const tips=contacts.filter(c=>c.b.bone==='tie').map(local);
  assert.equal(seam.length,13);assert.equal(tips.length,3);
  const metal=[[209,160],[227,149],[245,160],[245,163],[227,152],[209,163]];
  let minimum=Infinity;
  for(let i=0;i<=36;i++){
    const [arm,tail,gold]=after(i/24,frame=>assert.deepEqual(frame.folded,{}));
    const original=before(i/24)[0].state.matrix;
    const {mesh}=tail.skin,{points,base,root}=tail.state;
    const map=transferMap(mesh,[...seam,...tips]);
    const moved=map.vectors(points).map(p=>at(base,p));
    seam.forEach((p,k)=>close(moved[k],at(arm.state.matrix,at(root,p))));
    tips.forEach((p,k)=>close(moved[k+seam.length],at(original,at(root,p))));
    metal.forEach(p=>close(at(gold.state.matrix,p),at(original,p)));
    for(const face of mesh.triangles){
      const ratio=signedArea(face.map(j=>points[j]))/signedArea(face.map(j=>mesh.vertices[j]));
      minimum=Math.min(minimum,ratio);
    }
  }
  assert.ok(minimum>.58);
  for(const [op,known] of [['undo',old],['redo',next]]){
    opened.dispatch({op});
    for(const field of ['source','rig','animation'])assert.deepEqual(opened.model[field],known[field]);
  }
});

test('全新绑定与逐笔严格回放一致，保留大幅单笔的拒绝路径',()=>{
  const recipe=read('ribbon.json');
  const [{op,...stroke}]=recipe.ops.splice(1,1);
  assert.equal(op,'skin.brush');
  const request=weight=>({weights:{strict:true,fps:24,stroke:{...stroke,mode:'add',weight}}});
  assert.throws(()=>edit(old,{...recipe,...request(1)}),error=>error.at==='weights.stroke'&&/边向量/.test(error.message));
  let current=old;
  // 分四次加权。前两笔合计一半，使浮点归一化后逐点也与单次建模相同。
  for(const weight of [.24,.26,.25,.25]){
    const setup=current===old?recipe:{};
    const {draft,result}=edit(current,{...setup,...request(weight)});
    assert.equal(result.weights.samples,37);
    assert.equal(result.weights.stroke.share,1);
    assert.equal(result.weights.stroke.after.unresolved,0);
    current=draft.model;
  }
  for(const key of ['source','rig','animation'])assert.deepEqual(current[key],next[key]);
});

test('单独调整弯袖下衬和缓停曲线时，不改网格、原键时刻与峰值',()=>{
  const bend=apply(art,'ribbon-bend');
  const patch=edit(bend,{paint:read('ribbon.json').paint}).draft.model;
  assert.deepEqual(patch.rig,bend.rig);
  assert.deepEqual(patch.animation,bend.animation);
  assert.equal(documentSession(patch).index.get('hem')[1].fill,'#001f3652');
  const eased=apply(next,'ribbon-ease');
  assert.deepEqual(eased.source,next.source);
  assert.deepEqual(eased.rig,next.rig);
  const frames=m=>m.animation.propertyTracks.map(row=>row.keys.map(([t,v])=>[t,v]));
  assert.deepEqual(frames(eased),frames(next));
  for(const {keys} of eased.animation.propertyTracks){
    const [[,start,[x,y]],[,a],[,b,[,,u,v]],[,end]]=keys;
    assert.ok(Math.abs((a-start)*y/x-(end-b)*(1-v)/(1-u))<1e-10);
  }
});
