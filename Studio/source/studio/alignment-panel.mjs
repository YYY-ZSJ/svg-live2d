import {mountSoundPanel} from './sound-panel.mjs';
import {mountContact} from './contact-panel.mjs';
import {ghostFrames} from './onion-skin.mjs';
import {timelinePeaks,drawPeaks} from './audio-peaks.mjs';

export function mountAlignmentPanel(context){
  const {host,model,svg,selected,exportPose,dispatch,pause,seek,playRange,notify}=context;
  host.innerHTML=`<details><summary>洋葱皮、骨端轨迹与声音对帧</summary>
    <label>帧率<input data-fps type="number" min="1" value="24"></label><label>追踪骨端<select data-bone></select></label>
    <label>骨内 X（空为骨长）<input type="number" step="any" data-local-x></label>
    <label>骨内 Y（空为 0）<input type="number" step="any" data-local-y></label>
    <label>隔离部件 ID<input data-part></label><button data-pick>读取选中部件</button>
    <label><input data-isolate type="checkbox">只看受这根骨影响的蒙皮</label>
    <button data-ghost>显示前后各两帧</button><button data-clear>清除辅助层</button>
    <small data-travel></small>
    <label>选区起点（秒）<input data-from type="number" min="0" step="any" value="0"></label>
    <label>选区终点（秒）<input data-to type="number" step="any"></label>
    <button data-in-point>当前位置设为起点</button><button data-out-point>设为终点</button>
    <button data-loop>循环选区</button><button data-stop>暂停</button>
    <div data-track></div><div style="position:relative;line-height:0">
    <canvas width="540" height="80" style="width:100%;background:#edf3f3"></canvas>
    <i data-event-mark hidden style="position:absolute;top:0;bottom:0;width:2px;background:#c63e70;pointer-events:none"></i>
    <i data-cursor hidden style="position:absolute;top:0;bottom:0;width:1px;background:#162e41;pointer-events:none"></i></div>
    <small>立体声混音 · 点击跳转，按住 Shift 单击附近的音峰。橙色表示过载，红线为事件，黑线为当前帧。</small>
    <label>主轴事件<select data-event></select></label><button data-peak>将事件吸附至选区最强音峰</button>
    <output data-peak-result></output><div data-mixer></div></details>`;
  const field=k=>host.querySelector('[data-'+k+']'),num=k=>field(k).valueAsNumber;
  const panel=host.firstElementChild,canvas=host.querySelector('canvas');
  const mixer=mountSoundPanel(field('mixer'),context);
  let overlay,marked,source;
  const clear=()=>{overlay?.remove();overlay=null;field('travel').textContent='';};
  function range(){
    const a=num('from'),b=num('to');
    if(!(a>=0&&b>a&&b<=model().animation.duration))throw Error('请选择时间轴内的有效范围');
    return [a,b];
  }
  const bone=()=>model().rig.bones?.find(b=>b.id===field('bone').value);
  const local=()=>[field('local-x').value===''?bone()?.length:num('local-x'),field('local-y').value===''?0:num('local-y')];
  const contact=mountContact(field('track'),context,()=>{
    const [from,to]=range();return {from,to,fps:num('fps'),bone:bone()?.id,point:local()};
  },([x,y])=>{field('local-x').value=x;field('local-y').value=y;clear();});
  const run=fn=>async e=>{try{await fn(e);}catch(e){notify(e.message);}};
  let peaks=[],waveKey;
  function marker(k,time){
    const from=num('from'),to=num('to'),node=field(k);
    node.hidden=!(to>from&&time>=from&&time<=to);
    if(!node.hidden)node.style.left=100*(time-from)/(to-from)+'%';
  }
  function wave(){
    const m=model(),[a,b]=range(),key=[m,m.revision,a,b];
    if(!waveKey||key.some((v,i)=>v!==waveKey[i])){
      peaks=timelinePeaks(m,canvas.width,a,b);drawPeaks(canvas,peaks);waveKey=key;
    }
    marker('event-mark',m.animation.events?.find(e=>e.id===field('event').value)?.time);
    marker('cursor',exportPose().time);
    return peaks;
  }
  canvas.onclick=run(e=>{
    const [a,b]=range(),box=canvas.getBoundingClientRect();
    const u=Math.max(0,Math.min(1,(e.clientX-box.left)/box.width));
    const x=Math.floor(u*(canvas.width-1));
    const peak=wave().slice(Math.max(0,x-6),x+7).reduce((p,q)=>q.value>p.value?q:p);
    pause();seek(e.shiftKey&&peak.value?peak.time:a+(b-a)*u);
  });
  field('pick').onclick=()=>{field('part').value=selected()??'';};
  field('ghost').onclick=run(()=>{
    pause();clear();marked=exportPose().time;
    if(!(num('fps')>0))throw Error('帧率应为正数');
    const focused=bone();
    let targets=[field('part').value.trim()].filter(Boolean);
    if(field('isolate').checked){
      const affected=s=>s.weights?.[focused?.id]>0||s.vertexWeights?.some(w=>w?.[focused?.id]>0);
      targets=(model().rig.skins??[]).filter(affected).map(s=>s.target);
      if(!targets.length)throw Error('选中的骨没有绑定蒙皮');
    }
    const {layer,points}=ghostFrames(svg(),contact.activeModel(),marked,1/num('fps'),focused,targets,local());
    overlay=layer;
    const span=i=>Math.max(...points.map(p=>p[i]))-Math.min(...points.map(p=>p[i]));
    field('travel').textContent=points.length?'骨端位移范围  ΔX '+span(0).toFixed(2)+'   ΔY '+span(1).toFixed(2)+'  ·  '+points.length+' 帧':'';
  });
  field('clear').onclick=()=>{clear();contact.clear();};
  for(const k of ['from','to','fps','local-x','local-y'])field(k).oninput=()=>{clear();contact.clear();};
  field('bone').onchange=()=>{clear();contact.refresh(bone()?.id);};
  field('event').onchange=run(wave);
  for(const [k,edge] of [['in-point','from'],['out-point','to']])field(k).onclick=run(()=>{
    pause();contact.clear();field(edge).value=exportPose().time;wave();
  });
  field('loop').onclick=run(()=>{clear();playRange(...range());});
  field('stop').onclick=pause;
  field('from').onchange=field('to').onchange=run(wave);
  field('peak').onclick=run(async()=>{
    const peak=wave().reduce((a,b)=>b.value>a.value?b:a),id=field('event').value;
    if(!peak.value||!id)throw Error('请在有声音的选区中选择一个主轴事件');
    await dispatch({op:'motion-event',id,time:peak.time});seek(peak.time);
    field('peak-result').textContent='事件已对齐至 '+peak.time.toFixed(4)+' 秒';
  });
  function refresh(){
    clear();contact.clear();if(!panel.open)return;
    const m=model();
    if(source!==m){source=m;field('from').value=0;field('to').value=m.animation.duration;}
    const options=(key,rows)=>{
      const select=field(key),prev=select.value;
      select.replaceChildren(...rows.map(r=>new Option(r.id,r.id)));if(rows.some(r=>r.id===prev))select.value=prev;
    };
    options('bone',m.rig.bones??[]);options('event',m.animation.events??[]);contact.refresh(bone()?.id);mixer();run(wave)();
  }
  panel.ontoggle=refresh;
  refresh.observe=()=>{
    if(!panel.open)return;
    if(overlay&&marked!==exportPose().time)clear();
    contact.update();marker('cursor',exportPose().time);
  };
  return refresh;
}
