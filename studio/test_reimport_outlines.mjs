import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {sourceDiff} from './source-reimport.mjs';
import {prepareEdit} from './ai-task.mjs';
import {pathSegments} from './path-data.mjs';
import {outlineTopology,bindOutline} from './outline-forms.mjs';
import {parseTransform} from './vector-transform.mjs';
import {at} from './geometry.mjs';

const leaf='M10 30 C10 10 50 10 50 30 C50 50 10 50 10 30 Z';
const shifted='M50 30 C50 50 10 50 10 30 C10 10 50 10 50 30 Z';
const reversed='M10 30 C10 50 50 50 50 30 C50 10 10 10 10 30 Z';
const added='M10 30 L10 29 C10 9 50 10 50 30 C50 50 10 50 10 30 Z';
const copy=m=>JSON.parse(JSON.stringify(m));
function actor(d=leaf,refs=[[1,'c1']],transform=''){
  const m=blankProject('Leaf',240,240);
  m.source.svg.push(['g',{id:'stem',transform},['path',{id:'leaf',d}]]);
  const offsets=(x,y)=>refs.map((_,i)=>[x+i,y-i]);
  m.rig.parameters={rise:{min:0,max:1,default:0}};m.pose={rise:0};
  m.rig.outlines=[{id:'bend',target:'leaf',topology:outlineTopology(pathSegments(d)),refs,
    axes:[{parameter:'rise',keys:[0,.5,1]}],keys:[{at:[.5],locked:true,value:{offsets:offsets(1,-2)}},
      {at:[1],generated:true,value:{offsets:offsets(0,-8)}}]}];
  return documentSession(m);
}

function change(s,d,options={},edit){
  const svg=structuredClone(s.model.source.svg);
  svg[2][2][1].d=d;
  edit?.(svg[2]);
  return prepareEdit(s,{reimport:{from:{source:{svg},generatedIds:[]},...options}});
}

// Compare every line and curve with both controls, independent of start
// vertex and traversal direction. A zero-length closing edge adds no ink.
function edges(m){
  const g=m.source.svg[2],frame=parseTransform(g[1].transform),draw=bindOutline(g[2][1].d,m.rig.outlines);
  return rise=>pathSegments(draw({rise})).filter(s=>s.type!=='M').flatMap(s=>{
    const pts=[s.from,s.c1,s.c2,s.q,s.end].filter(Boolean).map(p=>at(frame,p).map(v=>+v.toFixed(7)).join());
    if(pts.length===2&&pts[0]===pts[1])return [];
    return [[pts.join('/'),pts.reverse().join('/')].sort()[0]];
  }).sort();
}

function equivalent(session,trial){
  const prior=copy(session.model),a=edges(prior);
  session.dispatch(trial.command);
  const reopened=documentSession(copy(session.model)),b=edges(reopened.model);
  for(let i=0;i<=64;i++)assert.deepEqual(b(i/64),a(i/64),String(i));
  reopened.dispatch({op:'undo'});
  for(const k of ['rig','source'])assert.deepEqual(reopened.model[k],prior[k]);
  reopened.dispatch({op:'redo'});
  for(const k of ['rig','source'])assert.deepEqual(reopened.model[k],session.model[k]);
  return reopened.model.rig.outlines[0];
}


test('改名并换闭合起点，方向翻转只迁移对应的控制柄',()=>{
  for(const [d,role] of [[shifted,'c1'],[reversed,'c2']]){
    const s=actor(),trial=change(s,d,{map:'blade=leaf'},g=>g[2][1].id='blade');
    assert.equal(trial.result.reimport.bindings[0].moved,1);
    assert.deepEqual(equivalent(s,trial).refs,[[2,role]]);
  }
});

