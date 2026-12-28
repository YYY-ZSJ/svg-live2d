function heroMotion(){
 const panel=find('.hero-art');
 if(!panel||!matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches)return;
 const video=document.createElement('video');
 video.muted=true;
 video.playsInline=true;
 video.preload='none';
 video.src=featured.video;
 panel.append(video);
 const stop=()=>{video.classList.remove('on');video.pause();};
 video.onplaying=()=>video.classList.add('on');
 video.onended=stop;
 panel.onmouseenter=()=>{if(!modal.open)video.play().catch(stop);};
 panel.onmouseleave=stop;
 panel.addEventListener('click',stop);
}

function home(){
 const projects=['night','star','relay','reply'].map(id=>byId(DB.projects,id));
 const quick=[
  ['skills','layers','角色与建模','脸发、双手、衣装','tab'],
  ['ai','wand','AI 局部试算','查询、预览、返修','tool'],
  ['tools','grid','制作工具','从原画到成片','tab'],
  ['labs','labs','实作对照','拆片、换稿、校样','tab'],
 ];
 const recently=state.recent.map(id=>byId(DB.projects,id)).filter(Boolean);
 return `<section class="hero" style="--hero:${esc(featured.backdrop||'#162746')}">
   <button class="hero-art" type="button" data-op="watch" data-key="${esc(featured.id)}" aria-label="播放 ${esc(featured.title)}">
    <img alt="${esc(featured.title)}" src="${esc(featured.image)}">
    <span class="watch-hero">${icon('play',17)}<span>${esc(featured.posterLabel||featured.title)}</span><time>${duration(featured)}</time></span>
   </button>
   <div class="hero-body"><div class="eyebrow"><i></i> SVG LIVE2D STUDIO</div>
   <h1>开始创作</h1><p>拖入 SVG、PSD、角色或分场工程，开始制作。</p>
   <div class="start-row">${action('new','',icon('plus',19)+'新建工程','mint')}${action('open','',icon('folder')+'打开文件','ghost')}</div>
   <div class="start-links">${action('psd','','分层 PSD'+icon('arrow',15))}${action('portrait','','试调头像'+icon('arrow',15))}${desktop?action('tool','make','生成校样'+icon('arrow',15)):route('showcase','作品展示'+icon('arrow',15))}</div></div>
  </section>
  <section id="spotlight">${spotlight()}</section>
  <div class="quick">${quick.map(([id,sym,title,note,op],i)=>action(op,id,
   `<i>${icon(sym,22)}</i><span><b>${title}</b><small>${note}</small></span>${icon('chevron',16)}`,'quick-card q'+i)).join('')}</div>
  ${section('从示例开始',route('library','全部工程 '+icon('arrow',17),'textlink'))}
  ${grid(projects,projectCard,'films compact')}
  ${recently.length ? section('最近打开的示例')+grid(recently,projectCard,'films compact'):''}
  ${section('常用入口',route('guide','浏览手册 '+icon('arrow',17),'textlink'))}
  <div class="shortcuts">${['bones','mesh','timing','live','scene','interop','summon'].map(id=>action('tool',id,esc(byId(DB.tools,id).title),'soft')).join('')}</div>
  <footer class="compact-about">${action('about','',edition,'textlink')}${online?link(repository,'GitHub '+icon('leave',14),'textlink'):''}</footer>`;
}
function projectCard(row){
 const scene=row.kind==='scene',id=row.id;
 const info=row.fps?`${row.fps} fps · ${+row.seconds.toFixed(2)} s`:'可编辑矢量稿';
 const preview=row.video?action('watch',id,icon('play',20),'image-play','播放 '+row.title):link(row.player,icon('eye',20),'image-play');
 return `<article class="film ${row.group}">
   <div class="thumb"><img src="${row.image}" loading="lazy" alt="${esc(row.title)}">
    <span class="badge">${scene?'分场':'角色'}</span>${preview}${star('p:'+id,row.title)}</div>
   <div class="film-info"><div><h3>${esc(row.title)}</h3><small>${info}</small></div>
   ${action('edit',id,'编辑'+icon('arrow',14),'edit','编辑 '+row.title)}</div>
   <p>${esc(row.subtitle)}</p>
   <div class="film-bottom">${action('project',id,'工程详情','textlink')}
    ${desktop?action('case',id,'另存副本','textlink'):`<a href="${row.project}" download="${esc(row.title)}.${scene?'scene':'svgrig'}.json">下载工程</a>`}</div>
  </article>`;
}
function projectDetails(id){
 const row=byId(DB.projects,id);
 const info=row.video?`${row.width} × ${row.height}　·　${row.frames} 帧　·　${row.fps} fps`:'Studio 建模示例';
 const related=DB.labs.filter(k=>k.related===id);
 popup(row.title,`<img class="project-cover" src="${row.image}" alt="${esc(row.title)}"><p>${esc(row.subtitle)}</p>
  <p class="metadata">${info}${row.license?'<br>'+esc(row.author)+'　·　'+esc(row.license):''}</p>
  <div class="row">${action('edit',id,'进入编辑','primary')}${link(row.player,row.kind==='scene'?'成片':'独立播放器','soft')}
  ${link(row.editor,'独立编辑页','soft')}<a href="${row.project}" class="soft" download="${esc(row.title)}.${row.kind==='scene'?'scene':'svgrig'}.json">下载工程</a></div>
  ${related.length?'<h3>配套练习</h3>'+related.map(m=>link('Labs/'+m.href,esc(m.title),'jump')).join(''):''}
  ${desktop?`<div class="row">${action('case',id,'生成工作副本','soft')}${action('render',id,'重新出片','soft')}</div>`:''}`);
}
function library(){
 const groups={全部:'',最新作品:'latest',角色动画:'rig',分场剪辑:'scene',建模示例:'study'};
 const value=groups[state.filter];
 const projects=DB.projects.filter(p=>!value||p.group===value||p.kind===value);
 return head('示例工程','打开原生工程调动作，或先用播放器查看表演。')+
  chips(Object.keys(groups))+grid(projects,projectCard,'films');
}
function labCard(row){
 return `<article class="film lab"><div class="thumb">${link('Labs/'+row.href,`<img loading="lazy" src="Labs/${row.image}" alt="${esc(row.title)}">`)}
   ${star('x:'+row.id,row.title)}</div>
   <div class="film-info"><h3>${link('Labs/'+row.href,esc(row.title))}</h3>${icon('leave',17)}</div>
   <p>${esc(row.subtitle)}</p></article>`;
}
function labs(){
 return head('专项练习','在相同时刻比较不同版本，定位遮挡、接缝与动作偏差。',link('Library/workshop/index.html','打开基础练习 '+icon('leave',15),'soft'))+
 grid(DB.labs,labCard,'films lab-cards');
}
const toolIcons={'原画与分层':'layers','建模与表演':'wand','录制与分场':'mic','导出与迁移':'screen'};
function toolCard(row){
 return `<article class="tool-card">${action('tool',row.id,`<i>${icon(toolIcons[row.group],21)}</i><div><b>${esc(row.title)}</b><p>${!desktop&&row.job&&!row.action&&!row.find&&!row.href?'桌面版 · ':''}${esc(row.summary)}</p></div>`,'open-card')}
  ${star('t:'+row.id,row.title)}</article>`;
}
function tools(){
 const groups=['全部',...Object.keys(toolIcons)];
 const data=DB.tools.filter(t=>state.filter==='全部'||t.group===state.filter);
 return head('制作工具','从原画分层到动画交付，可直接定位编辑器中的工具。',desktop?action('folder','',icon('folder')+'保存位置','soft'):action('about','','版本与使用说明','soft'))+
  chips(groups)+grid(data,toolCard,'tool-grid')+section('互动与运行时')+
  `<div class="films">${DB.show.map(i=>link('Show/'+i.href,
   `<div class="thumb"><img loading="lazy" src="Show/${i.image}" alt=""></div><h3>${esc(i.title)}</h3><p>${esc(i.subtitle)}</p>`,'film product')).join('')}</div>`;
}
function commandBox(text){
 return `<div class="command"><code>${esc(text)}</code>${action('copy',text,icon('copy',17),'icon-button','复制命令')}</div>`;
}
function toolDetails(id){
 const t=byId(DB.tools,id),buttons=[];
 if(t.action)buttons.push(action(t.action==='skills'?'tab':t.action,t.action,
       ({ai:'在当前工程试算',skills:'查看六项建模',export:'导出当前动画',portrait:'载入巡夜猫',new:'新建工程',open:'打开文件',psd:'在当前画布打开或更新 PSD'})[t.action],'primary'));
 if(t.find)buttons.push(action('find',t.find,'去画布查找「'+esc(t.find)+'」','primary'));
 if(t.href)buttons.push(link(t.href,'打开示例'+icon('leave',15),buttons.length?'soft':'primary'));
 if(desktop&&['make','release','stream','sdk'].includes(t.job))buttons.push(action('active',t.job,'用当前工程','primary'));
 if(t.job&&desktop)buttons.push(action('run',t.job,({doctor:'运行检查',check:'核对文件',summon:'生成星枭样片',model:'复建全部模型',example:'生成示范工程',surfaces:'复建松风铃'})[t.job]||'选择文件运行',buttons.length?'soft':'primary'));
 if(t.guide)buttons.push(link(t.guide,'查看做法','soft'));
 const textures=desktop&&['make','release'].includes(t.job)?
  `<h3>含位图的角色工程</h3><p class="metadata">保留已嵌入的 PNG、JPEG、WebP，逐层校验。直接选择 PSD 时会自动使用这条路径。</p>
   <div class="row">${action('active','image-'+t.job,'使用当前含位图工程','soft')}${action('run','image-'+t.job,'选择含位图工程','soft')}</div>`:'';
 const tip=t.id==='interop'?'支持的格式请查迁移表。完整 .moc3 与 .cmo3 原稿导入未开放。':
   t.id==='frames'?'生成逐帧附件与图集，不含骨架还原和音轨。':
   t.id==='live'?'试播可直接使用，面部识别需要自行选择本地识别文件。':'';
 popup(t.title,`<p>${esc(t.summary)} ${tip}</p><div class="row">${buttons.join('')}</div>
  ${t.job?`<p class="metadata">${desktop?saveHint(t.job):'本机文件处理需要桌面版，网页版可查阅步骤和命令。'}</p>`:''}
  ${textures}
  ${t.id==='surfaces'?`<img class="project-cover" src="Desk/images/chime.png" alt="松风铃六帧校样">`:''}
  ${t.command?`<h3>从桌面版根目录运行</h3>${commandBox(t.command)}`:''}`);
}
