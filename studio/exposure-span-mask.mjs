import {at} from './geometry.mjs';
import {listSplice,nodePath,removeValue,setValue} from './change-data.mjs';
import {validNewId} from './vector-references.mjs';
import {digestText} from './resource-digest.mjs';

const maskUrl=(id,side)=>'url(#'+id+'-'+side+')';
const fingerprint=nodes=>digestText(JSON.stringify(nodes));

function masksFor(id,box,roi,map,pitch){
  const [x,y,w,h]=box;
  const region={maskUnits:'userSpaceOnUse','mask-type':'alpha',x:String(x),y:String(y),width:String(w),height:String(h)};
  const contour=points=>'M'+points.map(p=>p.join(' ')).join('L')+'Z';
  const cut=contour(roi.map(point=>at(map,point)));
  const outer=contour([[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);
  // Keep a one-cell overlap on the retained side. Two independent antialiased edges
  // would otherwise make a translucent seam even on an opaque garment.
  const overlap=['path',{d:contour(roi),transform:'matrix('+map.join(' ')+')',fill:'none',
    stroke:'white','stroke-width':String(2*pitch),'stroke-linejoin':'round'}];
  return ['defs',{id:id+'-defs'},
    ['mask',{...region,id:id+'-outside'},['path',{d:outer+cut,fill:'white','fill-rule':'evenodd',stroke:'none'}],overlap],
    ['mask',{...region,id:id+'-inside'},['path',{d:cut,fill:'white',stroke:'none'}]]];
}

export function applySpanMask(model,index,record,proposal){
  const {id,target,d,backToMaterial,spanWindow:box}=proposal,attrs=index.get(target)[1];
  if(record.rule.contourMode!=='source-span'||record.rule.outline||proposal.outline||proposal.paintBox||
     proposal.paintBinding?.kind!=='color'||Object.hasOwn(attrs,'mask')||!Array.isArray(box)||
     box.length!==4||!box.every(Number.isFinite)||box[2]<=0||box[3]<=0)
    throw Error('局部曲线补绘需要单一实色材质和有效的遮罩范围');
  for(const suffix of ['','-defs','-inside','-outside'])validNewId(index,id+suffix);
  const path=nodePath(model,target),defs=masksFor(id,box,record.rule.roi,backToMaterial,record.grid.unitsPerPixel);
  const nodes=[defs,['path',{...attrs,id,d,mask:maskUrl(id,'inside')}]];
  record.objects=nodes.map(n=>n[1].id);
  record.contour.localSpan={window:box,sha256:fingerprint(nodes)};
  return [setValue(model,[...path,1,'mask'],maskUrl(id,'outside')),listSplice(model,path.slice(0,-1),path.at(-1)+1,0,nodes)];
}

export function releaseSpanMask(model,index,record){
  const {material}=record.rule,node=index.get(material),id=record.id+'-completion';
  if(node[1].mask!==maskUrl(id,'outside')||node[1].d!==record.contour.beforeD||
     fingerprint(record.objects.map(key=>index.get(key)))!==record.contour.localSpan.sha256)
    throw Error('局部补绘或源轮廓又被编辑，请先撤销相关修改 '+id);
  return removeValue(model,[...nodePath(model,material),1,'mask']);
}
