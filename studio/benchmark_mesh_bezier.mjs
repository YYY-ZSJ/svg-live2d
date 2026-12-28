// Run from a Git checkout with node studio/benchmark_mesh_bezier.mjs [project.json target-id [into-json]].
// An optional six-number SVG matrix reproduces the browser's measured local-space rounding.
// Only the curve compiler changes. Browser layout, drawing, warm frames and GPU work are outside this timer.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {unit,invert} from './geometry.mjs';
import {facesFor} from './skin-topology.mjs';
import {pathSegments} from './path-data.mjs';
import * as current from './mesh-bezier.mjs';

const baseline='a300ad299499f308d5881d6ec6f5f526b3beb852',baseUrl=new URL('.',import.meta.url);
const source=execFileSync('git',['show',baseline+':studio/mesh-bezier.mjs'],{cwd:fileURLToPath(baseUrl),encoding:'utf8'});
const code=source.replace(/from '\.\/([^']+)'/g,(_,file)=>'from '+JSON.stringify(new URL(file,baseUrl).href));
const frozen=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const compilers=[frozen,current];

function cage(n,bent=false){
  const vertices=[],triangles=[];
  for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){
    const i=vertices.length,j=i+n+1;
    const warp=t=>bent&&x*y*(x-n)*(y-n)?Math.sin(i+t)*.3:0;
    vertices.push([(x+warp(2))*100/n,(y+warp(0))*100/n]);
    if(x<n&&y<n)triangles.push([i,i+1,j+1],[i,j+1,j]);
  }
  return {vertices,triangles};
}

const marks=Array.from({length:18},(_,i)=>{
  const x=5+(i*131)%83,y=4+(i*17)%83;
  return 'M'+x+' '+y+'c-1 2 3 5 5 3q1 -3 -2 -5Z';
}).join('');

function projectCase(file,id,matrix){
  const model=JSON.parse(readFileSync(file,'utf8'));
  const skin=model.rig.skins?.find(s=>s.target===id&&s.mesh);
  function find(node){
    if(!Array.isArray(node))return;
    if(node[1].id===id)return node;
    for(const child of node.slice(2)){const picked=find(child);if(picked)return picked;}
  }
  const node=find(model.source.svg);
  const paths=node?.[0]==='g'?node.slice(2):[node];
  if(!skin||!paths.length||paths.some(p=>p?.[0]!=='path'||(p!==node&&p[1].transform)))
    throw Error('请指定直接绑定网格的路径或只含无独立变换路径的组');
  const into=matrix?JSON.parse(matrix):unit;
  if(!Array.isArray(into)||into.length!==6||!into.every(Number.isFinite))throw Error('into 应为六个有限数值的数组');
  return {name:id,mesh:skin.mesh,paths:paths.map(p=>p[1].d),into,source:model.source.sha256};
}

function verify(pieces,triangles,back){
  assert.deepEqual(pieces[1],pieces[0]);
  const digest=createHash('sha256');
  for(const matrices of [triangles.map(()=>unit),triangles.map((_,i)=>[1,i*.0001,-.015,1,i%11,-i%5])]){
    for(let j=0;j<pieces[0].length;j++){
      const lines=compilers.map((m,i)=>m.drawMaterialPath(pieces[i][j],matrices,back));
      assert.equal(lines[1],lines[0]);
      digest.update(lines[0]);
    }
  }
  return digest.digest('hex');
}

function timed({name,mesh,paths,into=unit,source},rounds){
  const compile=i=>{
    const run=compilers[i].materialPathCompiler(mesh);
    return paths.map(d=>run(d,into));
  };
  const pieces=compilers.map((_,i)=>compile(i));
  const drawing=verify(pieces,mesh.triangles,invert(into));
  const sizes=pieces[0].map(p=>p.length);
  const samples=[[],[]];
  for(let pass=0;pass<rounds;pass++)for(const index of [pass%2,1-pass%2]){
    const t=performance.now(),assembled=compile(index);
    samples[index].push(+(performance.now()-t).toFixed(3));
    assert.deepEqual(assembled.map(p=>p.length),sizes);
  }
  const [before,after]=samples.map(a=>[...a].sort((a,b)=>a-b)[Math.floor(rounds/2)]);
  return {name,source,into,paths:paths.length,segments:paths.reduce((n,d)=>n+pathSegments(d).length,0),
    triangles:mesh.triangles.length,edges:facesFor(mesh.triangles).size,pieces:sizes.reduce((n,v)=>n+v,0),
    drawing,ms:samples,medianMs:[before,after],speedup:+(before/after).toFixed(2)};
}

function edgeCases(mesh){
  const compiles=compilers.map(m=>m.materialPathCompiler(mesh));
  const paths=['M0 0L100 100Z','M25 49.999999999C25 30 40 70 99 51Z','M1 25Q50 75 99 25Z',
    'M0 25L80 25.000000001L100 25Z','M-2 4L20 22Z','M2 3Q6 -50 33 8Z',
    'M21 20L39 20Z','M41 40.6 C43 43.7 45 44.3 47 47.4Z','M10 10L10 10ZM9 4Q6 4 6 4Z'];
  function result(compile,d){
    try{return compile(d);}
    catch(e){return {error:e.message};}
  }
  for(const d of paths)assert.deepEqual(result(compiles[1],d),result(compiles[0],d));
  return paths.length;
}

const checked=edgeCases(cage(4))+edgeCases(cage(10))+edgeCases(cage(10,true));
const cases=[{name:'tiny',mesh:cage(1)},{name:'grid',mesh:cage(8)},{name:'skew',mesh:cage(10,true)}]
  .map(item=>({...item,paths:[marks]}));
const [file,id,matrix]=process.argv.slice(2);
if(file)cases.push(projectCase(file,id,matrix));
const results=cases.map(c=>timed(c,c.source?5:11));
console.log(JSON.stringify({baseline,edgeCases:checked,node:process.version,metric:'fresh compiler and path, alternating order after one warmup',results}));
