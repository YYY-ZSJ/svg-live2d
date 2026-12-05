const drawable = new Set(['g','path','use','rect','circle','ellipse','polygon','polyline','line','image','text']);
const pair = value => Array.isArray(value) && value.length===2 && value.every(Number.isFinite);

export function checkSpring(spring, model, index, springs) {
  if (!drawable.has(index.get(spring.target)?.[0])) throw Error('惯性目标必须是已有 SVG 绘图对象');
  if (springs.some(s=>s.id!==spring.id && s.target===spring.target)) throw Error('该对象已有惯性绑定');
  if (!Object.hasOwn(model.rig.parameters,spring.driver)) throw Error('惯性驱动参数不存在');
  if (!['rotate','bend'].includes(spring.kind) || !pair(spring.root)) throw Error('请设置局部固定点和惯性类型');
  if (spring.kind==='bend' && (!pair(spring.tip) || Math.hypot(spring.tip[0]-spring.root[0],spring.tip[1]-spring.root[1])<1e-8)) throw Error('弯曲需要与固定点不同的局部梢点');
  if (!Number.isFinite(spring.gain)) throw Error('惯性驱动增益无效');
  if (!(Number.isFinite(spring.frequency) && spring.frequency>0 && spring.frequency<=60)) throw Error('弹性频率应在 0 至 60 Hz 之间');
  if (!(Number.isFinite(spring.damping) && spring.damping>0 && spring.damping<=10)) throw Error('阻尼比应大于 0，至多为 10');
  if (!(Number.isFinite(spring.limit) && spring.limit>0 && spring.limit<=180)) throw Error('惯性摆幅上限应在 0 至 180 度之间');
  if (!['rest','cycle'].includes(spring.initial)) throw Error('初态应为 rest 或 cycle');
}

export const springDefaults={kind:'rotate',gain:1,frequency:2.2,damping:0.48,limit:35,initial:'rest'};
