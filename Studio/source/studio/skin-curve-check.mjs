import {makeCurveRig} from './skin-curve.mjs';
import {makeCurveSheets} from './skin-curve-sheet.mjs';

export function checkCurveDefinitions(rig,index,checkCage) {
  const curves=rig.curves??[];
  if (!curves.length)return;
  const require=(ok,msg)=>{if(!ok)throw Error('中线绑定无效 '+msg);};
  const pair=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
  function stations(uu){return uu.length>=2&&uu[0]===0&&uu.at(-1)===1&&uu.every((s,i)=>Number.isFinite(s)&&(!i||s>uu[i-1]));}
  const targets=new Set(curves.map(c=>c.target));
  const byId=new Map(curves.map(c=>[c.id,c]));
  const singles=new Set(curves.filter(c=>!c.sheet).map(c=>c.target));
  for(const target of singles)require(curves.filter(c=>c.target===target).length===1,'同一对象的多束中线需要显式确认连续材料');
  for (const c of curves){
    require(['g','path','use','polygon','polyline','rect','ellipse','circle'].includes(index.get(c.target)?.[0]),'绘制对象 '+c.target);
    require(Array.isArray(c.spine)&&c.spine.length>=3&&c.spine.every((p,i)=>pair(p)&&(!i||Math.hypot(p[0]-c.spine[i-1][0],p[1]-c.spine[i-1][1])>1e-8)),c.id+' 需要至少三个不同的连续节点');
    if(c.spineSource!=null)require(index.has(c.spineSource),'中线来源已移除，请改选源路径并重新绑定 '+c.spineSource);
    require(c.space==null||c.space==='svg-rest','坐标系');
    require(Array.isArray(c.widths)&&c.widths.every(p=>pair(p)&&p[1]>0)&&stations(c.widths.map(p=>p[0])),'截面半宽');
    require(c.caps==null||pair(c.caps)&&c.caps.every(v=>v>=0),'根梢端盖长度');
    require(c.sectionAxis==null||pair(c.sectionAxis)&&Math.abs(Math.hypot(...c.sectionAxis)-1)<1e-6,'平行截面需要单位方向');
    require(Array.isArray(c.controls)&&stations(c.controls.map(k=>k.u)),'沿静止弧长递增的控制站');
    require((c.controls[0].drivers??[]).length===0,'发根截面需要固定');
    for(const k of c.controls)for(const d of k.drivers??[]){
      require(Object.hasOwn(rig.parameters,d.parameter)&&Number.isFinite(d.gain)&&(d.rest==null||Number.isFinite(d.rest)),'角度参数');
    }
    require(c.tolerance==null||Number.isFinite(c.tolerance)&&c.tolerance>0,'曲线误差');
    require(c.segments==null||Number.isInteger(c.segments)&&c.segments>=2&&c.segments<=96,'均匀截面数');
    if(c.parent)require(typeof c.parent.id==='string'&&Number.isFinite(c.parent.at)&&c.parent.at>=0&&c.parent.at<=1&&
      pair(c.parent.span)&&c.parent.span[0]>=-1&&c.parent.span[1]<=1&&c.parent.span[0]<c.parent.span[1],'连接区间');
    if(c.sheet!=null){
      require(c.sheet.material==='continuous','共同材质必须显式确认连续');
      const trim=c.sheet.trim??{};
      require(typeof trim==='object'&&!Array.isArray(trim)&&Object.entries(trim).every(([key,rail])=>
        ['start','end'].includes(key)&&Array.isArray(rail)&&rail.length>=2&&rail.every((p,i)=>pair(p)&&(!i||Math.hypot(p[0]-rail[i-1][0],p[1]-rail[i-1][1])>1e-8))),'材料静止分界需要有效折线');
    }
    if(c.materialField)require(!c.sheet&&!c.parent&&!curves.some(k=>k.parent?.id===c.id),'二维材质域使用独立曲线；主子束应使用共同分叉曲面');
    if(c.parent)require(Boolean(c.sheet)===Boolean(byId.get(c.parent.id)?.sheet),'独立绘片与共同材料不能直接共用曲线截面');
    require(!(rig.skins??[]).find(s=>s.target===c.target)?.mesh,'同一目标的曲线和手绘网格只能选一个');
    function separate(n){for(const child of n.slice(2).filter(Array.isArray)){require(!targets.has(child[1].id),'互相穿插的发束需要独立绘制片段');separate(child);}}
    separate(index.get(c.target));
  }
  const graph=makeCurveRig(rig);
  for(const r of graph.items.values())checkCage(r.mesh);
  for(const sheet of makeCurveSheets(graph.items).values())checkCage(sheet.mesh);
}
