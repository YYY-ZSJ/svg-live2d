import assert from 'node:assert/strict';
import {arcTable,makeCurveRig,curveEdge} from './skin-curve.mjs';
import {curveFixture} from './test_modeling_curve_fixture.mjs';

const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function segmentDistance(p,a,b){
  const x=b[0]-a[0],y=b[1]-a[1],t=Math.min(1,Math.max(0,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y)));
  return distance(p,[a[0]+t*x,a[1]+t*y]);
}
const spine=[[0,0],[18,37],[42,-15],[66,4]],poly=arcTable(spine,.13);let restError=0;
for(let i=0;i<spine.length-1;i++){
  const [a,b,c,d]=[spine[Math.max(0,i-1)],spine[i],spine[i+1],spine[Math.min(spine.length-1,i+2)]];
  for(let j=0;j<=300;j++){
    const t=j/300,p=b.map((x,k)=>.5*(2*x+(-a[k]+c[k])*t+(2*a[k]-5*x+4*c[k]-d[k])*t*t+(-a[k]+3*x-3*c[k]+d[k])*t**3));
    restError=Math.max(restError,Math.min(...poly.points.slice(1).map((q,k)=>segmentDistance(p,poly.points[k],q))));
  }
}
assert.ok(restError<=.13);

// Analytic circular bend of a straight, inextensible 100-unit strand. Units are SVG user units.
const angular=Math.PI/3, bend=60, span=100;
const errors=[.8,.12,.018].map(tolerance=>{
  const c={id:'arc',target:'shape',spine:[[0,0],[50,0],[100,0]],widths:[[0,2],[1,2]],segments:2,tolerance,
    controls:[{u:0,drivers:[]},{u:1,drivers:[{parameter:'wind',gain:bend}]}]};
  const rig=makeCurveRig({parameters:{wind:{min:-1,max:1}},curves:[c]}),centers=rig.solve({wind:1}).get('arc').centers,us=rig.items.get('arc').u;
  let peak=0;
  for(let i=0;i<us.length-1;i++){
    for(let j=0;j<=40;j++){
      const f=j/40,u=us[i]*(1-f)+us[i+1]*f,analytical=[Math.sin(angular*u)*span/angular,(1-Math.cos(angular*u))*span/angular];
      peak=Math.max(peak,distance(centers[i].map((v,k)=>v*(1-f)+centers[i+1][k]*f),analytical));
    }
  }
  return {tolerance,stations:us.length,peak_analytic_error:peak};
});
assert.ok(errors.every((e,i)=>e.peak_analytic_error<=e.tolerance&&(!i||e.peak_analytic_error<errors[i-1].peak_analytic_error)));

// Same rest/posed centers, using the template's rigid MLS (squared distance + 4, exponent 1.5).
function templateMLS(p,rest,posed){
  const handles=rest.map((a,i)=>({a,b:posed[i],w:(distance(a,p)**2+4)**-1.5}));
  const sum=handles.reduce((s,h)=>s+h.w,0),centroid=k=>[0,1].map(j=>handles.reduce((s,h)=>s+h[k][j]*h.w/sum,0));
  const a=centroid('a'),b=centroid('b');let c=0,s=0;
  for(const h of handles){
    const x=h.a[0]-a[0],y=h.a[1]-a[1],u=h.b[0]-b[0],v=h.b[1]-b[1];
    c+=h.w*(x*u+y*v);s+=h.w*(x*v-y*u);
  }
  const n=Math.hypot(c,s),x=p[0]-a[0],y=p[1]-a[1];
  return [b[0]+(c*x-s*y)/n,b[1]+(s*x+c*y)/n];
}
const actual=makeCurveRig(curveFixture().rig);let mls=0,weld=0;
for(let i=0;i<=40;i++){
  const solved=actual.solve({wind:-1+i/20}),parent=actual.items.get('trunk'),posedParent=solved.get('trunk');
  for(const name of ['upper','lower']){
    const r=actual.items.get(name),q=solved.get(name),edge=curveEdge(posedParent.vertices,r.station,r.source.parent.span);
    for(let j=0;j<2;j++){
      const p=r.mesh.vertices[j];
      mls=Math.max(mls,distance(templateMLS(p,parent.rest,posedParent.centers),templateMLS(p,r.rest,q.centers)));
      weld=Math.max(weld,distance(q.vertices[j],edge[j]));
    }
  }
}
assert.ok(mls>.01&&weld<1e-9);
console.log(JSON.stringify({source_curve_samples:903,source_curve_max_distance:restError,
  analytic_bend:errors,junction_poses:41,independent_mls_edge_error:mls,shared_edge_error:weld},null,2));