test('镜像、剪切及非均匀缩放下放到反向路径，锁、自动角及中段姿态保持',()=>{
  const s=actor(leaf,[[1,'c1']],'matrix(-2 1 1 3 17 5)');
  const d='M20 97 C40 157 -40 197 -60 137 C-80 77 0 37 20 97 Z';
  const trial=change(s,d,{},g=>g[1].transform='translate(7 8)');
  assert.equal(trial.result.reimport.bindings[0].space,true);
  const form=equivalent(s,trial);
  assert.deepEqual(form.keys.map(k=>k.value.offsets[0]),[[-4,-5],[-8,-24]]);
  assert.equal(form.keys[0].locked,true);
  assert.equal(form.keys[1].generated,true);
});

test('H、V 和真实闭边参与锚点换序，可从 H 端点迁入 M',()=>{
  const s=actor('M0 0 H20 V20 H0 Z',[[0,'end'],[1,'end'],[3,'end']]);
  const form=equivalent(s,change(s,'M20 0 H0 V20 H20 Z'));
  assert.deepEqual(form.refs,[[1,'end'],[0,'end'],[2,'end']]);
});

test('隐式 S / T 和首尾同址锚点是独立通道，反向逐段复核',()=>{
  const refs=[[2,'c1'],[4,'q'],[1,'c2'],[3,'q'],[0,'end'],[5,'end']];
  const s=actor('M0 0 C2 -3 4 -3 6 0 S10 3 12 0 Q14 -3 16 0 T20 0 H0 Z',refs);
  const form=equivalent(s,change(s,'M0 0 H20 Q18 3 16 0 Q14 -3 12 0 C10 3 8 3 6 0 C4 -3 2 -3 0 0 Z'));
  assert.deepEqual(form.refs,[[4,'c2'],[2,'q'],[5,'c1'],[3,'q'],[5,'end'],[0,'end']]);
});

test('改画只在确认后沿用旧地址，跳过父组不改动被保留的绑定',()=>{
  const s=actor(),prior=copy(s.model);
  for(const d of [leaf.replace('C10','C13'),leaf.replace('C10','C10.00000001')]){
    assert.throws(()=>change(s,d),e=>e.at==='reimport'&&!e.reimport.issues[0].requiresRefs);
    const {result,draft}=change(s,d,{accept:['leaf']});
    assert.equal(result.reimport.bindings[0].mode,'accepted');
    assert.deepEqual(draft.model.rig,prior.rig);
    assert.equal(draft.model.source.svg[2][2][1].d,d);
  }
  const keep=change(s,added,{skip:['stem']});
  assert.deepEqual(keep.draft.model.source,prior.source);
  assert.throws(()=>change(s,added,{skip:['stem'],refs:{leaf:[[1,'c1',2,'c1']]}}),e=>e.at==='reimport.refs');
  assert.deepEqual(s.model,prior);
});

test('增段不能靠 accept 或半张对应表越过检查。同一地址在多组绑定共用一个映射',()=>{
  const m=actor(leaf,[[1,'c1'],[2,'c2']]).model;
  m.rig.parameters.breath={min:0,max:1};m.pose.breath=0;
  const extra=copy(m.rig.outlines[0]);extra.id='curl';extra.axes[0].parameter='breath';m.rig.outlines.push(extra);
  const s=documentSession(m),prior=copy(m),a=[1,'c1',2,'c1'],b=[2,'c2',3,'c2'];
  assert.throws(()=>change(s,added,{accept:['leaf']}),e=>e.reimport.issues[0].requiresRefs);
  for(const rows of [[],[a],[a,a],[a,[2,'c2',2,'c1']],[a,[2,'c2',4,'end']],
    [a,[2,'c2',3,'end']],[a,[2,'c2',8,'c2']],[a,b,[1,'end',1,'end']]])
    assert.throws(()=>change(s,added,{refs:{leaf:rows}}),e=>e.at==='reimport.refs');
  const plan=change(s,added,{map:'blade=leaf',refs:{leaf:[a,b]}},g=>{
    g[2][1].id='blade';g[1].transform='matrix(0 1 -1 0 150 80)';
  });
  assert.equal(plan.result.reimport.bindings[0].mode,'manual');
  assert.deepEqual(m,prior);
  s.dispatch(plan.command);
  const saved=documentSession(copy(m));
  for(const f of saved.model.rig.outlines){
    assert.equal(f.topology,'MLCCZ');
    assert.deepEqual(f.refs,[[2,'c1'],[3,'c2']]);
    assert.deepEqual(f.keys[0].value.offsets,[[-2,-1],[-3,-2]]);
  }
  const d=bindOutline(added,saved.model.rig.outlines)({rise:.5,breath:.5});
  assert.deepEqual(pathSegments(d)[2].c1,[6,7]);
  saved.dispatch({op:'undo'});
  assert.deepEqual(saved.model.rig,prior.rig);
  assert.deepEqual(saved.model.source,prior.source);
});

