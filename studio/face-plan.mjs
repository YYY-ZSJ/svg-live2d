import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {home,createFile} from './storage.mjs';
import {documentSession} from './model.mjs';
import {faceMapping} from './face-response.mjs';
import {faceCandidates} from './face-parts-panel.mjs';
export {faceRecipe} from './face-recipe.mjs';
import {turnGroups,faceRecipe} from './face-recipe.mjs';
import {eyeCandidates} from './face-eyes.mjs';

export const facePlanHelp={
  usage:'face-plan <分层.svg|角色.svgrig.json> [计划.json|-] [新角色.svgrig.json]',
  files:'无计划查看角色与图层候选。- 读 stdin。省略输出只试算，指定输出只新建文件。所有修改合并为一次撤销。SVG 复用 Python 导入器。',
  layers:'turn 可填 true 或 {parts:{face:"face",eye:["eyeL","eyeR"]}}。eyes:true 匹配 whiteL、irisL 等命名，也可写 {L:{white:"w",iris:"i"}}。mouth 用独立图层，roll 用整头组。',
  blink:'眨眼用独立眼白 path、椭圆 ellipse 或圆 circle。例 {eyes:{L:{white:"whiteL",rim:"rimL",iris:"irisL",upper:"lashL"}}}，可省略厚边外圈 rim 或上睫毛 upper。white 多片同裁，首片决定眼窗。rim 独立合眼。',
  lash:{use:'生成眼线。无上睫的静态眼窗可用 lash，沿上缘生成等宽路径和可编辑的形变键。before 可指定同级前景 ID。转头请驱动整个眼组。左右分别填 blink:"blinkL" 和 blink:"blinkR" 可独立控制。',
    do:{head:{eyes:{L:{white:'whiteL',iris:'irisL',lash:{id:'edgeL',stroke:'#342334',width:4}}}}}},
  gaze:'视线写 gaze:[4,2]。复用原有双轴用 gaze:{x:"gaze",y:"pitch",travel:[4,2]}。旧瞳孔平移须先核对，避免重复驱动。',
  sample:'第一例对应 studio/examples/face-plan.svg，第二例只调整已绑眼球的行程。',
  examples:[{turn:true,roll:'portrait',eyes:true,gaze:true,mouth:'mouth'},{gaze:[4,2]}]
};

function json(file){
  return JSON.parse(fs.readFileSync(file==='-'?0:file,'utf8').replace(/^\uFEFF/,''));
}

export function readSource(file,{reimport=false}={}){
  if(path.extname(file).toLowerCase()!=='.svg')return json(file);
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'studio-face-'));
  try{
    const dest=path.join(folder,'base.json');
    const args=['-B','-X','utf8',path.join(home,'import_svg.py'),path.resolve(file),dest];
    if(reimport)args.push('--for-reimport');
    const p=spawnSync(process.env.PYTHON??'python',args,{encoding:'utf8'});
    if(p.error)throw p.error;
    if(p.status!==0)throw Error(p.stderr.trim().split('\n').at(-1)||'SVG 导入失败');
    return json(dest);
  }finally{fs.rmSync(folder,{recursive:true,force:true});}
}

function brief(model){
  const {rig,revision}=model;
  return {revision,forms:rig.forms?.length??0,eyes:rig.eyes.length,gaze:(rig.gazes??[]).map(g=>g.travel),
    channels:faceMapping(rig.parameters),groups:turnGroups(rig)};
}

function suggestions(model,rows){
  const parts=rows.filter(r=>r.role),limit=12;
  const result=brief(model);
  result.parts=parts.slice(0,limit).map(r=>[r.role,r.target]);
  if(parts.length>limit)result.truncated=true;
  if(!model.rig.eyes.length)result.eyesFound=eyeCandidates(rows);
  return result;
}

export function facePlanCommand(file,arg,output,...extra){
  if(!file||file==='-'||extra.length||output==='-'||(!arg&&output))throw Error(facePlanHelp.usage);
  const model=readSource(file),session=documentSession(model);
  if(!arg)return suggestions(model,faceCandidates(model.source.svg));
  const spec=arg.trimStart().startsWith('{')?JSON.parse(arg):json(arg);
  const {command,locations,summary}=faceRecipe(session,spec);
  try{session.dispatch(command);}
  catch(error){error.at??=locations[error.commandIndex];throw error;}
  const result={...brief(model),...summary,commands:command.commands.length,preview:!output,output};
  if(output)createFile(output,JSON.stringify(model));
  return result;
}
