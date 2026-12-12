import {pointsOf} from './path-data.mjs';
import {sourceSpaces} from './binding-anchors.mjs';
import {at} from './geometry.mjs';
import {sourceFingerprint} from './source-identity.mjs';

const resources=new Set(['defs','mask','clipPath','symbol','pattern','metadata','style','title','desc']);
const drawable=new Set(['path','circle','ellipse','rect','polygon','polyline','line','image','use','text']);
const cues=[
  ['hair',/hair|fringe|bangs|ahoge|pony[ _-]?tail|发束|头发|刘海|鬓|发缕|马尾|长发|后发|发辫/i],
  ['clothing',/skirt|clothes|dress|coat|shirt|cuff|sleeve|scarf|bandage|pants|裙|衣|袖|绷带|围巾/i],
  ['accessory',/ribbon|bow|pendant|belt|necklace|buckle|shoe|hat|饰|吊坠|领结|鞋|帽/i],
  ['face',/face|eye|lash|iris|pupil|brow|(?:^|[^a-z])lips?(?![a-z])|mouth|鼻|眼|眉|脸|口|嘴/i],
  ['skin',/hand|arm|leg|neck|finger|foot|thigh|肩|手|臂|腿|脚|颈/i],
  ['body',/body|torso|躯干|身体/i]
];
const nums=s=>(s??'').match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/ig)?.map(Number)??[];
function localPoints(tag,a) {
  if(tag==='path')return pointsOf(a.d??'').map(p=>[p.x,p.y]);
  if(tag==='line')return [[+a.x1||0,+a.y1||0],[+a.x2||0,+a.y2||0]];
  if(tag==='polyline'||tag==='polygon'){const v=nums(a.points);return v.flatMap((x,i)=>i%2===0&&i+1<v.length?[[x,v[i+1]]]:[]);}
  if(tag==='rect'||tag==='image'){const x=+a.x||0,y=+a.y||0;return [[x,y],[x+(+a.width||0),y],[x,y+(+a.height||0)],[x+(+a.width||0),y+(+a.height||0)]];}
  if(tag==='ellipse'||tag==='circle'){const x=+a.cx||0,y=+a.cy||0,rx=+(a.rx??a.r)||0,ry=+(a.ry??a.r)||0;return [[x-rx,y-ry],[x+rx,y-ry],[x-rx,y+ry],[x+rx,y+ry]];}
  return [];
}
function encompass(a,b) {
  if(!a)return b;if(!b)return a;
  return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])];
}
export function svgStructure(model) {
  const parts=[],connections=[],spaces=sourceSpaces(model.source.svg);
  function scan(node,owner) {
    if(!Array.isArray(node))return null;
    const [tag,a]=node;if(resources.has(tag))return null;
    let part=null,bounds=null;
    const name=/^native-[a-z]+-\d+$/i.test(a.id)&&a.id.startsWith('native-'+tag+'-')?'':a.id;
    const label=[a['inkscape:label'],a['aria-label'],name].filter(Boolean).join(' '),spine=nums(a['data-spine']);
    const words=label.replace(/([a-z])([A-Z])/g,'$1 $2');
    const cue=cues.find(([,re])=>re.test(words));
    if(a.id && (tag==='g'||drawable.has(tag)) && (cue||spine.length>=4||(!owner&&drawable.has(tag)))) {
      const kind=cue?.[0]??(spine.length>=4?'strand':'unknown');
      part={id:a.id,kind,owner:owner?.id??null,targets:[a.id],visible:{source:'svg',targets:[a.id]},
        completion:{targets:[],basis:'unknown'},status:kind==='unknown'?'unknown':'candidate',
        confidence:cue?(spine.length>=4?.94:.78):(spine.length>=4?.65:0),
        evidence:cue?['source-label: '+label]:[spine.length>=4?'source-centerline':'source-geometry-only']};
      parts.push(part);
      if(spine.length>=4){
        const matrix=spaces.get(a.id).local,localRoot=spine.slice(0,2),localTip=spine.slice(-2);
        part.axis={root:at(matrix,localRoot),tip:at(matrix,localTip),basis:'source-centerline'};
        connections.push({id:'root/'+a.id,type:'root',part:a.id,owner:owner?.id??null,position:part.axis.root,evidence:'source-centerline',status:'candidate'});
      }
    }
    if(a.id&&drawable.has(tag)){
      const m=spaces.get(a.id).local;
      for(const point of localPoints(tag,a)){const [x,y]=at(m,point);bounds=encompass(bounds,[x,y,x,y]);}
    }
    for(const child of node.slice(2))bounds=encompass(bounds,scan(child,part??owner));
    if(part&&bounds)part.bounds=bounds;
    return bounds;
  }
  scan(model.source.svg,null);
  return {schema:1,sourceHash:model.source.sha256,sourceFingerprint:sourceFingerprint(model),sourceRevision:model.revision,space:'svg-rest-user',method:'svg-labels-and-geometry',parts,connections,occlusion:[],joints:[],
    assumptions:['源分组和名称提供候选语义；静止绘序只对原姿态有效','控制点包围范围仅用于初始化，隐藏轮廓未经确认']};
}
