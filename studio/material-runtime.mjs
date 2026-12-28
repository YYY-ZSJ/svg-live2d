import {tintTargets} from './slot-tint.mjs';
import {element,wrap} from './svg-dom.mjs';
import {materialSampler,neutralColor} from './material-sampler.mjs';

function visibleRegion(svg,node) {
  const matrix=node.getScreenCTM(),view=svg.getBoundingClientRect();
  const points=[],box=node.getBBox();
  points.push([box.x,box.y],[box.x+box.width,box.y+box.height]);
  if(matrix&&matrix.a*matrix.d-matrix.b*matrix.c!==0){
    const inverse=matrix.inverse();
    for(const x of [view.left,view.right])for(const y of [view.top,view.bottom]){
      const point=new DOMPoint(x,y).matrixTransform(inverse);points.push([point.x,point.y]);
    }
  }
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const x=Math.floor(Math.min(...xs)),y=Math.floor(Math.min(...ys));
  return {x,y,width:Math.max(1,Math.ceil(Math.max(...xs))-x),height:Math.max(1,Math.ceil(Math.max(...ys))-y)};
}

function addTransfer(filter,space){
  const transfer=element('feComponentTransfer',{'color-interpolation-filters':space});
  const channels=[...'RGBA'].map(c=>element('feFunc'+c,{type:'linear'}));
  transfer.append(...channels);filter.append(transfer);
  return channels;
}

function setTransfer(channels,coeff){
  channels?.forEach((func,i)=>{
    func.setAttribute('slope',i===3?coeff[6]:coeff[i]);
    func.setAttribute('intercept',i===3?0:coeff[i+3]);
  });
}
const neutral=coeff=>coeff.every((v,i)=>Math.abs(v-neutralColor[i])<1e-12);

export function mountMaterials(svg,model) {
  const {rig,animation}=model,linear=new Set([rig,animation,...animation.clips??[]].flatMap(owner=>(owner.materials??[]).map(r=>r.target)));
  const tints=tintTargets(model),targets=new Set([...linear,...tints]);
  const sample=materialSampler(model),objects=new Map();let next=0;
  const defs=element('defs');
  if(targets.size){defs.dataset.studioMaterials='';svg.append(defs);}
  function holdersFor(node) {
    const outer=wrap(node),inner=wrap(node);return {outer,inner};
  }
  function bind(target){
    const holders=[holdersFor(svg.getElementById(target))];
    let id;do{id='studio-material-'+(++next);}while(svg.getElementById(id));
    const filter=element('filter',{id,filterUnits:'userSpaceOnUse','color-interpolation-filters':'linearRGB'});
    const tint=tints.has(target)?addTransfer(filter,'sRGB'):null;
    const channels=linear.has(target)?addTransfer(filter,'linearRGB'):null;
    defs.append(filter);return {holders,filter,channels,tint,id};
  }
  for(const target of targets)objects.set(target,bind(target));
  // A native use clones the referenced node, excluding its original parent. Its own author color,
  // selectors, opacity and filter still belong to that instance and must not be copied from the prototype.
  for(const use of svg.querySelectorAll('use')){
    const ref=use.getAttribute('href')??use.getAttributeNS('http://www.w3.org/1999/xlink','href');
    if(ref?.startsWith('#')&&objects.has(ref.slice(1)))objects.get(ref.slice(1)).holders.push(holdersFor(use));
  }
  const restore=()=>{
    for(const {holders} of objects.values())for(const {outer,inner} of holders){
      outer.removeAttribute('filter');outer.removeAttribute('transform');inner.removeAttribute('transform');
    }
  };
  function alignFilter({outer,inner},view){
    // Composite in viewport pixels. Filtering in a tilted bone's axes rasterizes once there and
    // again after rotation. Using inverse pairs keeps the artwork in its own authored coordinates.
    const parent=outer.parentElement.getScreenCTM();
    if(!parent||!Number.isFinite(parent.inverse().a))return;
    const pixel=new DOMMatrix().translate(view.left,view.top),back=pixel.inverse().multiply(parent);
    const write=(node,m)=>node.setAttribute('transform','matrix('+[m.a,m.b,m.c,m.d,m.e,m.f].join(' ')+')');
    write(outer,back.inverse());write(inner,back);
  }
  function draw(pose,context,slotTints){
    const report=Object.create(null),materials=sample(pose,context);
    for(const [target,r] of objects){
      const coeff=materials.get(target)??neutralColor,tint=slotTints?.[target]??neutralColor;
      if(materials.has(target))report[target]={multiply:coeff.slice(0,3),add:coeff.slice(3,6),alpha:coeff[6]};
      if(neutral(coeff)&&neutral(tint))continue;
      const {holders,filter,channels}=r;
      const viewport=svg.getBoundingClientRect();
      for(const pair of holders)alignFilter(pair,viewport);
      const boxes=holders.map(h=>visibleRegion(svg,h.outer)),x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));
      const width=Math.max(...boxes.map(b=>b.x+b.width))-x,height=Math.max(...boxes.map(b=>b.y+b.height))-y;
      for(const [key,value] of Object.entries({x,y,width,height}))filter.setAttribute(key,value);
      setTransfer(r.tint,tint);setTransfer(channels,coeff);
      for(const {outer} of holders)outer.setAttribute('filter','url(#'+r.id+')');
    }
    return report;
  }
  return {restore,draw};
}
