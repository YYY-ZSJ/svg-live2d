import fs from 'node:fs';
import {workshopCases} from '../workshop-cases.mjs';

const json=file=>JSON.parse(fs.readFileSync(new URL(file,import.meta.url),'utf8'));
const portrait=json('../roadmap-evidence/artist-portrait.json');
const dance=json('../roadmap-evidence/artist-dance.json');
const edge=json('../examples/find-unmatte/proof.json');
const sleeve=json('../examples/artist-wave/proof.json');
const tube=json('../examples/find-points/proof.json');

const wave={
  id:'wave',name:'下午好',title:'下午好',technique:'肩袖接线',tint:'#f1e5d9',
  original:'artist-wave',credit:'Business Woman (#1e) · oksmith · CC0',
  recipe:'artist-wave/answer.json',patch:'artist-wave/polish.json',
  goal:'先望过来，再抬手打招呼。让衣袖和头发跟上，最后自然循环。',
  markers:[[.68,'抬臂'],[1.56,'挥手'],[1.89,'屈肘'],[3.13,'收臂']],
  at:1.56,focus:[63,236,154,195]
};

function parrotCase(){
  const {sha256,costs}=json('../examples/artist-parrot/evidence.json');
  return {
    id:'parrot',name:'枝头侧听',title:'枝头侧听',technique:'眼神与停栖',tint:'#f8ecd6',
    original:'artist-parrot',credit:'Parrot Colour · j4p4n · CC0',origin:'https://openclipart.org/detail/302549/parrot-colour',
    recipe:'artist-parrot/pose.json',patch:'artist-parrot/detail.json',records:['audit.json','evidence.json'],
    movieVersion:'after',movieSize:[1152,1980,60],movieHash:sha256['master.mp4'],
    goal:'听见轻响，先看过去，歪头确认，再收翅。让尾羽稍晚停下，脚爪扣紧原来的枝条。',
    at:.38,focus:[36,1,42,32],markers:[[.38,'看过去'],[1.17,'歪头'],[1.73,'收翼'],[1.94,'尾羽']],
    query:{ids:['path7996'],points:{region:[54,10,7,8],kind:'point'}},
    issue:'眼圈跟着整颗头一起转，少了警觉的一瞥。翅膀收起时带动了原本应当静止的枝条。',
    fix:'先让眼圈向声源轻移。收窄翼尖的变形范围，把翼缘与枝条分开检查。',
    check:'放大看 0.38 秒的眼神，再回到全幅看收翼。32 处固定点在 278 个时刻的最大偏移小于 0.0005 个原画单位。',
    costs:[cost('探索与试片',costs.try),cost('从原画复跑',costs.replay),cost('交付',costs.delivery),cost('附加检查',costs.qa)],
    note:'输入含配方正文。探索包含两次翻面失败。两次复跑从原画建稿再局部返修，不包括首次判断、看图和外部检查。'
  };
}

