function recoveryDatabase() {
  let connection;
  return ()=>connection??=new Promise((resolve,reject)=>{
    const request=indexedDB.open('svg-live2d-recovery',1);
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('documents');
      request.result.createObjectStore('entries',{keyPath:'id'}).createIndex('scope','scope');
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  }).catch(error=>{connection=undefined;throw error;});
}

export function offlineRecovery(scope) {
  const connect=recoveryDatabase();
  let id=crypto.randomUUID(),pending=Promise.resolve();
  async function transact(stores,mode,work){
    const db=await connect();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(stores,mode);
      let result;
      // A synchronous put() error does not cancel requests already queued for the index.
      try{result=work(tx);}
      catch(error){tx.abort();reject(error);return;}
      tx.oncomplete=()=>resolve(result?.result);
      tx.onabort=()=>reject(tx.error??Error('自动保存事务已中断'));
    });
  }
  const entries='entries',docs='documents';
  function queued(work){
    pending=pending.catch(()=>{}).then(work);
    return pending;
  }
  async function find(id){
    const entry=await transact(entries,'readonly',tx=>tx.objectStore(entries).get(id));
    if(!entry||entry.scope!==scope)throw Error('当前编辑器没有这份恢复记录');
    return entry;
  }
  return {
    opened(){id=crypto.randomUUID();},
    save(snapshot){
      const key=id,entry={id:key,scope,title:snapshot.title,revision:snapshot.revision,saved:Date.now()};
      return queued(()=>transact([entries,docs],'readwrite',tx=>{
        tx.objectStore(entries).put(entry);tx.objectStore(docs).put(snapshot,key);
      }));
    },
    flush:()=>pending,
    async list(){
      await pending.catch(()=>{});
      const rows=await transact(entries,'readonly',tx=>tx.objectStore(entries).index('scope').getAll(scope));
      return rows.sort((a,b)=>b.saved-a.saved).map(({scope,...row})=>row);
    },
    async open(key){
      await pending.catch(()=>{});await find(key);
      const model=await transact(docs,'readonly',tx=>tx.objectStore(docs).get(key));
      if(!model)throw Error('恢复记录缺少工程');
      return model;
    },
    remove(key){
      return queued(async()=>{
        await find(key);
        await transact([entries,docs],'readwrite',tx=>{
          tx.objectStore(entries).delete(key);tx.objectStore(docs).delete(key);
        });
        return key===id;
      });
    }
  };
}

export function confirmRemoval(list){
  const item=list.selectedOptions[0];
  return Boolean(item)&&confirm('删除本机记录「'+item.textContent+'」？已下载的工程不受影响。');
}

export function mountRecoveryPanel({host,recovery,load,notify,saveAs}){
  const el=document.createElement('details');
  el.innerHTML='<summary>自动保存与恢复</summary><label>本机恢复记录<select></select></label><button data-open>打开恢复副本</button><button data-download>下载恢复工程</button><button data-refresh>刷新列表</button><button data-delete-edit>删除恢复记录</button><output role="status"></output>';
  host.append(el);
  const list=el.querySelector('select'),status=el.querySelector('output');
  const button=name=>el.querySelector('[data-'+name+']');
  async function refresh(){
    const old=list.value,rows=await recovery.list();list.replaceChildren();
    for(const row of rows)list.add(new Option(row.title+' · rev '+row.revision+' · '+new Date(row.saved).toLocaleString(),row.id));
    if(rows.some(row=>row.id===old))list.value=old;
    button('open').disabled=button('download').disabled=button('delete-edit').disabled=!rows.length;
    status.textContent=rows.length?'':'尚无已自动保存的编辑';
  }
  const handle=fn=>async()=>{try{await fn();}catch(e){notify('本机恢复记录读取失败 · '+e.message);}};
  el.ontoggle=handle(()=>el.open&&refresh());
  button('refresh').onclick=handle(refresh);
  button('delete-edit').onclick=handle(async()=>{
    if(!confirmRemoval(list))return;
    await recovery.remove(list.value);await refresh();
  });
  button('open').onclick=handle(async()=>{load(await recovery.open(list.value));notify('已打开恢复副本');});
  button('download').onclick=handle(async()=>{
    const m=await recovery.open(list.value);
    saveAs(m.title+'.recovered.svgrig.json',JSON.stringify(m),'application/json');
  });
  return ()=>{};
}

export async function previousLiveProject(){
  const response=await fetch('/api/recovery',{cache:'no-store'}),m=await response.json();
  if(!response.ok)throw Error(m.error);
  return m;
}
