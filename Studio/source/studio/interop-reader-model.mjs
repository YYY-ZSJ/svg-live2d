import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareImport} from './interop.mjs';

const fmt='spine-4.2';
// One numeric placeholder per image. Never load character artwork for interoperability checks.
export function measureModel(src,origin,settings={}){
  const m=blankProject('数值测量',1024,1024);
  const options={...settings,origin,animation:false,attachments:{},skinAttachments:{},meshBounds:{}};
  let n=0;
  for(const skin of src.skins??[]){
    const mapping=skin.name==='default'?options.attachments:options.skinAttachments[skin.name]={};
    for(const [slot,objects] of Object.entries(skin.attachments??{})){
      const targets=mapping[slot]={};
      for(const [key,v] of Object.entries(objects)){
        if(!['mesh','linkedmesh','region'].includes(v.type??'region'))continue;
        const id=targets[key]='probe-'+(++n);
        m.source.svg.push(['rect',{id,width:'1',height:'1'}]);
        options.meshBounds[id]=[0,0,v.width||1,v.height||1];
      }
    }
  }
  const plan=prepareImport(m,fmt,src,options);
  documentSession(m).dispatch(plan.command);
  return {model:documentSession(JSON.parse(JSON.stringify(m))).model,imported:plan.report};
}
