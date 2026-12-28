import test from 'node:test';
import assert from 'node:assert/strict';
import {outlineBox} from './batch-gradient.mjs';
import {outlineRegion,trimOutlineGrid} from './batch-outline-region.mjs';
import {outlineReach} from './batch-outlines.mjs';
import {checkedLayer} from './atlas-reader.mjs';
import {at} from './geometry.mjs';

const identity=[1,0,0,1,0,0];
function square(root=identity){
  const vertices=[],triangles=[];
  for(let y=0;y<=32;y++)for(let x=0;x<=32;x++){
    if(x&&y){
      const k=vertices.length;
      triangles.push([k-34,k-33,k],[k-34,k,k-1]);
    }
    vertices.push([x*16,y*16]);
  }
  return {root,skin:{mesh:{vertices,triangles}}};
}

const full={x:-16,y:-16,w:544,h:544,step:1};
const tile={basis:identity,d:'M12 12H490V490H12Z M190 118 Q220 90 246 125 T262 123 Z',pad:5,full};

test('眼睑的单向位移不扩三面。多轴相加，保留笔宽和旧分片判据',()=>{
  const key=(...offsets)=>({value:{offsets}});
  const blink={keys:[key([0,0],[0,62]),key([0,21],[0,47])]};
  assert.deepEqual(outlineReach([blink],2),{sides:[2,2,2,64],pad:64});
  const turn={keys:[key([-16,12],[5,-24]),key([42,3],[4,0])]};
  assert.deepEqual(outlineReach([blink,turn],2),{sides:[18,26,44,76],pad:106});
});

test('不等倍率和负原点下按整块去掉外围，保留最粗级的相位和全部有效像素',()=>{
  const step=124/135,old={x:-352*step,y:-37*step,w:265,h:245,step};
  const box={x:-285*step,y:31*step,w:131,h:177,step};
  const grid=trimOutlineGrid(old,box,8);
  assert.equal(grid.w,137);assert.equal(grid.h,181);
  for(const [axis,len] of [['x','w'],['y','h']]){
    assert.ok(Math.abs((grid[axis]-old[axis])/step-64)<1e-10);
    assert.ok(grid[axis]<=box[axis]&&grid[axis]+grid[len]*step>=box[axis]+box[len]*step-1e-10);
  }
  assert.deepEqual(trimOutlineGrid(old,old,8),old);
});
const form=[{refs:[[7,'q']]}];
const triples=list=>Array.from({length:list.length/3},(_,i)=>list.slice(i*3,i*3+3).join());

test('内孔仅动一个隐式柄，完整子路径、闭边和透明采样邻域全保留，三角面不重不漏',()=>{
  const s=square(),{triangles,vertices}=s.skin.mesh;
  const {active,still,grid}=outlineRegion(tile,form,s,8);
  assert.ok(active.length&&still.length&&2*grid.w*grid.h<full.w*full.h);
  assert.deepEqual([...triples(active),...triples(still)].sort(),triangles.map(t=>t.join()).sort());
  assert.equal((grid.x-full.x)%8,0);assert.equal((grid.y-full.y)%8,0);
  for(const i of active){
    const [x,y]=vertices[i];
    assert.ok(x>=grid.x+8&&x<=grid.x+grid.w-8&&y>=grid.y+8&&y<=grid.y+grid.h-8);
  }
  // T reflects the previous quadratic handle across its endpoint to (272, 160).
  const selected=new Set(active);
  for(const [i,[x,y]] of vertices.entries())
    if(x>=190-21&&x<=272+21&&y>=90-21&&y<=160+21)assert.ok(selected.has(i));
});

test('斜切、负轴与网格空间独立。相对命令、隐式 S、多个地址同时取范围',()=>{
  const s=square([-1,0,0,1,512,0]);
  const basis=[-.5,.3,.4,1,300,60];
  const d='m20 20c-12 11 16 19 30 18s5 24 12 30z M110 68H124V82Z';
  const {grid,active}=outlineRegion({...tile,d,basis,pad:12},[{refs:[[2,'c1']]},{refs:[[5,'end']]}],s,8);
  const moved=new Set(active);
  for(const local of [[8,31],[64,37],[124,82]]){
    const [x,y]=at(basis,local);
    assert.ok(x>grid.x&&x<grid.x+grid.w&&y>grid.y&&y<grid.y+grid.h);
    const nearby=s.skin.mesh.vertices.findIndex(p=>{
      const [u,v]=at(s.root,p);
      return Math.abs(u-x)<16&&Math.abs(v-y)<16;
    });
    assert.ok(moved.has(nearby));
  }
});

test('移动整个外圈、范围过大或离开网格时沿用整块，旧图集仍可读',()=>{
  assert.equal(outlineRegion(tile,[{refs:[[1,'end']]}],square(),8),undefined);
  assert.equal(outlineRegion({...tile,pad:240},form,square(),8),undefined);
  assert.equal(outlineRegion({...tile,basis:[1,0,0,1,900,0]},form,square(),8),undefined);
  const entry={target:'ink',outline:true};
  assert.equal(checkedLayer(entry,'ink',[],false,false,true),undefined);
  assert.equal(checkedLayer({...entry,split:true},'ink',[],false,false,true),undefined);
  assert.throws(()=>checkedLayer({...entry,split:'yes'},'ink',[],false,false,true),/分片/);
  assert.throws(()=>checkedLayer({target:'ink',empty:true,split:true},'ink',[],false),/分片/);
});

test('收紧随形色带到曲线极值，计入隐式反射、闭边和复合子路径',()=>{
  assert.deepEqual(outlineBox('M0 0Q32 -48 64 0t64 0z'),[0,-24,128,48]);
  assert.deepEqual(outlineBox('M0 0C20 64 100 64 120 0s80 -64 120 0'),[0,-48,240,96]);
  const [x,y,w,h]=outlineBox('M2 4h18v6h-8z M0 0c90 0 0 0 0 8 M200 300');
  assert.deepEqual([x,y,h],[0,0,10]);assert.ok(Math.abs(w-40)<1e-7);
  assert.equal(outlineRegion({...tile,variableBox:true},form,square(),8),undefined);
  assert.ok(outlineRegion({...tile,variableBox:false},form,square(),8));
});
