// Authoring data for this drawing. Every rig change goes through the Studio command API.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {documentSession} from '../model.mjs';
import {regularCage} from '../keyforms.mjs';

const sourceHash='cfb0d52db47e6cbd559803890011eafdae0393466045fb1990b82df6c9ef4988';
function headCommands(index) {
  const head=['tail_left','tail_right','face','fringe','ahoge','ribbons','bow','mouth','eyes'];
  const bind=(kind,value)=>({op:'binding.set',kind,value}),cmds=[
    bind('bone',{id:'neckPivot',pivot:[551,453],roll:'roll',members:head}),
    bind('projection',{origin:[542,321],focal:1160,yaw:'yaw',pitch:'pitch',space:'svg-rest-user',positiveZ:'toward-viewer'})
  ];
  const planes=[
    ['face',['face'],[543,316],29,[.11,-.04]],['eyePlane',['eyes'],[552,329],46,[.22,-.04]],
    ['lips',['mouth'],[542,414],43,[.13,-.06]],['fringe',['fringe','ahoge'],[513,236],45,[.12,-.01]],
    ['bow',['bow','ribbons'],[650,168],31,[-.12,.01]],['tail',['tail_left','tail_right'],[558,300],4,[.04,-.01]],
    ['garment',['body','neck'],[554,601],7,[.035,-.02]]
  ];
  for(const [id,targets,center,depth,slope] of planes) cmds.push(bind('surface',{id,targets,center,depth,slope}));
  const children=id=>index.get(id).slice(2).filter(n=>Array.isArray(n)&&n[0]==='path').map(n=>n[1].id);
  const members=Object.fromEntries([['white','eye_whites'],['iris','irises_pupils'],['light','eye_highlights'],
    ['upper','upper_lashes'],['lower','lower_lashes']].map(([key,id])=>[key,children(id)]));
  const brows=children('eyebrows'); members.brow=[brows[0],brows[2]];
  cmds.push(bind('eye',{surface:'eyePlane',parameter:'blink',aperture:members.white[0],members,
    restUpper:[[527,324],[530,320],[535,315],[543,309],[551,305],[559,302],[566,301],[573,301],[581,302],[588,304],[594,307],[599,312]],
    closedAnchors:[[527,324,327],[566,301,313],[599,312,317]]}));
  cmds.push(bind('occlusion',{id:'far-eye-fringe',subject:'eyes',regionSurface:'eyePlane',region:[520,283,110,73],
    foreground:'fringe_9',foregroundSurface:'fringe',driver:'yaw',direction:1,start:4,full:10,evidence:'选用原稿标明「右眼旁的细前梢」的单束 alpha，限定于睁开的眼区'}));
  for (const owner of ['tail_left','tail_right','fringe','ahoge','ribbons']) {
    for (const n of index.get(owner).slice(2).filter(n=>Array.isArray(n)&&n[1]['data-spine'])) {
      const path=n[1]['data-spine'].split(/\s+/).map(p=>p.split(',').map(Number));
      const root=path[0],tip=path.at(-1),target=n[1].id;
      cmds.push(bind('strand',{target,owner,root,tip,yawGain:owner==='fringe'?.13:.22,pitchGain:.055}));
      if (owner==='ribbons') cmds.push({op:'physics-set',id:target+'-spring',target,driver:'yaw',kind:'bend',
        anchor:'strand',gain:.65,limit:13,frequency:target==='ribbons_1'?1.5:1.9,damping:.55,initial:'cycle'});
    }
  }
  return {cmds,head};
}

