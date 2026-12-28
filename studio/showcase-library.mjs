import {fox,vowelCues} from './example-fox.mjs';
import {turn} from './example-turn.mjs';
import {lantern} from './example-lantern.mjs';
import {expressionLesson,revisedEyes} from './example-expression.mjs';
import {hairTest} from './example-pendulum.mjs';
import {veil} from './example-veil.mjs';
import {collar} from './example-collar.mjs';
import {elbowLesson} from './example-elbow.mjs';
import {riverDragon} from './example-river.mjs';
import {banner} from './example-banner.mjs';
import {strike,revisedSleeve} from './example-strike.mjs';
import {watchScout} from './example-watch.mjs';
import {garb} from './example-garb.mjs';
import {slash} from './example-slash.mjs';
import {dial} from './example-dial.mjs';
import {grip} from './example-grip.mjs';
import {step} from './example-step.mjs';
import {cape} from './example-cape.mjs';
import {svgXml} from './document-read.mjs';

const starter={starter:true};
function lesson(id,group,title,detail,time,model,options={}){
  return {id,group,title,detail,time,model,...options};
}

export function library({wav,head,foot}){
  const eyes=expressionLesson(wav,starter),blade=strike();
  const cues=['time,shape',...vowelCues().map(c=>c.time+','+c.shape)].join('\n')+'\n';
  return [
    lesson('turn','角色','星岚回眸','沿时间轴转过一整圈，观察侧脸轮廓、耳朵绘序和后脑的发结。',.62,turn()),
    lesson('game','游戏','金羽巡卫','试场里按 J 挥剑、K 受击、L 换披风。命中前受击会打断这次攻击。',.29,watchScout(),
      {demo:'进入试场',sdk:['phaser-actor.mjs','phaser-plugin.mjs']}),
    lesson('avatar','角色','琥珀说话','拖动头像控制目光和俯仰。对照 A、I、U、M 四组口形和时间标记。',.37,fox(wav),
      {demo:'拖动头像',sdk:['web-runtime.mjs','performance-audio.mjs'],extra:['voice.csv','口形时刻表',cues]}),
    lesson('lantern','角色','九格转头',head?'拖动转头方向盘，检查下颌、眉眼和耳坠。练习稿保留正面分层。':'在转头面板选择五官，按正面分层生成九格并复核下颌。',.66,head??lantern(wav),
      {starter:head?lantern(wav):null}),
    lesson('expression','角色','换瞳与抬眉','打开练习稿，重新导入金色眼睛的 SVG。检查眨眼和抬眉时的新瞳孔。',.55,expressionLesson(wav,{gold:true}),
      {starter:eyes,extra:['eyes-v2.svg','换瞳画稿',svgXml(revisedEyes(eyes))]}),
    lesson('veil','角色','星形镂空','检查透明薄纱、星形镂空和发束在转头时的遮挡。',.8,veil()),
    lesson('elbow','绑定','织金袖','选 woven 给 shade 刷权重，同步 lining 和 trim。勾选「落笔前试刷主轴」比较极限屈肘。',.81,elbowLesson()),
    lesson('collar','绑定','立领松扣','俯仰带动衣领接缝。比较双向贴合和解开衣扣后的轮廓。',.71,collar(),{starter:collar(starter)}),
    lesson('river','绑定','沧鳞游尾','移动曲线路径的控制柄，观察八节尾骨沿切线转动和伸缩。',1.15,riverDragon()),
    lesson('banner','绑定','踏浪游鲤旗','分别拖动 wind、cast 和 flick，检查三层网格里的鱼鳍和遮罩。',.64,banner()),
    lesson('strike','游戏','回锋换袖','停在第 12 帧，观察剑光、命中事件和袖口的局部修形。新版袖子带一枚星针。',.49,blade,
      {extra:['sleeve-v2.svg','新版袖子',revisedSleeve(blade)]}),
    lesson('garb','游戏','试甲','在播放器的「选项」里切换翠羽护臂和赤焰绢袖，观察共享网格与独立褶皱。',.44,garb()),
    lesson('slash','游戏','刀光与挂点','沿剑尖检查换刃、双色高光、裁切轮廓和逐帧刀光。',.34,slash()),
    lesson('step','游戏','踏板回弹',foot?'停在半秒处，核对脚底接触、踏板回弹和两条声音轨。':'选择脚底锚点，比较锁定区间前后的接触位置。',.61,foot??step({fixed:true,audio:false}),
      {starter:step({audio:false})}),
    lesson('cape','动力','起跑与急停','播放完整十秒，查看披风在加速、风场和停下时的延迟与回落。',1.18,cape()),
    lesson('pendulum','动力','发梢星坠','摆链带动发梢和星坠。快速改变左右朝向，再观察末端停稳需要多久。',1.02,hairTest(),{starter:hairTest({planar:false})}),
    lesson('dial','动力','潮汐钟楼','拖动控制杆，对照反向跟随、轴向比例和父子坐标变换。',.69,dial(),{starter:dial(starter)}),
    lesson('grip','动力','蓄力换刃','通过腕骨角度驱动动作滑块，查看蓄力、切换武器和拔剑的衔接。',.55,grip(),{starter:grip(starter)})
  ];
}
