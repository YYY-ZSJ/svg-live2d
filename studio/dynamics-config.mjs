const drawable = new Set(['g','path','use','rect','circle','ellipse','polygon','polyline','line','image','text']);
const pair = value => Array.isArray(value) && value.length===2 && value.every(Number.isFinite);

export function checkSpring(spring, model, index, springs) {
  if (!drawable.has(index.get(spring.target)?.[0])) throw Error('惯性目标必须是已有 SVG 绘图对象');
  if (springs.some(s=>s.id!==spring.id && s.target===spring.target)) throw Error('该对象已有惯性绑定');
  if (spring.group!=null && !(model.rig.physicsGroups??[]).some(g=>g.id===spring.group)) throw Error('惯性所选物理组不存在');
  if (spring.driver==null && spring.group==null || spring.driver!=null && !Object.hasOwn(model.rig.parameters,spring.driver)) throw Error('请设置已有驱动参数或物理组');
  if(spring.weight!==undefined&&(!Number.isFinite(spring.weight)||spring.weight<0||spring.weight>1))throw Error('惯性输出权重应在 0 至 1 之间');
  const linked=spring.anchor==='strand', strand=linked?model.rig.strands?.find(s=>s.target===spring.target):null;
  if (spring.anchor!==undefined && !['local','strand'].includes(spring.anchor)) throw Error('惯性固定点来源无效');
  if (linked && !strand) throw Error('找不到所引用的发束固定点');
  const root=linked?strand.root:spring.root, tip=linked?strand.tip:spring.tip;
  if (!['rotate','bend'].includes(spring.kind) || !pair(root)) throw Error('请设置局部固定点和惯性类型');
  if (spring.kind==='bend' && (!pair(tip) || Math.hypot(tip[0]-root[0],tip[1]-root[1])<1e-8)) throw Error('弯曲需要与固定点不同的局部梢点');
  if (!Number.isFinite(spring.gain)) throw Error('惯性驱动增益无效');
  if (!(Number.isFinite(spring.frequency) && spring.frequency>0 && spring.frequency<=60)) throw Error('弹性频率应在 0 至 60 Hz 之间');
  if (!(Number.isFinite(spring.damping) && spring.damping>0 && spring.damping<=10)) throw Error('阻尼比应大于 0，至多为 10');
  if (!(Number.isFinite(spring.limit) && spring.limit>0 && spring.limit<=180)) throw Error('惯性摆幅上限应在 0 至 180 度之间');
  if (!['rest','cycle'].includes(spring.initial)) throw Error('初态应为 rest 或 cycle');
}

export const springDefaults={kind:'rotate',gain:1,frequency:2.2,damping:0.48,limit:35,initial:'rest'};
