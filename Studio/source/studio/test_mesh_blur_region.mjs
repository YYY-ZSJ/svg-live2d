import assert from 'node:assert/strict';
import test from 'node:test';
import {blurBox,localBlur} from './mesh-blur-region.mjs';

const region=(attrs,bounds={x:-50,y:32,width:80,height:60})=>
  blurBox({getAttribute:key=>attrs[key]??null},bounds);

test('SVG 局部滤镜 · 默认区域按绘片外框扩展，百分数和比例使用相同参考系',()=>{
  assert.deepEqual(region({}),[-58,26,38,98]);
  const box=region({x:'-25%',y:'-50%',width:'150%',height:'200%'});
  assert.deepEqual(box,[-70,2,50,122]);
  assert.deepEqual(region({filterUnits:'objectBoundingBox',x:'-.25',y:'-0.5',width:'1.5',height:'2'}),box);
  assert.deepEqual(region({filterUnits:'userSpaceOnUse',x:'-32',y:'4.5',width:'25px',height:'12'}),[-32,4.5,-7,16.5]);
});

test('SVG 局部滤镜 · 依赖视口、空区域或无效长度时不缩小采样范围',()=>{
  for(const attrs of [{x:'5px'},{width:'auto'},{height:'20 %'},{x:'calc(0% + 20)'},{width:'-2%'},
    {y:'1e999'},{height:'0'},{filterUnits:'userSpaceOnUse'},{filterUnits:'bogus'}])
    assert.equal(region(attrs),null);
  assert.equal(region({},{x:1,y:2,width:0,height:20}),null);
});

function islands({d='M1 2H4L8 8Z M38 24q5-5 7 6Z',units,edge,stroke='none',sigma='1,2',motion=null}={}){
  const get=attrs=>k=>attrs[k]??null;
  const blur={localName:'feGaussianBlur',childElementCount:0,getAttribute:get({edgeMode:edge,stdDeviation:sigma})};
  const filter={localName:'filter',hasAttribute:()=>false,childElementCount:1,
    firstElementChild:blur,getAttribute:get({primitiveUnits:units})};
  const svg={getElementById:()=>filter,querySelector:()=>motion};
  const path={getAttribute:get({d}),getBBox:()=>({x:1,y:2,width:44,height:28})};
  return localBlur(svg,path,{filter:'url("#soft")',vectorEffect:'none',stroke});
}

test('高光只在独立轮廓外留足发光余量，含反射控制柄与相对路径',()=>{
  assert.deepEqual(islands().islands,[[-7,-14,16,24],[30,3,53,46]]);
  assert.deepEqual(islands({d:'m1 2h3l4 6z m37 22q5-5 7 6t7 6z'}).islands,
    [[-7,-14,16,24],[30,3,60,57]]);
});

test('描边、循环边缘、动画、外框相对半径和未知路径不能按子轮廓收紧',()=>{
  for(const opts of [{stroke:'black'},{edge:'wrap'},{edge:'duplicate'},{units:'objectBoundingBox'},
    {sigma:'1px'},{sigma:'-1'},{sigma:'0,1,2'},{d:'M3 4L2 5'},{d:'M0 0ZM1 1a7 8 2 0 1 9 9'},
    {d:'M1 2l!M1 0'},{d:'M1 2Z'.repeat(33)}]){
    const blur=islands(opts);
    assert.ok(blur.box);
    assert.equal(blur.islands,undefined);
  }
  assert.equal(islands({motion:{}}),null);
});
