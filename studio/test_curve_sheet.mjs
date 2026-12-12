import assert from 'node:assert/strict';
import {makeCurveRig} from './skin-curve.mjs';
import {makeCurveSheets} from './skin-curve-sheet.mjs';
import {trianglePixelRuns} from './skin-pixel-ownership.mjs';
import {checkCage} from './modeling-check.mjs';
import {checkCurveDefinitions} from './skin-curve-check.mjs';

const defs={wind:{min:-1,max:1,default:0}};
const index=new Map(['art','other','third'].map(id=>[id,['path',{id}]]));
function curve(id,x,y,length,width,gain,parent){
  return {id,target:'art',sheet:{material:'continuous'},sectionAxis:[0,1],
    spine:[[x,y],[x,y+length/2],[x,y+length]],widths:[[0,width],[1,width]],
    controls:[{u:0,drivers:[]},{u:1,drivers:[{parameter:'wind',gain}]}],parent,segments:8};
}
const trunk=curve('trunk',20,0,20,8,20);
const right=curve('right',24,20,20,4,-12,{id:'trunk',at:1,span:[-1,0]});
const left=curve('left',16,20,20,4,16,{id:'trunk',at:1,span:[0,1]});
const defsOf=parts=>({parameters:defs,curves:parts});
const validate=parts=>checkCurveDefinitions(defsOf(parts),index,checkCage);
validate([trunk,left,right]);
const solver=makeCurveRig(defsOf([trunk,left,right])),sheet=makeCurveSheets(solver.items).get('art');
const joint=sheet.regions.trunk.rows.at(-1);
assert.deepEqual(joint.slice(0,2),sheet.regions.right.rows[0]);
assert.deepEqual(joint.slice(1),sheet.regions.left.rows[0]);
assert.deepEqual(sheet.posed(solver.solve({wind:0})),sheet.mesh.vertices);
const positions=sheet.posed(solver.solve({wind:1}));
assert.ok(Math.hypot(...positions.at(-1).map((v,i)=>v-sheet.mesh.vertices.at(-1)[i]))>2);
const passive={...left,controls:left.controls.map(k=>({...k,drivers:[]}))};
const inherited=makeCurveRig(defsOf([trunk,passive,right])).solve({wind:1});
assert.ok(inherited.get('trunk').tipTravel>0);
assert.notDeepEqual(inherited.get('left').centers.at(-1),left.spine.at(-1));
assert.equal(inherited.get('left').tipTravel,0);
const overlap={...left,id:'overlap'};
assert.throws(()=>validate([trunk,left,right,overlap]),/重叠|共享边/);
assert.throws(()=>validate([trunk,{...left,parent:null}]),/一条主束/);
assert.throws(()=>validate([trunk,{...left,target:'other'}]),/主束|同一绘图/);
assert.throws(()=>validate([trunk,{...left,sheet:undefined,target:'other'}]),/独立绘片/);
assert.throws(()=>validate([trunk,{...right,sheet:undefined}]),/显式确认/);
assert.throws(()=>validate([{...trunk,sheet:{material:'same-color'}}]),/显式确认/);
assert.throws(()=>validate([{...trunk,caps:[2,0]}]),/端盖/);
assert.throws(()=>validate([{...trunk,sheet:{material:'continuous',trim:{end:[[0,5]]}}}]),/分界/);
const independent=[trunk,left,right].map((r,i)=>({...r,target:['art','other','third'][i],sheet:undefined}));
validate(independent);
assert.equal(makeCurveSheets(makeCurveRig(defsOf(independent)).items).size,0);

const bounds={left:-8,right:25,top:-6,bottom:20};
function covered(triangles){
  const result=new Map();
  for(const pts of triangles)for(const row of trianglePixelRuns(pts,bounds))
    for(let y=row.y;y<row.end;y++)for(let x=row.left;x<row.right;x++){
      const k=x+','+y;result.set(k,(result.get(k)??0)+1);
    }
  assert.ok([...result.values()].every(v=>v===1));return [...result.keys()].sort();
}
for(const shift of [-.5,-.499999,.01,.5,.500001,1.415]){
  const [a,b,c,d]=[[-5.1,-2.2],[19.9,-.8],[21.4,15.6],[-3.6,14.2]].map(([x,y])=>[x+shift,y-shift]);
  assert.deepEqual(covered([[a,b,c],[a,c,d]]),covered([[a,b,d],[b,c,d]]));
}
console.log('已验证连续发束共享截面、独立绘片、非法交叠与两种对角划分的逐像素唯一归属');
