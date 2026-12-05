// A loopback session owns the on-disk revision. Both tabs and the CLI use its command endpoint.
export async function requestCommand(command){
  const response=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(command)});
  const data=await response.json();if(!response.ok)throw Error(data.error);return data;
}
export function connectLive({currentRevision,replace,transport,selection,notify}) {
  let queue=Promise.resolve(),lastClock=-1,lastSelection=-1;
  function sync(state) {
    // Queue external notifications and HTTP acknowledgements in order.
    queue=queue.catch(()=>{}).then(async()=>{
      if(state.revision>currentRevision()){
        const res=await fetch('/api/project',{cache:'no-store'});
        if(!res.ok)throw Error('读取工程失败');
        const m=await res.json();if(m.revision>currentRevision())replace(m);
      }
      if(state.revision===currentRevision()&&state.selection&&state.selection.sequence>lastSelection){
        lastSelection=state.selection.sequence;selection(state.selection);
      }
      if(state.clock.sequence>lastClock){const initial=lastClock<0;lastClock=state.clock.sequence;transport(state.clock,initial);}
    });
    return queue;
  }
  const events=new EventSource('/api/events');
  events.onmessage=e=>sync(JSON.parse(e.data)).catch(err=>notify(err.message));
  return async command=>{
    const data=await requestCommand({expectRevision:currentRevision(),...command});
    await sync(data);return data.revision;
  };
}