function costumeCommands(head) {
  const cmds=[],put=(op,value)=>cmds.push({op,value}),driven=(parameter,gain)=>[{parameter,gain}];
  put('skeleton.set',{id:'pelvis',parent:null,x:550,y:790,angle:0,length:95,drivers:{angle:driven('sway',.3)}});
  put('skeleton.set',{id:'torso',parent:'pelvis',x:0,y:-14,angle:0,length:320,drivers:{angle:driven('sway',.7)}});
  for(const [id,gain] of [['front-leg',1],['back-leg',-.6]]) {
    put('skeleton.set',{id,parent:'pelvis',x:0,y:118,angle:0,length:430,drivers:{x:driven('thigh',gain)}});
  }
  for(const [id,x,y,gain] of [['left-wrist',-198,-348,1],['right-wrist',477,-180,-.82]]) {
    put('skeleton.set',{id,parent:'torso',x,y,angle:0,length:135,drivers:{angle:driven('gesture',gain)}});
  }
  for(const target of [...head,'neck','body','arm_left','arm_right'])
    put('skin.set',{id:'body-'+target,target,weights:{torso:1}});
  for(const side of ['left','right']){
    const bone=side+'-wrist';
    put('skin.set',{id:'gesture-'+side,target:'hand_'+side,weights:{[bone]:1}});
    put('skin.set',{id:'wristband-'+side,target:'cuff_'+side+'_front',weights:{torso:.8,[bone]:.2}});
  }
  put('skin.set',{id:'thigh-sticker-surface',target:'leg_front',weights:{'front-leg':1}});
  put('skin.set',{id:'far-leg-surface',target:'leg_back',weights:{'back-leg':1}});
  const mesh=regularCage(216,740,712,370,1,2);
  put('skin.set',{id:'pleated-fabric',target:'skirt',mesh,weights:{pelvis:1}});
  const axis={parameter:'hem',keys:[-22.44,0,22.44]};
  const keys=axis.keys.filter(Boolean).map(value=>({at:[value],value:{
    offsets:mesh.vertices.map(([,y])=>[value*(y===740?0:y===1110?1:.30),0])
  }}));
  put('form.set',{id:'swing-hem',target:'skirt',axes:[axis],keys});
  return cmds;
}

function pinkCommands(index) {
  const parameters=[
    ['yaw','左右转头',-12,12,'°'],['pitch','抬头低头',-7,7,'°'],['roll','头部侧倾',-3,3,'°'],
    ['blink','睁眼一侧闭合',0,1,''],['sway','上身侧摆',-2,2,'°'],['gesture','双手腕转动',-4,4,'°'],
    ['hem','裙边横移',-22.44,22.44,'px'],['thigh','前腿横移',-16.83,16.83,'px']
  ];
  const commands=parameters.map(([id,label,min,max,unit])=>({op:'param.set',id,value:{min,max,label,unit},initial:0}));
  const {cmds,head}=headCommands(index);commands.push(...cmds,...costumeCommands(head));
  for (const [id,,min,max] of parameters) {
    let keys=id==='blink'?[[0,0],[.82,0],[1,1],[1.11,1],[1.34,0],[2.83,0],[3,1],[3.09,1],[3.33,0],[4,0]]:
      [[0,0],[1,max],[2,0],[3,min],[4,0]];
    if (['roll','hem'].includes(id)) keys=keys.map(([time,value])=>[time,-value]);
    commands.push({op:'track',name:id,keys});
  }
  return commands;
}

export function buildPink(input) {
  if (input.source.sha256!==sourceHash) throw Error('这个绑定数据需要粉发 V2 矢量原稿');
  const model={...input,version:2,title:'粉发少女 · 裙摆与发带',view:[0,0,1122,1402],
    rig:{parameters:{},bone:null,surfaces:[],eyes:[],strands:[],occlusion:[],physics:[]},
    pose:{},revision:0,history:{cursor:0,entries:[]},animation:{duration:4,tracks:{}},
    provenance:{source:'imported-svg',art:'已有完整矢量母版，191 个原 ID 保留；匿名路径由导入器分配稳定 ID',
      specified:'依原稿分组确认前腿桃心、裙面、头身和单侧睁眼归属；人为设定局部深度、腰部骨点、眼睑闭合形与动作范围',
      derived:'从 38 条源中线读取发根和梢点；由统一求值器生成裙面三角仿射、头部投影和发带弹性响应',
      unresolved:'开发回归角色，遮挡深度与补全无法由单视图唯一确定，未进行跨画师全自动识别'}};
  const session=documentSession(model),heart=session.index.get('leg_front').slice(2).find(n=>Array.isArray(n)&&n[1].fill==='url(#garment_heart_sticker)')[1].id;
  model.inspection={selected:heart,point:0,label:'前腿桃心贴饰',checks:{heart,skirt:'skirt',ribbon:'ribbons_1',face:'face'}};
  session.dispatch({op:'batch',commands:pinkCommands(session.index)});
  return model;
}

if (process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const source=process.argv[2]??fileURLToPath(new URL('./pink-costume.svgrig.json',import.meta.url)),dest=process.argv[3];
  if (!dest) throw Error('用法：node studio/examples/pink-costume.mjs 导入工程或随附工程 输出工程');
  const model=buildPink(JSON.parse(fs.readFileSync(source,'utf8')));
  fs.writeFileSync(dest,JSON.stringify(model));console.log(model.title);
}
