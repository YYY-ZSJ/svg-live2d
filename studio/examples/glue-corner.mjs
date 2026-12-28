import {blankProject} from '../project-settings.mjs';

const pieces=['sleeve','clasp','wrist'];
const colors=['#295264','#d56842','#259083'];
const center=[112,112],tips=[[112,20],[202,168],[22,168]];
const path=points=>'M'+points.map(p=>p.join(' ')).join('L')+'Z';

// Three textile panels meet only at the central knot. The outer stations
// retain a separate 1:1 priority, even when the central weights are edited.
export function knot({mirrored=false,scale=1}={}){
  const size=224*scale,model=blankProject('三瓣绣扣',size,size),{rig}=model;
  const point=([x,y])=>[(mirrored?224-x:x)*scale,y*scale];
  const skins=pieces.map((target,i)=>{
    const vertices=[center,tips[i],tips[(i+1)%3]].map(point);
    const inset=(u,v)=>vertices[0].map((x,k)=>x*(1-u-v)+u*vertices[1][k]+v*vertices[2][k]);
    const stripe=(points,fill)=>['path',{d:path(points.map(([u,v])=>inset(u,v))),fill}];
    model.source.svg.push(['g',{id:target},
      ['path',{d:path(vertices),fill:colors[i]}],
      stripe([[.05,.05],[.86,.05],[.05,.86]],'#f3c479'),
      stripe([[.08,.08],[.78,.08],[.08,.78]],colors[i]),
      stripe([[.22,.22],[.5,.14],[.39,.39],[.14,.5]],'#ffdd90'),
      stripe([[.26,.26],[.41,.2],[.35,.35],[.2,.41]],'#7e3440')]);
    return {id:target,target,mesh:{vertices,triangles:[[0,1,2]]}};
  });
  model.animation={duration:1,loop:false,tracks:{}};
  if(mirrored)return model;
  rig.parameters.lift={min:0,max:1,default:0};
  model.pose.lift=0;
  model.animation.tracks.lift=[[0,0,'linear'],[.625,1,'linear'],[1,0]];
  rig.skins=skins;
  rig.forms=pieces.map((target,i)=>({id:'pull-'+target,target,axes:[{parameter:'lift',keys:[0,1]}],
    keys:[{at:[1],value:{offsets:skins[i].mesh.vertices.map(()=>[4*i*scale,12*i*scale])}}]}));
  rig.sharedEdges=pieces.map((source,i)=>({id:['AB','BC','CA'][i],mode:'both',source,target:pieces[(i+1)%3],
    sourceEdge:[0,2],targetEdge:[0,1],sourceWeights:[.8,.5],targetWeights:[.2,.5]}));
  return model;
}
