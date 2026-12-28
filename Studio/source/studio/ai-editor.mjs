import {queryWeights} from './ai-weights.mjs';
import {queryContact} from './ai-contact.mjs';
import {reviewTake} from './take-review.mjs';
import {prepareEdit} from './ai-task.mjs';
import {findItems,projectBrief,sampleItems} from './ai-query.mjs';

export function editorAI({session,draft,display,dispatch,restore}){
  function model(preview){
    if(!preview)return session().model;
    const current=draft();
    if(!current)throw Error('当前没有试算草案');
    return current;
  }
  return {
    info:()=>projectBrief(model()),
    find:(query,preview=false)=>findItems(model(preview),typeof query==='string'?{q:query}:query),
    sample:(query,preview=false)=>sampleItems(model(preview),query),
    weights:(query,preview=false)=>queryWeights(model(preview),query),
    contact:(query,preview=false)=>queryContact(model(preview),query),
    take:(take,options,preview=false)=>reviewTake(model(preview),take,options),
    preview(request,at){
      const task=prepareEdit(session(),request);
      const refresh=task.result.dynamics?.bake?.refresh;
      at??=task.cues[0]?.at??request.times?.[0]??request.rig?.ik?.[1]?.[0]??refresh?.beforeWorst?.time??
        (request.keys?task.times.find(t=>t!=null):undefined);
      if(at!==undefined&&(!Number.isFinite(at)||at<0||at>task.draft.model.animation.duration))
        throw Error('预览时刻须在主轴内');
      display(task.command,task.draft,at);
      return {...task.result,at};
    },
    async apply(request){
      const task=prepareEdit(session(),request);
      await dispatch(task.command);
      return {...task.result,mode:'applied'};
    },
    discard(){
      if(draft())restore();
      return {revision:model().revision};
    }
  };
}
