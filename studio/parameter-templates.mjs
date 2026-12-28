import {cubismParameters} from './cubism-parameters.mjs';
import {channelId} from './parameter-id.mjs';

const avatar=[
  ['head','头部',[['yaw','头部左右',-1],['pitch','俯仰',-1],['roll','倾斜',-30,30]]],
  ['eyes','视线与眼睑',[['gazeX','视线左右',-1],['gazeY','视线上下',-1],['blinkL','左眼闭合'],['blinkR','右眼闭合']]],
  ['mouth','表情与口型',[['joy','微笑'],['open','开口'],['wide','展唇'],['round','圆唇'],['closed','闭唇']]],
  ['body','身体',[['bodyX','身体左右',-1],['bodyY','身体俯仰',-1],['bodyZ','身体倾斜',-1],['breath','呼吸']]]
];
const action=[
  ['walk','位移与步态',[['stride','步幅',-25,25],['lean','重心',-1],['plantL','左足着地'],['plantR','右足着地']]],
  ['arms','上肢控制',[['reachL','左手伸展'],['reachR','右手伸展'],['gripL','左手抓握'],['gripR','右手抓握']]],
  ['costume','服饰控制',[['wind','风向',-1],['swing','摆幅'],['gravity','重力系数']]]
];

function standard(){
  const rows=Object.entries(cubismParameters).map(([id,[label,[min,max],,,rest]])=>[id,label,min,max,rest]);
  return [['standard','标准参数',rows]];
}

export function templateCommands(model,kind){
  const template=kind==='avatar'?avatar:kind==='action'?action:kind==='standard'?standard():null;
  if(!template)throw Error('未知参数模板');
  const commands=[],skipped=[],created=[],{parameters,parameterGroups=[]}=model.rig;
  for(const [id,label,items] of template){
    const group=parameterGroups.find(g=>g.id===id);
    const ids=new Set(group?.members);
    for(const [key,title,min=0,max=1,rest=0] of items){
      const found=channelId(parameters,key)??(Object.hasOwn(parameters,key)?key:null);
      ids.add(found??key);
      if(found){skipped.push(found);continue;}
      commands.push({op:'param.set',id:key,value:{label:title,min,max,default:rest}});created.push(key);
    }
    if(ids.size!==group?.members.length)commands.push({op:'param.group',id,label:group?.label??label,members:[...ids]});
  }
  return {command:{op:'batch',commands},skipped,created};
}
