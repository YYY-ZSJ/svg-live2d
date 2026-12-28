import test from 'node:test';
import assert from 'node:assert/strict';
import {at,mul,rad,rotate} from './geometry.mjs';
import {editableTurn,turnKey,turnPlan} from './turn-forms.mjs';
import {turn} from './example-turn.mjs';
import {jawAreaBound} from './face-jaw.mjs';
import {buildKeyform} from './keyforms.mjs';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';

function sample(min=0){
  const model=blankProject('回转测试',320,240);
  const localToRoot=mul([-1,0,0,.86,190,113],rotate([0,0],16));
  model.source.svg.push(['g',{id:'hat',transform:'matrix('+localToRoot.join(' ')+')'},
    ['rect',{id:'feather',x:'-9',y:'-4',width:'18',height:'8'}]]);
  if(min){
    model.rig.parameters.turn={min,max:min+360,repeat:true,default:0};
    model.pose.turn=0;
  }
  const session=documentSession(model);
  const measurement={center:[0,0],ancestors:['hat'],localToRoot};
  const plan=options=>turnPlan(model,'feather','turn',measurement,{depth:86,...options});
  return {model,session,plan,localToRoot,measurement};
}

test('转身绕根轴公转，镜像局部空间的投影中心跟随圆弧，循环首尾完全重合',()=>{
  for(const min of [0,-180]){
    const {localToRoot,plan,session,model}=sample(min);
    session.dispatch(plan({extent:115,fade:22}).command);
    const form=model.rig.forms[0],sampleAt=buildKeyform(form);
    assert.deepEqual(sampleAt({turn:min}),sampleAt({turn:min+360}));
    for(let i=-3600;i<=3600;i++){
      const deg=i/10,c=Math.cos(rad(deg)),s=Math.sin(rad(deg));
      const {matrix:m,opacity}=sampleAt({turn:deg});
      const [x,y]=at(mul(localToRoot,m),[0,0]);
      assert.ok(Math.abs(x-(160+30*c+86*s))<.111,deg+'°');
      assert.ok(Math.abs(y-113)<1e-8);
      assert.ok(m[0]*m[3]-m[1]*m[2]>0);
      const distance=Math.min(Math.abs(deg),360-Math.abs(deg));
      if(distance>=115)assert.equal(opacity,0);
      if(distance<=93)assert.equal(opacity,1);
    }
    session.dispatch({op:'undo'});
    assert.ok(!model.rig.forms?.length);
    assert.equal(!!model.rig.parameters.turn,!!min);
  }
});

test('背面独立显露，重算不丢手修，首尾不同和重复转身会拦截',()=>{
  const {model,session,plan,measurement}=sample();
  const config={reference:180,extent:102,fade:17,depth:65};
  session.dispatch(plan(config).command);
  const f=model.rig.forms[0],evalAt=buildKeyform(f);
  assert.equal(evalAt({turn:180}).opacity,1);
  assert.equal(evalAt({turn:0}).opacity,0);
  const edit=(a,x)=>session.dispatch({op:'form.key',id:f.id,at:[a],value:{move:[x,0],opacity:0}});
  edit(0,4);
  const saved=plan({...config,depth:71});
  assert.equal(saved.kept,1);
  assert.deepEqual(saved.value.keys[0].value,saved.value.keys.at(-1).value);
  edit(360,5);
  assert.throws(()=>plan(config),/首尾/);
  assert.throws(()=>plan({edge:0}),/宽度/);
  assert.throws(()=>plan({extent:80,fade:90}),/显露/);
  session.dispatch({op:'undo'});
  session.dispatch({op:'form.set',value:{id:'parent',target:'hat',axes:f.axes,keys:[]}});
  assert.throws(()=>turnPlan(model,'feather','turn',measurement,config),/父级/);
});

