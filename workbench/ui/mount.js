function mountHeader(){
 const brand=document.querySelector('body>header .brand');
 const opener=document.createElement('button');
 opener.id='deskOpen';
 opener.innerHTML=icon('grid',16)+'<span>工作台</span>';
 opener.setAttribute('aria-label','打开工作台与技能库');
 opener.title='工作台、工具与技能库  Ctrl + K';
 opener.onclick=()=>{closeAssistant();showDesk();};
 brand.after(opener);
 const css=document.createElement('style');
 css.textContent=`
 #studio-workspace{display:contents}
 #deskOpen{color:#84f4d9;background:#173e4a;border-color:#41716f;padding-inline:11px}
 #deskOpen:hover{color:#c4fff4;background:#245365}
 body>header .file-name{flex:1 1 auto;min-width:0}
 @media(max-width:1100px){body>header{gap:9px;padding-inline:9px}#deskOpen{padding-inline:7px}.brand span{display:none}}
 @media(max-width:800px){body>header .file-name{display:none}body>header nav{margin-left:auto}#deskOpen svg{display:none}}
 @media(max-width:600px){body>header .brand{display:none}#deskOpen{font-size:12px;padding-inline:5px}}
 @media(max-width:425px){body>header{gap:3px;padding-inline:4px}#deskOpen span{display:none}body>header #deskOpen svg{display:block;margin:0;width:15px}body>header nav{gap:3px}}
 `;
 document.head.append(css);
}
async function init(){
 if(parent!==self&&Object.hasOwn(nav,location.hash.slice(1))){
  parent.postMessage({type:'studio:return',tab:location.hash.slice(1)},'*');
  return;
 }
 if(!enginePath&&!window.studio?.ai){requestAnimationFrame(init);return;}
 host.style.visibility='visible';
 document.body.append(host);
 root.innerHTML=`<style>${CSS}</style><dialog id="desk" aria-label="SVG Live2D Studio 工作台">${shell()}</dialog>
    <dialog id="detail" aria-label="详情"></dialog>
    <dialog id="panel" aria-label="Studio 内嵌工具"></dialog>
    <aside id="assist" aria-label="AI 局部试算" hidden>${assistantPanel()}</aside><div id="editor-note" hidden role="status"></div>`;
 desk=find('#desk');modal=find('#detail');content=find('#content');search=find('#query');
 events();panelEvents();
 const route=location.hash.slice(1);
 if(!['portrait','open','new','editor'].includes(route))showDesk(route);
 if(enginePath&&!(await startEditor(route)))return;
 mountHeader();
 $id('open').onclick=loadFile;
 $id('open').title='打开 SVG、分层 PSD、角色或分场工程';
 if(desktop){
  try{
   const {folder}=await window.workshop('info');
   state.base=folder;
   if(desk.open)render();
  }catch(error){toast(error.message);}
 }
}
init();
