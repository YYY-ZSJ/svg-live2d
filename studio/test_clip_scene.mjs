import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';

export function clipScene(){
  const m=blankProject('前臂随动的两层剑气',120,80);
  const marker=(id,x)=>['rect',{id,x:String(x),y:'3',width:'8',height:'6',fill:'lime'}];
  const rect=(fill,id)=>['rect',{id,fill,x:'-38',y:'-44',width:'220',height:'160'}];
  m.source.svg.push(['defs',{},
    ['clipPath',{id:'cut'},['rect',{x:'25',y:'16',width:'68',height:'44'}]],
    ['clipPath',{id:'ratio',clipPathUnits:'objectBoundingBox'},['rect',{x:'.3',y:'.25',width:'.35',height:'.5'}]],
    ['mask',{id:'dent',maskUnits:'userSpaceOnUse'},['rect',{x:'25',y:'16',width:'68',height:'44',fill:'white'}]]],
    ['g',{transform:'translate(107 7) scale(-.97 .92) rotate(-12 60 40)'},rect('#267fed','aura')],
    ['g',{transform:'translate(3 -7) rotate(4)'},['g',{id:'arc'},rect('rgba(250,18,47,.6)','trail')]],
    marker('before',2),marker('after',110));
  m.rig.bones=[{id:'upper',x:30,y:40,angle:0,length:20},{id:'lower',parent:'upper',x:20,y:0,angle:0,length:45}];
  const targets=['before','aura','arc','after'];
  m.rig.slots=targets.map(id=>({id,choices:{on:id},active:'on'}));
  m.rig.attachments=[
    {id:'slice',kind:'clip',bounds:'arm',startSlot:'aura',endSlot:'arc'},
    {id:'arm',kind:'bounds',space:'bind',points:[[39,32],[51,28],[93,33],[93,48],[55,49],[39,45]],
      weights:[{upper:1},{upper:.55,lower:.45},{lower:1},{lower:1},{upper:.4,lower:.6},{upper:1}]},
    {id:'tip',kind:'point',bone:'lower',point:[43,0]}];
  m.animation.duration=2;
  m.animation.propertyTracks=[
    {id:'swing',kind:'bone',target:'lower',channel:'angle',keys:[[0,0],[.5,37],[1,0],[1.5,-33],[2,0]]},
    {id:'aim',kind:'bone',target:'upper',channel:'angle',keys:[[0,0],[.5,-8],[1,0],[1.5,8],[2,0]]}];
  const delta=offset=>[0,0,1,1,0,0].map((on,i)=>[0,on*offset*(i===2?1:-1)]);
  documentSession(m).dispatch({op:'property-set',id:'shape',value:{kind:'bounds',target:'arm',channel:'offsets',
    keys:[[0,delta(0)],[.5,delta(3)],[1,delta(0)],[1.5,delta(2)],[2,delta(0)]]}});
  return m;
}

export function clipOrder(){
  const m=blankProject('换位穿过剑气',120,80),names=['left','gate','center','right'],colors=['#e77542',null,'#1765de','#29b8ac'];
  m.source.svg.push(['g',{id:'gate'}]);
  for(const [i,id] of ['left','center','right'].entries()){
    m.source.svg.push(['rect',{id,x:String(40*i+4),y:'5',width:'32',height:'70',rx:'4',fill:colors[names.indexOf(id)]}]);
  }
  m.rig.slots=names.map(id=>({id,choices:{on:id},active:'on'}));
  m.rig.orders=[{parent:'drawing',id:'lift',targets:names,setup:true}];
  m.rig.attachments=[{id:'edge',kind:'bounds',points:[[0,0],[120,0],[120,40],[0,40]]},
    {id:'mask',kind:'clip',bounds:'edge',order:'lift',startSlot:'gate',throughEnd:true}];
  m.animation.duration=2;
  m.animation.propertyTracks=[{kind:'order',target:'lift',channel:'sequence',id:'switch',
    keys:[[.5,['center','gate','right','left']],[1,['right','center','gate','left']],[1.5,null]]}];
  return m;
}

export function clipResources(){
  const m=clipScene(),choices={},stops=[],keys=[];
  const cases=[
    {resource:'cut',space:'root'},
    {resource:'cut',space:'bone',bone:'lower'},
    {resource:'cut',space:'target'},
    {resource:'ratio'},
    {resource:'dent'}];
  m.rig.attachments.shift();
  for(const [i,rule] of cases.entries())for(const inverse of [false,true]){
    const step=2*i+Number(inverse),choice='variant'+step;
    m.source.svg.push(['g',{id:choice}]);
    choices[choice]=choice;keys.push([step/4,step]);
    if(step)stops.push({at:step-.5,choice});
    m.rig.attachments.push({id:'window'+step,kind:'clip',startSlot:'aura',endSlot:'arc',
      when:{slot:'switcher',choice},...rule,inverse});
  }
  m.rig.parameters.switcher={min:0,max:9};
  m.pose.switcher=0;
  m.rig.slots.push({id:'switcher',choices,active:'variant0',parameter:'switcher',stops});
  m.animation.duration=2.5;
  m.animation.tracks.switcher=keys;
  documentSession(m);
  return m;
}
