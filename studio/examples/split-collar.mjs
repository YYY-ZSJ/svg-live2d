import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {collar} from '../example-collar.mjs';
import {documentSession} from '../model.mjs';
import {indexTree,svgXml} from '../document-read.mjs';

function accent(s,id,target,vertex){
  const skin=s.model.rig.skins.find(row=>row.id===target);
  const frame=value=>skin.mesh.vertices.map((_,i)=>[0,i===vertex?value:0]);
  s.dispatch({op:'property-set',id,value:{kind:'deform',target,channel:'offsets',
    keys:[[0,frame(0)],[1,frame(3.5),'smooth'],[2.5,frame(-1.5)],[4,frame(0)]]}});
}

// The two artists refined different rim segments. The new collar also has
// an existing deformation and locked root weights that must survive the copy.
export function splitCollar(){
  const donor=documentSession(collar()),target=documentSession(collar({starter:true}));
  const [a,b]=donor.model.rig.skins;
  const seam=structuredClone(donor.model.rig.sharedEdges[0]);
  seam.weights=seam.sourceEdge.map((_,i)=>i===7?.9:1);
  seam.sourceInfluence=a.mesh.vertices.map((_,i)=>i===28?.25:i===17?.71:1);
  seam.targetInfluence=b.mesh.vertices.map((_,i)=>i===7?.5:i===10?.6:1);
  donor.dispatch({op:'seam.set',value:seam});
  accent(donor,'nod','neck',33);
  for(const [id,edge,t] of [['neck',[27,28],.45],['stand',[6,7],.35]])
    target.dispatch({op:'skin.topology',id,action:'splitEdge',edge,t});
  target.dispatch({op:'skin.lock',id:'stand',bone:'chest',vertices:[0,1,20],locked:true});
  accent(target,'keep-hem','stand',0);

  const revised=structuredClone(target.model.source.svg);
  const band=indexTree(revised).get('stand');
  band[1].id='cinnabar';
  band[2][1].fill='#6e2940';
  band[4][1].fill='#da7260';
  band.push(['path',{id:'clasp-glint',fill:'#fff0bf',d:'M202 364L207 371L202 378L197 371Z'}]);
  return {source:donor.model,base:target.model,revised};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const folder=process.argv[2];
  if(!folder)throw Error('请指定空的示例目录');
  mkdirSync(folder,{recursive:true});
  const {source,base,revised}=splitCollar();
  const write=(name,data)=>writeFileSync(join(folder,name),data,{flag:'wx'});
  write('old.json',JSON.stringify(source));
  write('draft.json',JSON.stringify(base));
  write('trim.svg',svgXml(revised));
}
