import {strike} from './example-strike.mjs';
import {documentSession} from './model.mjs';

const shape=(d,fill)=>['path',{d,fill}];
function jade(){
  return ['g',{id:'jade-mail'},
    shape('M160 141L217 135L229 155L179 172L151 156Z','#0d2942'),
    shape('M155 152Q160 132 177 131L197 141L186 162L162 168Z','#cffbd4'),
    shape('M155 152L172 136L192 142L185 162L162 166Z','#0b6c74'),
    shape('M151 154L169 149L193 140L176 154L158 161Z','#49c5a5'),
    shape('M173 136L184 146L180 147L167 141Z','#eab554'),
    shape('M191 142L214 137L224 154L192 164L187 160Z','#ecb75f'),
    shape('M194 145L214 139L216 154L192 162Z','#124d65'),
    shape('M194 148L204 144L196 152L204 157L193 156Z','#63dec2'),
    shape('M205 145L212 142L209 149L214 153L206 154L202 150Z','#adebd4'),
    shape('M182 143L189 151L182 160L175 151Z','#f7df8d'),
    shape('M182 147L186 151L182 156L178 151Z','#08676e')];
}

function scarlet(){
  return ['g',{id:'fire-silk'},
    shape('M155 139L184 130L208 138L220 135L228 154L204 164L166 173L150 156Z','#692841'),
    shape('M158 139L188 132L203 142L179 162L155 157Z','#de5134'),
    shape('M154 157L176 160L196 143L192 159L179 168L163 169Z','#a13042'),
    shape('M158 139L177 132L168 141L184 138L165 151Z','#ffb855'),
    shape('M158 146L174 134L192 133L174 139Z','#fff2b1'),
    shape('M187 136L205 141L199 162L184 166L191 148Z','#ffcc64'),
    shape('M192 140L204 142L197 158L190 160L195 148Z','#982744'),
    shape('M201 144L219 138L225 153L198 161Z','#3f2542'),
    shape('M202 146L215 142L221 153L200 158Z','#d74935'),
    shape('M205 154L212 143L211 151L219 152Z','#ffd06b')];
}

// The whole wardrobe changes depth together. Each attachment can still be selected and rebound.
export function garb(){
  const m=strike(),{rig,animation,source:{svg}}=m;
  m.title='金羽巡卫 · 试甲';
  const i=svg.findIndex(n=>n[1]?.id==='sleeve');
  svg.splice(i,1,['g',{id:'bracers'},svg[i],jade(),scarlet()]);
  rig.orders[0].targets=['helmet','bracers'];
  const order=animation.propertyTracks.find(r=>r.kind==='order');
  order.keys[1][1]=['bracers','helmet'];
  rig.slots.push({id:'armor',active:'steel',choices:{steel:'sleeve',jade:'jade-mail',scarlet:'fire-silk'}});
  rig.meshLinks=[{id:'jade',target:'jade-mail',source:'sleeve'},
    {id:'scarlet',target:'fire-silk',source:'sleeve',ownDeform:true}];
  const cuff=animation.propertyTracks.find(r=>r.kind==='deform');
  const mesh=rig.skins.find(s=>s.id==='sleeve').mesh;
  const keys=cuff.keys.map(([t,v,...rest])=>[t,v.map(([a,b],i)=>{
    const [x,y]=mesh.vertices[i];
    const fold=Math.max(0,1-Math.abs(x-170)/28);
    return [a*.4-fold*3,b*1.4+fold*(y-149)*.08];
  }),...rest]);
  animation.propertyTracks.push({...cuff,id:'silk-fold',target:'scarlet',keys});
  rig.outfits[0].label='绯红长披风';rig.outfits[1].label='霜刃';
  for(const [id,label] of [['jade','翠羽护臂'],['scarlet','赤焰绢袖']])
    rig.outfits.push({id,label,exclusive:'sleeve',matchBase:true,choices:{armor:{steel:id}}});
  rig.outfitStack=['crimson','jade'];
  animation.clips=animation.clips.filter(c=>c.id!=='draft');
  documentSession(m);
  return m;
}
