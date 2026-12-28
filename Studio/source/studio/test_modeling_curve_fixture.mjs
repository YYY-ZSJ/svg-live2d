import {makeCurveRig} from './skin-curve.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';

export function curveFixture(){
  const m=modelingFixture(),controls=gain=>[{u:0,drivers:[]},{u:.45,drivers:[{parameter:'wind',gain:gain*.2}]},{u:1,drivers:[{parameter:'wind',gain}]}];
  const shared=(span)=>({id:'trunk',at:1,span});
  m.rig={parameters:{wind:{min:-1,max:1}},surfaces:[],strands:[],physics:[],eyes:[],occlusion:[],curves:[
    {id:'trunk',target:'hair-base',spine:[[27,48],[60,48],[95,48]],widths:[[0,7],[1,5]],controls:controls(43),segments:8,tolerance:.15},
    {id:'upper',target:'hair-fine',parent:shared([-1,0]),spine:[[95,45.5],[119,35],[150,31],[169,36]],widths:[[0,2.5],[.4,4.2],[1,1.2]],controls:controls(-50),segments:10,tolerance:.14},
    {id:'lower',target:'hair-long',parent:shared([0,1]),spine:[[95,50.5],[118,61],[142,66],[170,63]],widths:[[0,2.5],[.4,5],[1,1]],controls:controls(28),segments:10,tolerance:.14}]};
  const graph=makeCurveRig(m.rig),groups=[];
  for(const r of graph.items.values()){
    const vs=r.mesh.vertices,upper=vs.filter((_,i)=>!(i%2)),lower=vs.filter((_,i)=>i%2);
    const edge='M'+upper.concat(lower.toReversed()).map(p=>p.join(',')).join('L')+'Z';
    const light=r.rest.map((p,i)=>p.map((v,j)=>.64*v+.36*upper[i][j]));
    groups.push(['g',{id:r.source.target,'data-spine':r.source.spine.map(p=>p.join(',')).join(' ')},
      ['path',{id:r.id+'-color',d:edge,fill:'url(#paint)'}],
      ['path',{id:r.id+'-light',d:'M'+light.map(p=>p.join(',')).join('L'),stroke:'#f6dfb2','stroke-width':'.8',fill:'none'}]]);
  }
  m.view=[0,-30,200,180];
  m.source={name:'curve-fork.svg',svg:['svg',{xmlns:'http://www.w3.org/2000/svg',viewBox:m.view.join(' '),id:'drawing'},
    ['defs',{},['linearGradient',{id:'paint'},['stop',{offset:'0','stop-color':'#20243e'}],['stop',{offset:'1','stop-color':'#905568'}]]],
    ['rect',{id:'paper',y:'-30',width:'200',height:'180',fill:'#f4f0e8'}],...groups]};
  m.title='主束和两支分叉';m.pose={wind:0};m.animation={duration:4,tracks:{wind:[[0,0],[1,1],[3,-1],[4,0]]}};
  m.inspection={selected:'upper-color',point:0};
  m.provenance={art:'自制的主束和两支子束，轮廓、内线和渐变均为 SVG',specified:'源中线、截面、分叉区间与风力控制由示例指定',
    derived:'根据静止弧长、位置误差和角度范围计算材料站和共享边',type:'synthetic-regression'};
  return m;
}