test('重复几何、跨子路径换位及闭合缝的两个独立端点不能靠坐标自动配对',()=>{
  const a='C10 10 50 10 50 30 ',b='C50 50 10 50 10 30 ';
  const s=actor('M10 30 '+(a+b).repeat(2048)+'Z');
  assert.throws(()=>change(s,'M50 30 '+(b+a).repeat(2048)+'Z'),e=>e.at==='reimport');
  assert.throws(()=>change(actor(leaf+' '+leaf),shifted+' '+leaf),e=>e.at==='reimport');
  for(const i of [0,1,2]){
    const state=actor(leaf,[[i,'end']]);
    assert.throws(()=>change(state,shifted),e=>e.reimport.issues[0].reason.includes('闭合'));
  }
});

test('不可核验的 CSS、新目标类型、退化坐标均需处理，AI 和原生事务不得跳过冲突',()=>{
  const s=actor(),m=s.model,prior=copy(m),svg=copy(m.source.svg);
  svg[2][2]=['rect',{id:'leaf',width:'10',height:'10'}];
  const cmd={op:'source.reimport',svg,accept:['leaf']};
  assert.equal(sourceDiff(m,cmd).conflicts[0].requiresRefs,true);
  assert.throws(()=>s.dispatch(cmd),/轮廓/);
  assert.throws(()=>change(s,shifted,{},g=>g[1].style='transform:rotate(1deg)'),e=>e.at==='reimport');
  const refs={leaf:[[1,'c1',2,'c1']]};
  assert.throws(()=>change(s,shifted,{refs},g=>g[1].transform='scale(0)'),e=>e.reimport.issues[0].reason.includes('退化'));
  assert.deepEqual(m,prior);
});

test('两个退化坐标系不能凭重合的画布坐标换序，未改动的路径仍可保留',()=>{
  const s=actor(leaf,[[1,'c1']],'scale(0)');
  assert.throws(()=>change(s,shifted),e=>/退化.*修正变换/.test(e.reimport.issues[0].reason));
  const plan=change(s,leaf,{},g=>g[2][1].fill='#abc');
  assert.deepEqual(plan.draft.model.rig,s.model.rig);
});

test('仅用换稿短回执分页取回全部旧地址，完整报告和原稿不丢点',()=>{
  const refs=Array.from({length:37},(_,i)=>[i+1,'end']);
  const path='M0 0 '+refs.map(([i])=>'L'+i+' '+i).join(' '),s=actor(path,refs),recovered=[];
  let cursor=0;
  for(let page=0;page<8&&cursor!==undefined;page++){
    assert.throws(()=>change(s,path+' L38 38',{cursor}),error=>{
      const {reimport:r,details}=error;
      assert.deepEqual(details.conflicts[0].refs,refs);
      assert.equal(r.conflicts,1);
      if(!cursor)recovered.push(...r.issues[0].refs);
      assert.ok(r.extraRefs.length<=8);
      for(const [id,i,role] of r.extraRefs){
        assert.equal(id,'leaf');recovered.push([i,role]);
      }
      cursor=r.next;
      return error.at==='reimport';
    });
  }
  assert.equal(cursor,undefined);
  assert.deepEqual(recovered,refs);
});
