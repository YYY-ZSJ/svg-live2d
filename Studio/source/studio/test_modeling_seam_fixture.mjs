import {regularCage} from './keyforms.mjs';

// Two separately drawn pieces of a pleated dress. The waist has six corner-to-corner segments.
export function seamFixture(){
  const x=[-36,-24,-12,0,12,24,36],edge=[2,6,1,-4,-2,4,1],upper=regularCage(0,0,1,1,6,2),lower=regularCage(0,0,1,1,6,3);
  upper.vertices=upper.vertices.map((_,i)=>{const k=i%7,j=Math.floor(i/7);return [x[k],[-28,-11,edge[k]][j]];});
  lower.vertices=lower.vertices.map((_,i)=>{const k=i%7,j=Math.floor(i/7);return [x[k]-12,[edge[k],12,28,46][j]+6];});
  const waist=x.map((v,i)=>[v,edge[i]]),skirt=x.map((v,i)=>[v-12,edge[i]+6]);
  const coords=list=>list.map(p=>p.join(',')).join('L'),bodice='M-36,-28L36,-28L'+coords([...waist].reverse())+'Z';
  const lowerShape='M'+coords(skirt)+'L24,52Q-10,49 -48,52Z';
  const svg=['svg',{id:'drawing',xmlns:'http://www.w3.org/2000/svg',viewBox:'0 0 160 128'},
    ['defs',{},['linearGradient',{id:'velvet',x2:'0',y2:'1'},['stop',{offset:'0','stop-color':'#582942'}],['stop',{offset:'1','stop-color':'#d6784c'}]],
      ['linearGradient',{id:'fabric',x2:'1',y2:'.3'},['stop',{offset:'0','stop-color':'#114a52'}],['stop',{offset:'.52','stop-color':'#33958b'}],['stop',{offset:'1','stop-color':'#16435b'}]],
      ['clipPath',{id:'skirt-cut'},['path',{d:lowerShape}]]],
    ['rect',{id:'background',width:'160',height:'128',fill:'#f0dcea'}],
    ['g',{id:'upper-frame',transform:'translate(75 53)'},['g',{id:'bodice'},
      ['path',{id:'linen',d:bodice,fill:'url(#velvet)'}],
      ['path',{id:'collar',d:'M-36,-28H36L25,-21L7,-17L0,-10L-7,-17L-25,-21Z',fill:'#f4d5a6'}],
      ['path',{id:'piping',d:'M-34,-23Q-10,-19 0,-9Q10,-19 34,-23M0,-7V-5',fill:'none',stroke:'#995b3a','stroke-width':'1'}],
      ['circle',{id:'brooch',cx:'0',cy:'-10',r:'2.4',fill:'#e8b95f'}]]],
    ['g',{id:'lower-frame',transform:'translate(87 47)'},['g',{id:'skirt','clip-path':'url(#skirt-cut)'},
      ['path',{id:'skirt-color',d:lowerShape,fill:'url(#fabric)'}],
      ['path',{id:'pleats',d:'M-40,10Q-36,31 -43,53M-21,9Q-19,34 -26,53M-3,0Q-5,34 -3,52M13,11Q14,34 20,52',fill:'none',stroke:'#185c64','stroke-width':'1.6'}],
      ['path',{id:'trim',d:'M-48,44Q-21,40 24,44M-48,47Q-21,43 24,47',fill:'none',stroke:'#e4c497','stroke-width':'1.1'}]]]];
  const axes=[{parameter:'swing',keys:[-1,0,1]}];
  const cloth={id:'cut-bodice',target:'bodice',mesh:upper,weights:{top:1}},hem={id:'cut-skirt',target:'skirt',mesh:lower,weights:{bottom:1}};
  const folds={id:'arched-waist',target:'bodice',axes,keys:[-1,1].map(t=>({at:[t],value:{offsets:upper.vertices.map((p,i)=>[
    t*(i%7-3)*.22,t*Math.sin((i%7+1)*1.6)*2.1*Math.floor(i/7)/2])}}))};
  return {format:'svg-live2d.studio',version:1,revision:0,title:'分片百褶裙 · 六段腰缝',source:{name:'separate-cloth.svg',svg},view:[0,0,160,128],
    pose:{swing:0},rig:{parameters:{swing:{min:-1,max:1}},surfaces:[],strands:[],eyes:[],occlusion:[],
      bones:[{id:'top',x:75,y:26,length:28,angle:0,drivers:{angle:[{parameter:'swing',gain:9}]}},
        {id:'bottom',x:75,y:100,length:43,angle:0,drivers:{angle:[{parameter:'swing',gain:-10}],y:[{parameter:'swing',gain:7}]}}],
      skins:[cloth,hem],forms:[folds]},animation:{duration:3,tracks:{swing:[[0,0],[.8,1],[2.1,-1],[3,0]]}},inspection:{selected:'bodice',point:0},
    history:{cursor:0,entries:[]},provenance:{art:'本仓库绘制的独立矢量上衣与裙身',specified:'材料轮廓和骨架，裙腰六段人工配对',derived:'播放时的接缝与邻近位移'}};
}

export const seamRule={id:'waist',source:'cut-bodice',target:'cut-skirt',sourceEdge:[14,15,16,17,18,19,20],targetEdge:[0,1,2,3,4,5,6],radius:34};
