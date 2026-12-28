import {gameControls} from '../sdk/runtime/example-game-controls.mjs';
import {studioPlugin} from '../sdk/runtime/phaser-plugin.mjs';
import {addActor} from '../sdk/runtime/phaser-actor.mjs';
import {loadModel} from '../sdk/runtime/web-runtime.mjs';
const get=id=>document.getElementById(id),model=loadModel(get('model').textContent);
let hits=0;
const params=new URLSearchParams(location.search),zip=get('zip').textContent;
function preload(){
  if(zip&&params.get('renderer')!=='svg')this.load.binary('scout.atlas','data:application/octet-stream;base64,'+zip);
}
async function create(){
  const g=this.add.graphics();
  g.fillStyle(0xfbe2a2).fillCircle(644,143,68);
  for(let i=0;i<2;i++){
    const row=this.add.graphics().fillStyle(i?0x72aca5:0x99c7b9);
    for(let j=-1;j<14;j++)row.fillCircle(106*j+i*35,396,124+(j*j*23)%95-i*32);
  }
  g.setDepth(0);
  this.add.rectangle(480,483,960,126,0x50867c);
  const marks=Array.from({length:20},(_,i)=>this.add.rectangle(48*i,432+((i*17)%93),i%3*14+8,4,0x9dc8a4,.7));
  const settings={x:512,y:268,width:660,height:550,onEvent:e=>{
    if(e.name==='hit'){document.querySelector('output').textContent='命中 '+(++hits)+' 次';get('tip').animate([{fontSize:'54px'},{fontSize:'24px'}],280);}
  }};
  let pool,main;
  if(params.get('renderer')!=='svg'){
    try{
      pool=await this.studio.open(zip?'scout.atlas':{model},{width:660,height:550,capacity:3,key:'knights'});
      main=pool.add(settings);main.object.setDepth(1);
      pool.update(0);
      get('mode').textContent='Phaser 场景 · '+(pool.stats.prebuilt?'预制 '+pool.stats.textureScale+'×':'动态')+' · '+(this.game.renderer.gl?'WebGL':'Canvas');
      get('allies').hidden=false;
      const allies=[];
      get('allies').onclick=()=>{
        if(allies.length){
          for(const a of allies.splice(0))a.object.destroy();
          get('allies').textContent='召集队友';
        }else{
          for(const x of [185,790]){
            const buddy=pool.add({x,y:292,width:315,height:262});
            buddy.object.setAlpha(.83);buddy.actor.update(x/1000);allies.push(buddy);
          }
          get('allies').textContent='单人试炼';
        }
      };
    }catch(error){
      pool?.dispose();pool=null;main=null;
      get('mode').textContent='SVG · '+error.message;
    }
  }else get('mode').textContent='SVG 矢量模式';
  main??=addActor(this,model,settings);
  const {actor}=main;
  const tick=gameControls(this,actor);
  this.events.on('update',(_,dt)=>{
    for(const m of marks){m.x-=dt*.28;if(m.x<-40)m.x+=1040;}
    tick();
  });
  window.scout=actor;window.scoutView={...main,pool,scene:this};
}
new Phaser.Game({type:params.get('engine')==='canvas'?Phaser.CANVAS:Phaser.AUTO,width:960,height:540,parent:'game',backgroundColor:'#d6e8d9',dom:{createContainer:true},
  plugins:{scene:[{key:'Studio',plugin:studioPlugin(Phaser),mapping:'studio'}]},
  scale:{mode:Phaser.Scale.FIT,autoCenter:Phaser.Scale.CENTER_BOTH},scene:{preload,create},audio:{noAudio:true},banner:false});
