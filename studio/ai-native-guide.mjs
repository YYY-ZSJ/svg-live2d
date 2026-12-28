// 每一例都是可直接交给 ai 文件 do 的请求，不要求手填批事务外壳。
const arm='examples/ai-arm.svgrig.json',face='examples/face-plan.svg';
const lift={op:'param.set',id:'lift',value:{min:0,max:1,default:0}};
const form={op:'form.set',value:{id:'raise',target:'armature',pivot:[0,0],
  axes:[{parameter:'lift',keys:[0,1]}],keys:[{at:[1],value:{angle:28}}]}};
const pin={op:'transform.pivot',id:'armature',space:'root',x:20,y:40};
const browGrid=[
  {op:'param.set',id:'turn',value:{min:-1,max:1,default:0}},
  {op:'param.set',id:'smile',value:{min:0,max:1,default:0}},
  {op:'outline.set',value:{id:'smileBrow',target:'browL',refs:[[1,'q']],
    axes:[{parameter:'turn',keys:[-1,0,1]},{parameter:'smile',keys:[0,1]}],
    keys:[{at:[1,1],value:{offsets:[[4,-12]]}}]}},
  {op:'pose',values:{turn:1,smile:1}}];
const members={white:['whiteL'],iris:['irisL','pupilL'],light:['lightL'],upper:['upperL'],lower:['lowerL'],brow:['browL']};

