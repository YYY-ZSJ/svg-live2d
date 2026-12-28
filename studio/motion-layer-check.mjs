const within = (n,min,max)=>Number.isFinite(n) && n>=min && n<=max;
const nonnegative = n=>Number.isFinite(n) && n>=0;

// Apply only when editing. A saved reverse layer may intentionally start at zero.
export function entryOnTurn(next,duration,{rate=1,offset=0}={}){
  if(next<0&&rate>0&&offset===0)return {offset:duration};
  if(next>0&&rate<0&&offset===duration)return {offset:0};
  return {};
}

export function checkLayer(layer, clips, duration) {
  const clip=clips.find(c=>c.id===layer.clip);
  if (!clip) throw Error('请指定已有片段');
  if (!within(layer.start,0,duration) || !within(layer.end,0,duration) || layer.start>=layer.end) throw Error('片段在时间轴上的起止无效');
  if (!within(layer.offset,0,clip.duration) || !Number.isFinite(layer.rate) || layer.rate===0) throw Error('片段入口或播放速度无效');
  if (!within(layer.weight,0,1) || !['override','add'].includes(layer.mode)) throw Error('混合权重或方式无效');
  if(layer.volume!==undefined&&!within(layer.volume,0,8)||layer.pan!==undefined&&!within(layer.pan,-1,1)||
    layer.muted!==undefined&&typeof layer.muted!=='boolean')throw Error('声音层音量、左右平衡或静音状态无效');
  if (layer.eventMinWeight!==undefined && !within(layer.eventMinWeight,0,1)) throw Error('事件最低权重应在 0 到 1 之间');
  if(layer.drivePendulums!==undefined&&typeof layer.drivePendulums!=='boolean')throw Error('drivePendulums 必须是布尔值');
  if(layer.fadeCurve!=null&&!['linear','sine'].includes(layer.fadeCurve))throw Error('未知混合层淡入曲线');
  if (!nonnegative(layer.fadeIn) || !nonnegative(layer.fadeOut) || (!clip.mix&&layer.fadeIn+layer.fadeOut>layer.end-layer.start)) throw Error('淡入淡出超出播放区间');
  if (typeof layer.loop!=='boolean' || typeof layer.enabled!=='boolean') throw Error('循环和启用状态必须是布尔值');
}
