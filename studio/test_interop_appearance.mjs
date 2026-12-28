import assert from 'node:assert/strict';
import test from 'node:test';
import {prepareImport,exportFormat} from './interop.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {orderedSlots} from './interop-spine-order.mjs';
import {orderChoice} from './drawing-order.mjs';

const square={width:20,height:20};
function source(){
  return {skeleton:{spine:'4.2.22'},bones:[{name:'root'}],
    slots:[{name:'marker',bone:'root',attachment:'a',color:'008844ff',dark:'411822'},
      {name:'band',bone:'root',attachment:'c',blend:'additive'},{name:'other',bone:'root',attachment:'d',blend:'multiply'}],
    skins:[{name:'default',attachments:{marker:{a:square,b:square},band:{c:square},other:{d:square}}}],
    animations:{shine:{
      slots:{marker:{attachment:[{time:.1,name:'a'},{time:.52,name:'b'}],
        rgba2:[{light:'22334455',dark:'112233',curve:'stepped'},{time:.6,light:'172635ff',dark:'ff0000'}]},
        band:{alpha:[{value:.16},{time:1,value:.2}],rgb:[{color:'ffffcc'},{time:1,color:'fe9966'}]}},
      drawOrder:[{time:.25,offsets:[{slot:'marker',offset:2}]},{time:.75}]
    }}};
}

function load(data){
  const m=blankProject('试色',80,80);
  for(const id of ['c','a','d','b'])m.source.svg.push(['rect',{id,width:'20',height:'20'}]);
  const s=documentSession(m),{command,report}=prepareImport(m,'spine-4.2',data,{});
  s.dispatch(command);
  return {s,m,report};
}

test('X02 · 双端颜色、混合方式、局部绘序与直接附件键可编辑并往返',()=>{
  const {m,s,report}=load(source());
  assert.deepEqual(report.losses,[]);
  assert.deepEqual([report.tints,report.orders],[11,1]);
  const rule=m.rig.orders[0],original=['c','a','d','b'];
  const order=t=>orderChoice(rule,{},propertiesAt(m,t).orders[rule.id],original).requested;
  assert.deepEqual(order(.2499),['a','b','c','d']);
  assert.deepEqual(order(.25),['c','d','a','b']);
  assert.deepEqual(order(.75),order(0));
  s.dispatch({op:'property-key',id:'SpineTint.marker.darkG',time:.6,value:.25});
  s.dispatch({op:'property-set',id:'swap',value:{kind:'slot',target:'marker',channel:'attachment',keys:[[.4,'b'],[.9,null]]}});
  const {data}=exportFormat(m,'spine-4.2');
  const {slots,drawOrder}=data.animations.shine;
  assert.deepEqual(data.slots,source().slots);
  assert.deepEqual(slots.marker.attachment,[{time:0,name:'a'},{time:.1,name:'a'},{time:.4,name:'b'},{time:.9,name:null}]);
  assert.deepEqual(orderedSlots(['marker','band','other'],drawOrder[0].offsets),['band','other','marker']);
  assert.equal(slots.marker.rgb2[1].dark,'ff4000');
  const round=load(data).m;
  for(let i=0;i<=120;i++){
    const a=propertiesAt(m,i/120),b=propertiesAt(round,i/120);
    assert.deepEqual(a.orders,b.orders);
    for(const id of ['marker','band'])for(const [c,v] of Object.entries(a.tints[id]))
      assert.ok(Math.abs(v-b.tints[id][c])<=1/510+1e-7,id+'/'+c+' '+i);
  }
  s.dispatch({op:'undo'});s.dispatch({op:'undo'});
  assert.equal(propertiesAt(m,1).tints.marker.darkG,0);
});

test('X02 · 单色阶跃与其他分量连续变化同时发生，临近保持点不串色',()=>{
  const {m,s}=load(source());
  s.dispatch({op:'property-key',id:'SpineTint.marker.darkR',time:0,value:.1,curve:'linear'});
  const copy=load(exportFormat(m,'spine-4.2').data).m;
  for(const t of [0,.2,.59,.599999,.6,Math.fround(.6),.9]){
    const a=propertiesAt(m,t).tints.marker,b=propertiesAt(copy,t).tints.marker;
    for(const [c,v] of Object.entries(a))assert.ok(Math.abs(v-b[c])<=1/510+1e-6,c+' '+t);
  }
});

test('X02 · 无效颜色、重复偏移和交错的备选附件给出损失报告',()=>{
  const data=source();data.slots[0].color='bogus';
  data.animations.shine.drawOrder[0].offsets.push({slot:'band',offset:1});
  const {report}=load(data);
  assert.ok(report.losses.some(e=>e.includes('初始颜色')));
  assert.ok(report.losses.some(e=>e.includes('drawOrder')));
  const {m,s}=load(source());
  s.dispatch({op:'property-key',id:m.rig.orders[0].id,time:0,value:['a','c','d','b']});
  assert.ok(exportFormat(m,'spine-4.2').report.losses.some(e=>e.includes('分隔')));
});
