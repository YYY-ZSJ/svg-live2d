// A file:// page and its worker can have distinct opaque origins. Start a
// classic worker locally and let that worker create its own module URLs.
const bundled=import.meta.url.startsWith('data:')&&globalThis.document?.querySelector('script[type="importmap"]')?.textContent;

export function workerSource(){
  if(!import.meta.url.startsWith('data:'))
    return {url:new URL('./batch-worker.mjs',import.meta.url),type:'module',release(){}};
  const {imports}=JSON.parse(bundled);
  const boot='self.onmessage=e=>import('+JSON.stringify(import.meta.url)+').then(m=>m.start(e)).catch(error=>self.postMessage({error:error.message}))';
  const url=URL.createObjectURL(new Blob([boot],{type:'text/javascript'}));
  return {url,type:'classic',imports,release:()=>URL.revokeObjectURL(url)};
}

export async function start(event){
  const {imports}=event.data;
  const urls=new Map(),pending=new Set(),decoder=new TextDecoder();
  const prefix='data:text/javascript;base64,';
  function link(key){
    if(urls.has(key))return urls.get(key);
    if(pending.has(key))throw Error('并行运行库存在循环引用 '+key);
    pending.add(key);
    const uri=imports[key];
    if(!uri?.startsWith(prefix))throw Error('离线运行库缺少模块 '+key);
    const bytes=Uint8Array.from(atob(uri.slice(prefix.length)),c=>c.charCodeAt(0));
    const source=decoder.decode(bytes).replace(/(\b(?:from|import)\s*['"])(studio\/[\w./-]+\.mjs)(?=['"])/g,
      (_,start,dependency)=>start+link(dependency));
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    pending.delete(key);urls.set(key,url);
    return url;
  }
  try{
    await import(link('studio/batch-worker.mjs'));
    self.onmessage(event);
  }finally{for(const url of urls.values())URL.revokeObjectURL(url);}
}
