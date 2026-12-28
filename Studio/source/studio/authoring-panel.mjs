import {mountViewShapePanel} from './view-shape-panel.mjs';
import {mountProjectionPanel} from './projection-panel.mjs';
import {mountGazePanel} from './gaze-panel.mjs';
import {bindingTypes,bindingId} from './rig-check.mjs';

export function mountAuthoringPanel(ctx) {
  const {host,model,selected,dispatch,notify,preview,restore}=ctx;
  const section=document.createElement('details');
  section.innerHTML='<summary>参数、附着与遮挡</summary><label>绑定类型<select data-kind></select></label><label>已有配置<select data-entry></select></label><label>可编辑命令<textarea rows="8" spellcheck="false"></textarea></label><div class="commands"><button data-new>新建</button><button data-preview>预览草案</button><button data-restore>返回文档</button><button data-apply>提交</button><button data-remove>删除配置</button><button data-fit>从眼白拟合门限</button><button data-rebind>按现有轮廓重绑</button></div>';
  host.append(section);
  const find=s=>section.querySelector(s),kind=find('[data-kind]'),entry=find('[data-entry]'),input=find('textarea');
  const labels={parameter:'参数',bone:'旋转控制与成员',projection:'视角投影',surface:'表面与父级',eye:'眼睑与眼白',strand:'发束与发根',occlusion:'区域遮挡',island:'绘制分区'};
  for (const [id,label] of Object.entries(labels)) kind.add(new Option(label,id));
  function records() {
    const r=model().rig,k=kind.value;
    if(k==='parameter') return Object.entries(r.parameters);
    const {field,key}=bindingTypes[k];
    return key?(r[field]??[]).map(s=>[bindingId(k,s),s]):r[field]?[[k,r[field]]]:[];
  }
  const show=c=>{input.value=JSON.stringify(c,null,2);};
  function pick() {
    const k=kind.value,chosen=records().find(([id])=>id===entry.value);
    if(!chosen) {template();return;}
    const [id,value]=chosen;
    show(k==='parameter'?{op:'param.set',id,value,initial:model().pose[id]}:{op:'binding.set',kind:k,value});
  }
  function template(){
    const k=kind.value,m=model(),r=m.rig,id=selected()??'',p=Object.keys(r.parameters),[x,y,w,h]=m.view,center=[x+w/2,y+h/2];
    const s=r.surfaces[0]?.id??'surface1';
    if(k==='parameter') return show({op:'param.set',id:'turn',value:{label:'旋转',min:-20,max:20,unit:'°'},initial:0});
    const values={bone:{id:'head',pivot:center,members:[id],roll:p[0]??'turn'},
      projection:{origin:center,focal:Math.max(w,h)*2,yaw:p[0]??'yaw',pitch:p[1]??'pitch'},
      surface:{id:'surface1',targets:[id],center,depth:0,slope:[0,0]},
      strand:{target:id,root:center,tip:[center[0],center[1]+h/8],yawGain:.25,pitchGain:.1},
      eye:{surface:s,parameter:'blink',aperture:id,members:{white:[id],upper:[],iris:[],light:[],lower:[],brow:[]},restUpper:[],closedAnchors:[]},
      occlusion:{id:'localCover',subject:id,foreground:'',regionSurface:s,foregroundSurface:'',region:[x,y,w/2,h/2],driver:p[0]??'yaw',direction:1,start:0,full:10},
      island:{parent:id,surfaces:[s]}};
    show({op:'binding.set',kind:k,value:values[k]});
  }
  function refresh(){
    const previous=entry.value;
    entry.replaceChildren(...records().map(([id])=>new Option(id,id)));
    if([...entry.options].some(o=>o.value===previous))entry.value=previous;
    find('[data-rebind]').hidden=!['eye','strand'].includes(kind.value);
    find('[data-remove]').disabled=!entry.length;find('[data-fit]').hidden=kind.value!=='eye';
  }
  const run=fn=>async()=>{try{await fn();}catch(e){notify(e.message);}};
  kind.onchange=()=>{refresh();pick();};entry.onchange=pick;
  find('[data-new]').onclick=template;
  find('[data-apply]').onclick=run(()=>dispatch(JSON.parse(input.value)));
  find('[data-preview]').onclick=run(()=>preview(JSON.parse(input.value)));
  find('[data-restore]').onclick=run(restore);
  find('[data-fit]').onclick=run(()=>dispatch({op:'binding.fitEye',value:JSON.parse(input.value).value}));
  find('[data-rebind]').onclick=run(()=>dispatch({op:'binding.rebind',kind:kind.value,id:entry.value}));
  find('[data-remove]').onclick=run(()=>dispatch(kind.value==='parameter'?{op:'param.remove',id:entry.value}:{op:'binding.remove',kind:kind.value,id:entry.value}));
  refresh();pick();const gaze=mountGazePanel(ctx),projections=mountProjectionPanel(ctx),shapes=mountViewShapePanel(ctx);return ()=>{refresh();gaze();projections();shapes();};
}
