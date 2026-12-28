import {element} from './svg-dom.mjs';
import {exposureBounds} from './exposure-grid.mjs';
import {exportSamples} from './export-media.mjs';

// Generate a small editable set for one contact, without changing the timeline.
export function limitPoses(parameters,axes,rest={}){
  const ids=[...new Set(axes.filter(Boolean))];
  if(!ids.length)throw Error('请选择与接触区域有关的参数');
  const poses={},edges=[];
  for(const id of ids){
    const {min,max,default:value}=parameters[id];
    const neutral=rest[id]??value??Math.max(min,Math.min(0,max));
    const ends=[...new Set([min,max])].filter(n=>n!==neutral);
    for(const n of ends)poses[id+'='+n]={[id]:n};
    edges.push(ends);
  }
  if(ids.length===2){
    const [a,b]=ids;
    for(const x of edges[0])for(const y of edges[1])poses[a+'='+x+' · '+b+'='+y]={[a]:x,[b]:y};
  }
  return poses;
}

export function mountExposureRange({field,action,model,observe,clearReport}){
  const axes=[field('axis-a'),field('axis-b')],input=field('poses');
  const selectable=()=>Object.keys(model().rig.parameters)
    .filter(id=>!model().rig.parameterDrivers?.some(d=>d.target===id));
  function add(entries){
    const existing=JSON.parse(input.value.trim()||'{}');
    if(!existing||Array.isArray(existing)||typeof existing!=='object')throw Error('请按名称填写极限姿态');
    for(const [name,values] of Object.entries(entries)){
      if(Object.hasOwn(existing,name)&&JSON.stringify(existing[name])!==JSON.stringify(values))
        throw Error('已有同名姿态，请先改名或删除 '+name);
    }
    input.value=JSON.stringify({...existing,...entries},null,2);
    clearReport();
  }
  action('limits',()=>add(limitPoses(model().rig.parameters,axes.map(a=>a.value),JSON.parse(field('rest').value.trim()||'{}'))));
  action('frames',()=>{
    const times=exportSamples(model().animation.duration,{fps:field('fps').valueAsNumber,includeEnd:true});
    field('times').value=times.join(', ');
    clearReport();
  });
  action('capture-pose',()=>{
    const name=field('pose-name').value.trim(),pose=observe().pose;
    if(!name)throw Error('请为当前参数组合命名');
    const values=Object.fromEntries(selectable().map(id=>[id,pose[id]]).filter(([,v])=>Number.isFinite(v)));
    if(!Object.keys(values).length)throw Error('工程中没有可独立控制的参数');
    add({[name]:values});field('pose-name').value='';
  });
  return ()=>{
    const ids=selectable();
    for(const axis of axes){
      const previous=axis.value;
      axis.replaceChildren(new Option('不选',''),...ids.map(id=>{
        const {label,min,max}=model().rig.parameters[id];
        return new Option((label||id)+'  '+min+' … '+max,id);
      }));
      if(ids.includes(previous))axis.value=previous;
    }
  };
}

export function showMissingRegion(host,report){
  host.replaceChildren();
  if(!report?.missingRegion)return;
  const {x,y,w,h,step}=exposureBounds(report.rule);
  const map=element('svg',{viewBox:[x,y,w*step,h*step].join(' '),width:'100%',height:130,role:'img','aria-label':'后件局部缺失并集'});
  map.append(element('polygon',{points:report.rule.roi.join(' '),fill:'#e1e4dc',stroke:'#596658','vector-effect':'non-scaling-stroke'}),
    element('path',{d:report.missingRegion,fill:'#b53d25','fill-rule':'evenodd'}));
  host.append(map,'灰色为圈选范围，红色为各姿态缺失并集。请排除原有透空、错层和错绑后再补画。');
}
