import fs from 'node:fs';
import path from 'node:path';
import {fields} from './ai-cues.mjs';
import {documentSession} from './model.mjs';
import {releaseDocument} from './release-document.mjs';
import {createFile,exportSdk,home,outputTemplate,phaserEntries} from './storage.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {interactionChoices,interactionProfile} from './interaction-profile.mjs';
import {interactionController,appendInteractionEvent} from './interaction-runtime.mjs';

export const interactionHelp={
  usage:'interact 角色.svgrig.json [计划.json|-] [新网页.html|--sdk 新目录]',
  files:'无计划返回候选。- 读标准输入，也可直接传 JSON。省略输出只试算。仅新建。--sdk 含 Phaser 适配和 interaction.json。',
  pointer:'true 自动匹配视线或头部，也可写 {x,y,center:[x,y],range:[rx,ry]}，坐标及半径用画稿单位。',
  action:'hit 接碰撞区或 #SVG图层，也可数组。clip 可配 track、queue、mix、mask、weight。clear 清层，wear 替换穿戴。face 或 values 可加 hold 秒。inputs 名称映射原生参数。',
  examples:[
    {pointer:true,actions:[{name:'眨眼',hit:'#eyes',face:{blink:1}}]},
    {point:'blade',compare:true,inputs:{开口:'open'},actions:[{name:'挥剑',clip:'slash'}],
      probe:{steps:[['挥剑',.35]],params:['stride']}}
  ]
};

function probe(model,profile,plan){
  const {steps=[],params=[]}=fields(plan,['steps','params'],'probe'),events=[];
  if(!Array.isArray(steps)||!Array.isArray(params)||params.some(id=>typeof id!=='string'||!Object.hasOwn(model.rig.parameters,id)))
    throw Object.assign(Error('请检查动作步骤和采样参数'),{at:'probe'});
  const actor=createInstance(loadModel(model),{physicsClock:'timeline',onEvent:e=>appendInteractionEvent(events,e)});
  try{
    const control=interactionController(actor,profile);
    steps.forEach((step,i)=>{
      try{
        if(!Array.isArray(step)||step.length!==2||!Number.isFinite(step[1])||step[1]<0)
          throw Error('步骤需要 [动作名或输入对象,推进秒数]');
        const [action,seconds]=step;
        if(typeof action==='string')control.trigger(action);
        else control.input(action);
        actor.update(seconds);
      }catch(error){error.at='probe.steps['+i+']';throw error;}
    });
    return {...control.sample(params),events};
  }finally{actor.dispose();}
}

export function interactionDocument(model,profile){
  const {config,imports}=outputTemplate('release',['interaction-page.mjs']);
  const style=fs.readFileSync(path.join(home,'interaction.css'),'utf8');
  const page='<script type="application/json" id="interaction">__PROFILE__</script>\n'+
    '<script type="module">import "studio/interaction-page.mjs";</script>';
  config.template=config.template.replace('</style>',()=>style+'</style>').replace('</body>',()=>page+'\n</body>');
  if(profile.compare||profile.actions.some(a=>a.hit?.some(id=>id.startsWith('#'))))
    config.template=config.template.replace('<main id="stage"','<main id="stage" data-svg-only');
  return releaseDocument(model,config,imports,null,profile);
}

function json(file){
  return JSON.parse(fs.readFileSync(file==='-'?0:file,'utf8').replace(/^\uFEFF/,''));
}

export function interactionCommand(file,arg,output,folder,...extra){
  if(!file||file==='-'||extra.length||!!folder!==(output==='--sdk')||output==='-'||folder==='-'||
    output&&!folder&&path.extname(output).toLowerCase()!=='.html')throw Error(interactionHelp.usage);
  const model=json(file);
  documentSession(model);
  if(arg===undefined)return interactionChoices(model);
  const spec=arg.trimStart().startsWith('{')?JSON.parse(arg):json(arg);
  const profile=interactionProfile(model,spec);
  const result={preview:!output,actions:profile.actions.map(a=>a.name),
    pointer:profile.pointer?.routes.map(r=>r.route.target),inputs:Object.keys(profile.inputs),
    compare:profile.compare,point:profile.point};
  if(spec.probe!==undefined)result.probe=probe(model,profile,spec.probe);
  if(folder){
    const sdk=exportSdk(model,folder,[...phaserEntries,'interaction-runtime.mjs']);
    createFile(path.join(folder,'interaction.json'),JSON.stringify(profile));
    return {...result,...sdk};
  }
  if(!output)return result;
  const html=interactionDocument(model,profile);
  createFile(output,html);
  return {...result,output,bytes:Buffer.byteLength(html)};
}