export function deskCases({parrot=false}={}){
  const other=Object.fromEntries(workshopCases().filter(c=>c.original).map(c=>[c.id,c]));
  return [
    {...wave,origin:'https://openclipart.org/detail/327517',movieVersion:'after',
      movieSize:[992,1240,30],movieHash:'a7d3b2f9fdc33c987c7d5caf7c4d7067b621004ec47312d5f57aed7229a5ac9b',
      query:{ids:['native-path-26'],points:{region:[172,257,29,74],kind:'point'}},
      issue:'挥手时腋下多了一个尖角，屈肘时两片袖子的线头错开。',
      fix:'沿接缝调整肩肘支点，补偿手腕位置。拆开胸片直边，保留原来肩线的起笔。',
      check:'132 次量测中，肘线最大距离由 2.188 降到 0.010 以内。3.13 秒腋线合拢，静止时保留原稿两处留线。',
      costs:[['基础制作',59,14865,11237,39389,30736],['基础定稿',1,1846,137,4880,414],cost('精修探索',sleeve.allAttempts),cost('精修定稿',sleeve.finalPatch)],
      note:'两阶段合计 97 次。初版和精修各有一次定稿，均在各自阶段内。基础制作含 3 次失败和 1 次中断，中断回执缺失。计入了重复提交的配方正文。'},
    {...other.robot,patch:'find-points/clear.json',technique:'单柄修形',at:41/30,focus:[-53,385,235,210],
      markers:[[0,'起笔'],[41/30,'擦壳'],[1.855,'挥钳'],[76/30,'回落']],
      origin:'https://openclipart.org/detail/289366/friendly-robot-in-yellow',movieVersion:'before',
      movieSize:[680,890,30],movieHash:'03406dde774e459d4a04a0da05ec4e259f0154ff375100a49ca5a9b3d1438ddc',
      query:{ids:['path6506-0-1-2-0'],points:{region:[80,417,5,5],kind:'handle'}},
      issue:'挥钳时灰色软管擦过头壳。它的第一个控制柄落在可见曲线外。',
      fix:'保留软管两端，只移动第一段的 c1 柄。原画坐标用来选框，写回路径时使用本地坐标。',
      check:'100 个时刻中，肩端在外而臂身碰壳由 51 次降至 0 次。肩端本身被头壳遮挡的 26 次保留。静止曲线也有变化。',
      costs:[['基础制作',28,2223,4471,6041,12471],['定稿重放',1,888,75,2129,220],cost('精修复做',tube.replayFromFreshRig)],
      note:'基础制作含 11 次帮助和 4 次失败。定稿重放另测。精修复做只算查柄、改稿和重开三步，含配方正文，未计独立的误差量测。'},
    {...other.portrait,name:'听见了',technique:'闭眼修形',patch:json('portrait-earlier.json'),reverse:true,
      markers:[[.38,'移眼'],[1.25,'半闭'],[1.29,'合眼'],[1.4,'睁眼']],at:1.25,focus:[53,85,104,36],
      origin:portrait.source.origin,movieVersion:'after',
      movieSize:[1120,1280,30],movieHash:'62fcb6f9681381ac8c4218def4ff3f6bd8323a8fc398deb1998f5911fa1840a0',
      query:{ids:['lid-accent'],points:{region:[69,102,9,6],kind:'handle'}},
      issue:'眼白和卷发在同一条复合路径里。初次补睫线时，半闭的眼睛上浮出一条灰影。',
      fix:'改动新增的眼睑线，让它先收窄再显现。对照稿按实际试作记录恢复旧眼睑，其余部分沿用定稿。',
      check:'1.25 秒看两条线的粗细，1.29 秒看闭合轮廓。只验证了这个小幅转头，未补绘被挡住的另一侧。',
      costs:[cost('完整制作',portrait.all),cost('定稿输入',portrait.final),['改睫线',1,358,34,821,98]],
      note:'完整制作包含内联配方、改睫线、定稿、看片和导出。下面两项均在总数中。查询只取上眼睑新画的一个柄，原画的 6,298 个点未拆分。'},
    {...other.dance,name:'踏风',technique:'透明边缘',patch:other.dance.alternate.recipe,alternate:undefined,
      at:.22,focus:[134,805,155,155],markers:[[0,'原位'],[.22,'压步'],[.56,'后踢'],[2.26,'伸臂']],
      origin:dance.url,movieVersion:'before',
      movieSize:[1252,2000,60],movieHash:'61171e9607cb637695566e1db0854580ed443089b17f3f0655088b41c28ea765',
      query:{ids:['paper','dp_path610','dp_path280'],detail:'table'},
      issue:'纸色也画进了原稿，去掉底色后，衣裙和鞋边残留浅灰轮廓。',
      fix:'隐藏独立纸层和四块原绘纸色，再把外缘的 40 块灰墨改成带透明度的深色，保留鞋白、裙白和眼白。',
      check:'1252 × 2000 校样中，原位和压步的灰亮连片各从 26 处降至 0 处。626 × 1000 压步仍有 4 处候选。成片使用纸底。',
      costs:[cost('纸底制作',dance.cost.full),cost('纸底定稿',dance.cost.replayWithinFull),
        cost('去纸试作',dance.cost.additional.paperToAlpha),cost('灰边返修',{...dance.cost.additional.edgeInk,inputBytes:2542,outputBytes:9989}),
        cost('抬腕练习',{...dance.cost.additional.wrist,inputBytes:534,outputBytes:461}),
        cost('纸色短指令复验',{calls:1,...edge.oneCall.new})],
      note:'纸底制作含 6 次失败及定稿。去纸、灰边与抬腕练习另计，四阶段共 114 次。纸底定稿另有 2,637 字节、1,332 个 Token 的配方正文。最后一行是另一次复验，已选好 40 块灰边。同样的命令、工程和校样，输入从 725 降到 265 个 Token。'},
    ...(parrot?[parrotCase()]:[])
  ];
}

function cost(label,r){
  return [label,r.calls,r.inputWithRecipeTokens??r.inputTokens+(r.recipeTokens??0),r.outputTokens,r.inputWithRecipeBytes??r.inputBytes+(r.recipeBytes??0),r.outputBytes];
}
