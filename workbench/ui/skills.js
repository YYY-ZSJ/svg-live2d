function skillCard(s){
 const mark=s.model?`<img src="${s.image}" loading="lazy" alt="">`:s.topic==='summon'?
  '<img class="owl" src="Studio/source/mdpro3-summon/assets/examples/preview.jpg" alt="">':logo();
 return `<article class="skill">${star('s:'+s.id,s.title)}
  <div class="skill-head"><i class="${s.topic}">${mark}</i><div><h3>${esc(s.title)}</h3><code>$${s.id}</code></div></div>
  <p>${esc(s.summary)}</p>
  <div class="skill-actions">${action('prompt',s.id,icon('copy',15)+'复制任务','soft')}
    ${s.model?link(s.model,'试摆'+icon('leave',13),'textlink'):
     action('tool',s.topic==='studio'?'ai':'summon',s.topic==='studio'?'试算':'合成','textlink')}
    ${action('skill',s.id,'用法'+icon('chevron',14),'textlink')}</div></article>`;
}
function skillDetails(id){
 const s=byId(DB.skills,id);
 popup(s.title,`<p>${esc(s.description)}</p>
   <div class="row">${link(s.href,'阅读 Skill '+icon('leave',15),'primary')}${link(s.guide,'实作步骤','soft')}
    ${s.model?link(s.model,'打开试摆','soft'):''}</div>
   <h3>发送给 AI 的示例</h3>${commandBox(s.prompt)}
   <h3>桌面版技能目录</h3><code class="location">${esc(s.entry)}</code>
   <h3>在桌面版另存此技能</h3>${commandBox('.\\svg-live2d.cmd skills export '+s.id+' --out "我的技能"')}
   <p class="metadata">另存到新目录，不覆盖已安装项。使用动画内核时请保留整套 Studio。</p>`);
}
function skillHeader(){
 return head('技能库','Studio 总入口与 7 个项目技能。点“复制任务”后，把需求和原稿一起交给 AI。',
  action('skill-pack','',icon('download',16)+'取用技能','soft'))+
  chips(['全部','制作摘记','资料索引','专业解剖']);
}
function skillPage(){
 if(state.filter!=='全部')return methodPage();
 return skillHeader()+grid(DB.skills,skillCard,'skill-grid')+
  section('制作经验',link('Guide/read/skills--history.html','查看旧方法与新版对应 '+icon('leave',15),'textlink'))+
  `<div class="shortcuts">${action('filter','制作摘记',DB.methods.notes+' 条制作摘记','soft')}
   ${action('filter','资料索引',DB.methods.refs+' 项参考资料','soft')}</div>`;
}
function skillPack(){
 popup('取用项目技能',`<p>桌面版可把 7 个专项技能和 Studio 总入口另存到一个新文件夹。保留脚本、参数、参考资料和许可，已有技能不会被修改。</p>
  ${desktop?action('run','skills',icon('download')+'另存全部技能','primary'):''}
  <h3>在桌面版根目录运行</h3>${commandBox('.\\svg-live2d.cmd skills export --out "我的技能"')}
  <p>从生成的目录选择所需技能，放到目标工程的 <code>.agents/skills/</code> 下。需要原生编辑、批量试算或出片时，向 AI 提供 Studio 套件所在位置。</p>
  ${link('Guide/read/skills--history.html','查看项目旧方法与新版对应 '+icon('leave',15),'textlink')}`);
}
function methodPage(){
 if(!methods){
  pageFile('methods').then(rows=>{methods=rows;if(state.tab==='skills')render();}).catch(e=>toast(e.message));
  return skillHeader()+'<p>正在读取资料…</p>';
 }
 const specialty=state.filter==='专业解剖';
 const kind=state.filter==='制作摘记'?'notes':'refs';
 const data=methods.filter(m=>matches(m)&&(specialty?m.specialty:!m.specialty&&m.kind===kind));
 return skillHeader()+`<p class="tip">${specialty?'仅提供专业教学文字索引，未附外部图稿。':
   kind==='notes'?'按项目笔记整理。用顶部搜索框查部位、材料、动作或资料编号。':'外部资料仅列出处，点击资料链接将使用网络。'}</p>`+
   paginate(data,m=>{
    const tags=(m.skills||[]).map(id=>DB.skills.find(x=>x.topic===id)?.title).filter(Boolean).join(' · ');
    const title=esc(m.title||m.id);
    const source=/^https?:\/\//i.test(m.url||'')?link(m.url,title+' '+icon('leave',14)):title;
    const terms=m.historicalLicense;
    const mark=terms?`<small>历史记录 · ${link(terms.terms,esc(terms.license)+' '+icon('leave',13))}　${esc(terms.note)}</small>`:'';
    return `<article class="method"><code>${esc(m.id)}</code><div><b>${source}</b><p>${esc(m.summary)}</p><small>${esc(tags)}</small>${mark}</div></article>`;
   });
}
function paginate(rows,draw){
 const perPage=18;
 if(!rows.length)return fallback();
 const pages=Math.ceil(rows.length/perPage);
 const page=Math.min(state.page,pages),start=(page-1)*perPage;
 const buttons=`<div class="pager"><span>${rows.length} 项　${page} / ${pages}</span>
   ${page>1?action('page',page-1,'上一页','soft'):''}${page<pages?action('page',page+1,'下一页','soft'):''}</div>`;
 return buttons+'<div class="list">'+rows.slice(start,start+perPage).map(draw).join('')+'</div>'+(rows.length>10?buttons:'');
}
function article(row){
 return link('Guide/'+row.href,icon('guide')+`<span><b>${esc(row.title)}</b><small>${esc(row.source)}</small></span><label>${esc(row.group)}</label>`+icon('leave',15),'doc');
}
function guidePage(){
 const groups=[...new Set(DB.guide.map(r=>r.group))];
 return head('制作手册','查阅 '+DB.guide.length+' 篇项目文档和操作示例。打开完整手册还能搜小节。',
  link('Guide/index.html','完整手册 '+icon('leave',16),'soft'))+
  chips(['全部',...groups])+paginate(DB.guide.filter(r=>state.filter==='全部'||r.group===state.filter),article);
}
function combined(onlySaved){
 const sections=[
  ['showcase','v',DB.films,'films reels',filmCard],
  ['tools','t',DB.tools,'tool-grid',toolCard],['skills','s',DB.skills,'skill-grid',skillCard],
  ['library','p',DB.projects,'films',projectCard],['labs','x',DB.labs,'films lab-cards',labCard],
  ['guide','g',DB.guide,'list',article],
 ];
 let html='';
 for(const [tab,prefix,list,layout,draw] of sections){
  const rows=list.filter(row=>onlySaved?state.stars.includes(prefix+':'+row.id):matches(row));
  if(rows.length)html+=section(nav[tab],'',rows.length)+(tab==='guide'?paginate(rows,draw):grid(rows,draw,layout));
 }
 if(!html)return fallback(onlySaved?'在作品、技能、工具或示例右上角点星号，在这里快速找到它。':undefined);
 return (onlySaved?head('我的收藏','在这台设备上保存常用的制作入口。'):'')+html;
}
