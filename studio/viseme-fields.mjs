import {mouthChannels,mouthShapes} from './viseme-cues.mjs';
import {mouthColors} from './viseme-wave.mjs';

const names=['开度','嘴宽','圆唇','闭唇'];
const labels={sil:'静音',A:'啊',I:'衣',U:'乌',E:'诶',O:'喔',M:'双唇音 M / B / P',CH:'微张齿',FV:'唇齿音',L:'舌音'};
const shapes=Object.entries(labels).map(([k,v])=>'<option value="'+k+'">'+k+' · '+v+'</option>');
const sliders=names.map((v,i)=>`<label class="mouth-control"><span style="color:${mouthColors[i]}">${v}</span>
  <input data-perf="lip${i}" aria-label="${v}滑杆" type="range" min="0" max="1" step=".001">
  <input data-perf="num${i}" aria-label="${v}数值" type="number" step="any"></label>`);

export const mouthPanel=`<details data-perf="visemes"><summary>导入带时间戳的口形 · 波形校对</summary>
<label>声音或动作片段<select data-perf="takes"></select></label>
<div class="coord"><label>片段 ID<input type="text" data-perf="cueId" value="speech"></label>
  <label>时长 / 秒<input data-perf="cueTime" type="number" placeholder="随文件" min="0" step="any"></label></div>
<label>开、宽、圆、闭的参数 ID<input type="text" data-perf="cueParams" placeholder="自动匹配 open,wide,round,closed"></label>
<output data-perf="mouthInfo" role="status"></output>
<fieldset class="rig-controls" data-perf="adjust" hidden><legend>逐音校对</legend>
  <div class="field"><small data-perf="bounds"></small><select aria-label="波形缩放" data-perf="zoom">
    ${[1,2,4,8,16,32,64].map(n=>'<option value="'+n+'">×'+n+'</option>').join('')}</select></div>
  <canvas data-perf="wave" width="660" height="194" aria-label="原声波形与四轨口形"></canvas>
  <input type="range" data-perf="scroll" min="0" step="any" aria-label="滚动口形波形">
  <div class="field"><button data-perf="prev" aria-label="上一处口形">◀</button>
    <input data-perf="moment" type="number" min="0" step="any" aria-label="口形时刻">
    <button data-perf="next" aria-label="下一处口形">▶</button></div>
  <div class="coord"><button data-perf="hear">试听此处</button><button data-perf="all">整段</button><button data-perf="stop">停止</button></div>
  <small>拖动定位，Alt 取消吸附。Shift 拖动可将当前键移到新时刻。</small>
  <select data-perf="shape" aria-label="快速口形"><option value="">自定</option>${shapes.join('')}</select>
  ${sliders.join('')}
  <button data-perf="fix" data-key>修改此处</button><button data-perf="resetMouth">还原试摆</button>
  <button data-perf="deleteMouth">删此键</button>
  <button data-perf="saveMouth">导出四轨 JSON</button>
</fieldset>
<details data-perf="inputCues"><summary>从文件或文本生成四轨</summary>
<label>本地 JSON、CSV、Rhubarb TSV<input data-perf="cueFile" type="file" accept=".json,.csv,.tsv,.txt"></label>
<label>时间戳序列<textarea data-perf="cues" rows="4">[{"time":0,"shape":"sil"},{"time":0.3,"shape":"A"},{"time":0.8,"shape":"I"},{"time":1.3,"shape":"U"},{"time":1.7,"shape":"M"}]</textarea></label>
<small>表头 time,shape。原生 A 为「啊」，Rhubarb A 为闭唇。外部时间缺口回中。</small>
<label>Rhubarb 过渡 / 秒<input data-perf="transition" type="number" min="0" step=".01" value=".04"></label>
<label><input data-perf="place" type="checkbox"> 在主轴开头添加混合层</label>
<button data-perf="tryMouth">先试演</button><button data-perf="cancelMouth" disabled>取消试演</button>
<output data-perf="changes"></output>
<button data-perf="bake">生成四条可编辑参数轨</button>
</details></details>`;

export function mouthControls(get,onInput){
  let values={};
  const set=next=>{
    values={...next};
    mouthChannels.forEach((k,i)=>{get('num'+i).value=values[k];get('lip'+i).value=values[k];});
    get('shape').value=Object.keys(labels).find(s=>mouthChannels.every((k,i)=>mouthShapes[s][i]===values[k]))??'';
  };
  get('shape').onchange=e=>{
    const shape=e.target.value;
    if(!shape)return;
    set(Object.fromEntries(mouthChannels.map((k,i)=>[k,mouthShapes[shape][i]])));
    onInput(values,false);
  };
  mouthChannels.forEach((k,i)=>{
    const num=get('num'+i),range=get('lip'+i);
    const update=(input,other,quick)=>{
      if(!Number.isFinite(input.valueAsNumber))return;
      other.value=input.value;values[k]=input.valueAsNumber;get('shape').value='';
      onInput(values,quick);
    };
    range.oninput=()=>update(range,num,range.matches(':active'));
    num.oninput=()=>update(num,range,false);
  });
  return {set,read:()=>Object.fromEntries(mouthChannels.map((k,i)=>[k,get('num'+i).valueAsNumber]))};
}
