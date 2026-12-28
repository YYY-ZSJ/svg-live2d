import {element} from './svg-dom.mjs';

const opaque='1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0 1';
const black='0 0 0 0 0   0 0 0 0 0   0 0 0 0 0   0 0 0 1 0';

// Draw both layers into adjacent regions of SourceGraphic. Local feImage references
// can drop group opacity and masks in browser SVG image mode.
export function partFilter(id,width,height,{mode='normal',alphaMode='over'}){
  const area={x:0,y:0,width,height};
  const f=element('filter',{id,...area,width:2*width,filterUnits:'userSpaceOnUse',
    primitiveUnits:'userSpaceOnUse','color-interpolation-filters':'sRGB'});
  let index=0;
  function op(kind,attrs){
    const result='v'+(++index);
    f.append(element(kind,{...area,...attrs,result}));return result;
  }
  const compose=(a,b,operator)=>op('feComposite',{in:a,in2:b,operator});
  const sum=(a,b,k2=1,k3=1,k4=0)=>op('feComposite',{in:a,in2:b,operator:'arithmetic',k2,k3,k4});
  const mask=(a,b)=>compose(a,b,'in');
  const rgb=(a,values=opaque)=>op('feColorMatrix',{in:a,type:'matrix',values});
  const d=op('feOffset',{in:'SourceGraphic'}),s=op('feOffset',{in:'SourceGraphic',dx:-width});
  if(alphaMode==='out'){compose(d,s,'out');return f;}
  if(alphaMode==='atop'&&mode==='normal'){compose(s,d,'atop');return f;}

  // Partition the two coverages into source-only, backdrop-only and overlap.
  const overlap=alphaMode==='conjoint'?sum(s,sum(s,d,1,-1),1,-1):
    alphaMode==='disjoint'?sum(s,d,1,1,-1):mask(s,d);
  const left=alphaMode==='atop'?null:sum(s,overlap,1,-1);
  const right=sum(d,overlap,1,-1);
  const S=rgb(s),D=rgb(d);
  if(mode==='add-glow'){
    const source=alphaMode==='atop'?mask(s,d):s;
    const total=sum(source,d),coverage=left?sum(left,d):d;
    const excess=rgb(sum(total,coverage,1,-1),black);
    sum(total,excess,1,-1);return f;
  }
  function blend(){
    switch(mode){
      case 'normal':return S;
      case 'add':return sum(S,D);
      case 'linear-burn':return sum(S,D,1,1,-1);
      case 'linear-light':return sum(S,D,2,1,-1);
      default:return op('feBlend',{in:S,in2:D,mode});
    }
  }
  const base=mask(D,right),joint=mask(blend(),overlap);
  sum(left?sum(base,mask(S,left)):base,joint);
  return f;
}
