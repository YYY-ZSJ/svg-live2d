export function localEndpoint(port){
  const value=String(port);
  if(!/^\d{1,5}$/.test(value)||+value<1024||+value>65535)throw Error('端口需为 1024 至 65535 之间的整数');
  return 'ws://127.0.0.1:'+Number(value);
}

// This connection is receive-only. No request, image, audio or event is sent back.
export function openLink(port,onSample,onStatus){
  const address=localEndpoint(port);
  let stopped=false,retry,timer=500,socket;
  function connect(){
    if(stopped)return;
    onStatus('connecting');
    try{socket=new WebSocket(address);}
    catch(error){onStatus('error',error.message);return;}
    socket.onopen=()=>{
      if(stopped)return;
      timer=500;onStatus('on');
    };
    socket.onmessage=({data})=>{
      if(stopped||typeof data!=='string'||data.length>8192)return;
      let sample;
      try{sample=JSON.parse(data);}catch{return;}
      if(sample&&typeof sample==='object'&&!Array.isArray(sample))onSample(sample);
    };
    socket.onclose=()=>{
      if(stopped)return;
      onStatus('retry');retry=setTimeout(connect,timer);
      timer=Math.min(8000,timer*2);
    };
  }
  connect();
  return {stop(){
    stopped=true;clearTimeout(retry);socket?.close();onStatus('off');
  }};
}

export function testPattern(time){
  const wave=(rate,phase=0)=>Math.sin(time*rate+phase);
  return {yaw:25*wave(1.85),pitch:16*wave(2.17),roll:9*wave(1.45),
    gazeX:.65*wave(1.2),gazeY:.28*wave(1.5),blink:Math.max(0,1-10*Math.abs(time%2.6-1.9)),
    smile:.35*(1+wave(1.76)),round:.29*(1+wave(4.2)),wide:.22*(1-wave(4.2)),
    level:Math.max(0,wave(2.4))*(.45+.45*wave(21))};
}