test('星岚整圈保留正向网格、远近眼、背面独立画稿和循环接点',()=>{
  const m=turn();
  documentSession(m);
  const forms=m.rig.forms.filter(f=>f.axes[0].parameter==='turn');
  const sample=new Map(forms.map(f=>[f.target,buildKeyform(f)]));
  assert.equal(sample.size,25);
  for(const skin of m.rig.skins){
    const {keys}=forms.find(f=>f.target===skin.target);
    for(let i=1;i<keys.length;i++){
      const bound=jawAreaBound(skin.mesh,{keys:keys.slice(i-1,i+1)});
      assert.ok(bound>0,skin.target+' '+keys[i].at);
    }
  }
  for(let turn=0;turn<=360;turn++){
    const values=Object.fromEntries(Array.from(sample,([id,fn])=>[id,fn({turn})]));
    const u=Math.min(turn,360-turn);
    for(const [id,v] of Object.entries(values)){
      assert.ok(v.scale.every(x=>x>0)&&v.opacity>=0&&v.opacity<=1,id+' '+turn);
    }
    if(u>=120){
      for(const id of ['jaw','nose','mouth','eyeL','eyeR','lapel'])assert.equal(values[id].opacity,0);
      assert.equal(values.compass.opacity,1);
      assert.equal(values.knot.opacity,1);
    }
    if(u<=60){
      assert.equal(values.jaw.opacity,1);
      assert.equal(values.knot.opacity,0);
      assert.equal(values.compass.opacity,0);
    }
    if(u>=60&&u<=90){
      const right=turn<180;
      assert.equal(values[right?'eyeL':'eyeR'].opacity,1);
      assert.equal(values[right?'eyeR':'eyeL'].opacity,0);
    }
  }
});

test('插入中间格保留全部偏移和邻段形状，整次手修可撤销',()=>{
  const m=turn(),s=documentSession(m);
  for(const target of ['jaw','lapel','eyeR','knot']){
    const find=()=>m.rig.forms.find(f=>f.target===target&&f.axes[0].parameter==='turn');
    const f=find(),sample=buildKeyform(f),initial=structuredClone(f);
    assert.ok(editableTurn(f,'turn',m.rig.parameters.turn));
    const edit=turnKey(f,43.1);
    assert.equal(edit.insert,true);
    assert.deepEqual(f,initial);
    s.dispatch(edit.change(edit.item.value));
    const next=buildKeyform(find());
    const flatten=v=>[...v.matrix,v.opacity,v.visibility,...v.offsets.flat()];
    for(let i=300;i<=500;i++){
      const pose={turn:i/10},a=flatten(sample(pose)),b=flatten(next(pose));
      assert.equal(a.length,b.length);
      assert.ok(a.every((v,j)=>Math.abs(v-b[j])<1e-10),target+' '+i);
    }
    s.dispatch({op:'undo'});
    assert.deepEqual(find(),initial);
  }
});

test('跨缝同步手修、拒绝覆盖锁和更改离散显隐切点',()=>{
  const {model,session,plan}=sample(-180);
  session.dispatch(plan({extent:180}).command);
  const f=model.rig.forms[0],axis=f.axes[0],p=model.rig.parameters.turn;
  assert.ok(editableTurn(f,'turn',p));
  for(const mod of [{arc:[0,0]},{axes:[{...axis,influence:[-180,0,180]}]},
    {axes:[axis,axis]},{axes:[{...axis,repeat:false}]}])assert.ok(!editableTurn({...f,...mod},'turn',p));
  const edit=turnKey(f,180),key={...edit.item.value,angle:17};
  session.dispatch(edit.change(key));
  assert.deepEqual(model.rig.forms[0].keys[0].value,key);
  assert.deepEqual(model.rig.forms[0].keys.at(-1).value,key);
  assert.equal(plan({depth:77,extent:180}).kept,2);
  session.dispatch({op:'undo'});
  const locked=structuredClone(f);
  locked.keys[0].locked=true;
  assert.throws(()=>turnKey(locked,180).change(key),/锁定/);
  locked.keys[0].value.visible=false;
  assert.throws(()=>turnKey(locked,-179),/显隐/);
  assert.throws(()=>turnKey(locked,-181),/超出范围/);
});