export const nativeGuide={
  'gradient.set':{intent:'渐变',file:'examples/artist-owl/night2.svg',use:'新建线性渐变并沿用原有色标。href 用本稿内的引用。target 默认改填充，改描边加 paint:"stroke"。',example:{ops:[
    {op:'gradient.set',id:'lidTilt',type:'linearGradient',href:'#lid',transform:'rotate(18 .5 .5)',target:'lidHighL'}]}},
  'project.set':{intent:'改标题',file:arm,use:'更改工程标题。',example:{ops:[{op:'project.set',title:'清晨的问候'}]}},
  'stencil.set':{intent:'剪眼窗',file:face,use:'给虹膜加裁剪。userSpaceOnUse 采用目标局部坐标。另有同窗高光时用 stencil.apply 复用同一 ID。',example:{ops:[
    {op:'stencil.set',id:'lidEdge',kind:'clipPath',units:'userSpaceOnUse',target:'irisL',
      shape:{id:'openingL',tag:'ellipse',attrs:{cx:0,cy:0,rx:42,ry:31}}}] }},
  create:{intent:'添加',file:arm,use:'新建图形、添加绘片（vector）。同批配 rig 时用顶层 create，查 ai help svg draw。先建组再插入路径。parent 是父组，before 是紧随其后的同级 ID，省略时追加。已有图层改属性用 paint。',example:{ops:[
    {op:'create',tag:'g',id:'air'},
    {op:'create',tag:'path',id:'breeze',parent:'air',attrs:{d:'M80 18 Q96 8 112 18',fill:'none',stroke:'#32818c'}}]}},
  'skin.rebind':{intent:'重绑',file:'examples/sewn-elbow/start.svgrig.json',use:'按已有网格重算权重，localToRoot 是静止部件到原画的矩阵。只改原稿绘片查 reimport，眼发查 binding.rebind。',example:{ops:[
    {op:'skin.rebind',id:'upper',reweight:true,bones:['shoulder','elbow'],influences:2,falloff:3,localToRoot:[1,0,0,1,52,162]}]}},
  group:{intent:'编组',file:arm,use:'groups 在 identify 后、rig 和 pin 前，按对象键序建组，后组可用前组。组名建议加字母前缀。每组只收连续同级 ID，沿用原画顺序。需分段可另用 ops 的 group 加 splitRuns:true，ops 仍在装骨后。',example:{
    revision:0,identify:[{parent:'armature',at:[0],tag:'circle',id:'rim'},{parent:'armature',at:[1],tag:'circle',id:'disk'}],
    groups:{badge:['rim','disk'],limb:['badge','sleeve','hand']},
    rig:{id:'arm',points:[[20,40],[80,40],[130,45]],targets:[{id:'limb',grid:[9,3]}],strict:true,ik:[[0,130,45],[.5,95,85],[1,130,45]]}}},
  reorder:{intent:'调序',file:arm,use:'移动同一父组下的原稿绘片。before 是紧随其后的兄弟 ID，省略则移至最上层。动画绘序用 order.set 或属性帧。',example:{ops:[
    {op:'reorder',id:'guide'}]}},
  'param.set':{file:arm,use:'新增参数，initial 指当前值，default 指复位值。',example:{ops:[{...lift,initial:.5}]}},
  'material-set':{intent:'颜色',file:arm,use:'局部改色或暖光。颜色键按片段局部秒递增，curve 管下一段，add 是线性光 RGB 增量，multiply 和 alpha 为乘数。首尾外保持端值，一次闪光前后写中性键。已有片段只需末条。主轴用 owner:"master" 去掉 clip。单键返修查 material-key。',example:{ops:[
    {op:'motion-clip',id:'spark',duration:1,tracks:{}},
    {op:'motion-layer',id:'flash',clip:'spark'},
    {op:'material-set',owner:'clip',clip:'spark',id:'glint',value:{target:'elbowRivet',keys:[
      {at:.2,curve:'smooth'},{at:.4,add:[.32,.09,.01],curve:'smooth'},{at:.6}]}}]}},
  'material-key':{intent:'单键调色',file:'examples/material-evidence/material.svgrig.json',use:'先用 find {kind:"materials",q:"dye",at:1} 查实际位置。at 必须精确匹配，否则会插入新键。value 覆盖该键，带上要保留的系数和 curve，省略的系数复位。null 删键。以下将末键 alpha 从 0.5 提到 0.72。',example:{ops:[
    {op:'material-key',id:'dye',owner:'master',at:1,value:{multiply:[.5,.75,1],add:[.12,.04,0],alpha:.72,curve:'linear'}}]}},
  'slider.set':{intent:'滑块',file:arm,use:'查已有定义用 find {kind:"sliders",q:"curl"}，单项可直接用作 value。以下用手动值反向选片段的 0.75 秒。',example:{ops:[lift,form,
    {op:'motion-clip',id:'liftArm',duration:1,tracks:{lift:[[0,0,'linear'],[1,1]]}},
    {op:'slider.set',value:{id:'curl',clip:'liftArm',range:[0,1],window:[1,0],value:.25}}]}},
  'outline.set':{intent:'双轴联动',file:face,use:'转头且微笑时额外抬眉。只填两轴均为 1 的角，空格贡献为零。refs 是段号和角色，offsets 为对应的局部位移。首次绑定可带 revision 省略 topology，整条替换须保留段序。改一格查 outline.key，独立叠加查 svg outline。',example:{revision:0,ops:browGrid}},
  'outline.key':{intent:'单格修眉',file:face,use:'已有 smileBrow 时只需末条，at 按轴顺序给格点。value.offsets 按 refs 给全部点的局部位移。',example:{revision:0,ops:[
    ...browGrid,{op:'outline.key',id:'smileBrow',at:[1,1],value:{offsets:[[4,-8]]}}]}},
  'form.set':{intent:'形变',file:arm,use:'用关键形做参数变形。参数 0 保持原位，1 绕对象局部支点 pivot 转 28 度。改已有关键形需保留其余轴和格点。',example:{ops:[lift,form,{op:'pose',values:{lift:1}}]}},
  'form.key':{intent:'绘片显隐',file:arm,use:'显示透明度用 opacity，开关用 visible，缩放用 scale。已有格点用 form.key 整格替换，保留所需旧值。单轴局部改查 forms。',example:{ops:[
    lift,form,{op:'form.key',id:'raise',at:[1],value:{angle:28,opacity:.35,scale:[.8,1]}},{op:'pose',values:{lift:1}}]}},
  'transform.pivot':{file:arm,use:'设置枢轴。root 用画布坐标，local 用对象自身坐标。',example:{ops:[pin]}},
  'transform.around':{intent:'旋转',file:arm,use:'绕枢轴旋转原稿，单位为度。随参数驱动用 form.set。',example:{ops:[pin,{op:'transform.around',id:'armature',space:'local',angle:28}]}},
  'binding.fitEye':{file:face,use:'用 path、ellipse 或 circle 眼白拟合眨眼。换稿后只传 id 重算同眼的开合，替换手调锚点，保留闭合比例。',example:{ops:[
    {op:'param.set',id:'blink',value:{min:0,max:1,default:0}},
    {op:'binding.fitEye',value:{surface:'L',aperture:'whiteL',parameter:'blink',members}},
    {op:'pose',values:{blink:.6}}]}},
  'binding.set':{file:face,use:'先装配双眼和视线轴，再只改左眼视线的局部行程。',example:{
    head:{eyes:true,gaze:true},ops:[{op:'binding.set',kind:'gaze',value:{surface:'L',x:'gazeX',y:'gazeY',travel:[5,2]}}]}},
  batch:{intent:'批量',file:arm,use:'批量编辑用 ops，同批只记一次历史。单独 apply 时用 commands 数组。',example:{
    ops:[lift,form],keys:{params:{lift:[[0,0],[.5,1],[1,0]]}}}}
};
