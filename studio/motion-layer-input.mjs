import {entryOnTurn} from './motion-layer-check.mjs';

// Show the proposed entrance before saving. Any edit to that field takes priority.
export function bindLayerRate(rate,offset,clip){
  let previous=rate.valueAsNumber,manual=false,fromEnd=false;
  offset.oninput=()=>{manual=true;};
  rate.oninput=()=>{
    const next=rate.valueAsNumber;
    if(manual||!next)return;
    const entry=entryOnTurn(next,clip()?.duration,{rate:previous,offset:offset.valueAsNumber});
    if(entry.offset!==undefined){
      offset.value=entry.offset;
      fromEnd=next<0;
    }
    previous=next;
  };
  return ()=>{if(fromEnd&&!manual)offset.value=clip()?.duration??'';};
}
