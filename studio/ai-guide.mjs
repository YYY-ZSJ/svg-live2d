import {nativeGuide} from './ai-native-guide.mjs';
import {capabilities} from './capabilities.mjs';

const inspectFrames='两份请求分开写。see \'{"times":[0,0.5]}\' --audit \'{"fps":60}\' --sheet 姿态.png --report 检查.json';

const intro={
  usage:'node studio/cli.mjs ai 工程或分层.svg [see --sheet 图.png | find 关键词 | sample 请求 | do 请求]',
  steps:['先读工程摘要，find 只查要动的部件','do 接内联 JSON、文件或 -，默认试算','另存 --out 工程，或用 --apply 原位写入。可同时 --html 编辑页、--player 播放页、--sheet 对照.png、--commands 命令.json'],
  help:'ai help --find "眼白+标题+导片" 分别找入口和短例，加 --keys 只列入口。ai help 主题 [字段…] 或原生命令，主题加 --keys 列字段。用 + 合查，如 ai help pin one + keys bones。用 ai help --brief head gaze eyes + audit lid 逐项取短例，错词单列。',
  topics:{see:'看原稿与关键帧',audit:'定位异常时刻',issues:'局部查诊断报告',find:'查部件与姿态',adjust:'按原有数值和开关成组修改',pick:'看原画或定位影片绘片',face:'表情',head:'分层头像装配',motion:'动作层与骨骼',timeline:'保留角色，另开主轴',keys:'局部查键和改曲线',forms:'成组修改单轴关键形',pin:'定支点与双稿配对',rig:'装骨、蒙皮与 IK',contact:'检查与修正接触点',take:'查询录制片段',weights:'权重笔刷与 Glue',dynamics:'骨骼物理与烘焙',performance:'录制、口型和原声',svg:'局部改画',reimport:'原稿替换和图层冲突',sculpt:'按画幅局部修形',mesh:'保形加密与回收细分',binding:'原画绑定',scene:'分场',interact:'发布互动页',transfer:'迁移和镜像绑定',psd:'分层画稿',exposure:'遮挡与露底',asset:'Spine 与 Cubism 资产迁移',edit:'校验与撤回'},
  example:{cues:[{at:.5,face:{yaw:.5,blink:1}}]}
};

const topics={
  exposure:{usage:'node studio/cli.mjs exposure 工程 规则或@接触ID [报告.json] [--seam] [--sheet 局部.png] --brief',scope:'--seam 查两件的像素接缝和露底。骨骼接触用 ai help audit。',more:'node studio/cli.mjs exposure --help'},
  issues:{
    usage:'ai 报告.json issues [请求]。不读全份工程，直接查询 --audit --report 已保存的记录。',
    query:{id:'grip',at:'peak',params:['bend']},
    watch:{kind:'watch',id:'eye',at:'peak'},
    change:{kind:'change',at:'peak',params:['blink']},
    contacts:{kind:'contacts',id:'sole',at:'peak'},
    rendering:{kind:'rendering',id:'sleeve',method:'bezier-paths',at:'peak'},
    draws:'kind 为 rendering 时按网格、方法和原因分组。先省略 method 和 at 看概况，再查指定秒数或单组采样面数最高帧。原件、部分原生采样和整组采样均可查，不影响通过判定。',
    notes:'不传 at 列出异常分组，可按 code、id 过滤和 cursor、limit 翻页。指定秒数返回最近的实测时刻，也可选单组的 first 或 peak。翻面返回最差三角形与原位和姿态下的中心。'
  },
  audit:{
    frames:inspectFrames+' 审片可写 {frames:[398,412],fps:60}，按导出帧号取样，含首尾并补关键边界。两端相同查单帧。不与 from、to 混用。',
    lid:{use:'睫线压扁、翻面或闭眼断线检查。放入 --audit，ids 写绑定眼窗的上睫。minScale 是眼窗局部纵向倍率，visible 是最少贡献像素。可按相同顺序列出接替闭睫的 backup。',example:{frames:[398,412],fps:60,watch:{ids:['upperL','upperR'],pixels:[960,960],lid:{minScale:.3,visible:6,backup:['shutL','shutR']}}},
      read:'lid-thin 表示原睫过薄且无替代，lid-flip 表示仍可见的原睫反转，lid-gap 表示两片合计也不足。未列 backup 且不可见的时刻标为 unverified。',query:{id:'upperL',code:'lid-thin',at:'peak'}},
    usage:'动作体检用 ai 工程 see --audit [请求] [--sheet 异常.png] [--report 详细.json]。do 也可用 --audit，失败只输出校样和诊断。本机 Chrome 按姿态求值，--sheet 存图。用 ai 详细.json issues 复查。',
    change:{use:'画面没动或窗外误改。给 do 或 see --compare 旧工程 加 --audit，按当前取景逐帧对比透明画面，可配 --stage。',
      example:{frames:[15,45],fps:60,change:{only:[16,44],minPeak:50,maxOutside:0,pixels:[420,252]}},
      read:'only 含首尾，窗内至少一帧变化达到 minPeak，窗外每帧至多 maxOutside 个像素，默认 0。整段要相同用 change:{maxPixels:0}。查峰值和像素框用 issues。',query:{kind:'change',at:'peak'}},
    watch:{use:'检查遮眼、挡脸等前景遮挡或画面贡献。在 --audit 中传 watch，取原生合成画面逐点比对。',example:{from:1,to:2,fps:30,watch:{ids:['eye'],front:'hand',maxLoss:.05,pixels:[960,540]}},read:'可选 minPixels 查最少贡献像素。front 对比移除前景前后，maxLoss 限制预乘色差的损失比例。无对照记作 null，指定 maxLoss 时拒写。取景不受 --sheet 局部裁切影响。',query:{kind:'watch',id:'eye',at:'peak'}},
    example:{from:0,to:1,fps:30,tolerance:.25,contacts:[{id:'grip',a:{bone:'arm',point:[50,0]},b:{world:[70,23]}}]},
    support:{use:'鞋尖穿地和分段锁足检查。放入 --audit，按画布坐标检查 minX、maxX、minY、maxY 单侧或矩形边界。',example:{fps:120,tolerance:.05,contacts:[
      {id:'toe',a:{target:'shoe',space:'svg'},b:{maxY:448.65},points:[[577,447],[542,448]]},
      {id:'sole',a:{bone:'foot',point:[0,0]},b:{fps:30,hold:[[0,4],[16,20]]}}]},
      note:'hold 在每段开头重新取原点，含起止帧。b.fps 省略时按秒。检查范围须覆盖完整区间。报告用 issues {"kind":"contacts"} 查段数、实际采样数和最大误差。'},
    group:'多点共用两端写 {id:"pin",a:{target:"foot",space:"svg"},b:{world:true},points:[[51,48],[55,68]]}。原画坐标随 foot 运动，world 固定。每行 [x,y] 或整组 [ax,ay,bx,by]。id 从 pin0 递增。',
    space:'原画坐标审片用 {target:"foot",space:"svg",point:[51,48]}，按静止 SVG 反算一次。target 默认 local，bone 只收骨局部点。固定点用 {world:[51,48]}。',
    scope:'按主轴取样，补关键时刻和切换边界。frames 为取样次数，含相邻浮点时刻，可能多于视频帧数。检查网格、奇异变换、IK 和指定接触。未指定 times 时，校样优先显示异常前后。see --compare 只检查当前工程。'
  },
  see:{
    frames:inspectFrames,
    video:{use:'导片、导出视频、视频导出。按原画比例导出 MP4，局部试片可加 --frames 11 19，含第 11 帧，不含第 19 帧，从 0 计。',command:'node studio/cli.mjs export-media 工程.svgrig.json 成片.mp4 --width 1080 --fps 30 --supersample 2'},
    stage:'有配套的本机校样 HTML 时用 --stage 可信页.html --sheet 图.png。页面按已求值参数出图。--audit 仍检查 Studio 几何。交片时 export-media 也支持 --stage。',
    matte:'see、do 的 --sheet 可配 --matte both|checker|alpha|dark|white。按实际 Alpha 查透明缺口。clear 全透明，partial 半透明，lost/gained 比较前后覆盖。',
    usage:'ai 工程或分层.svg see [请求] --sheet 图.png [--compare 旧工程] [--report 报告.json]',
    pose:'省略请求看当前静止姿态。times 指定 1 至 8 个主轴秒数，比较时旧版在上。输出只写新文件。',
    example:{times:[0,.5,1],focus:['eyeL','eyeR'],padding:20},
    area:'see 和 do 都可用 region:[左,上,宽,高] 或 focus:原画ID或列表。按原稿几何固定取景，padding 为原画单位，动幅大时增加余量。',
    next:'用 find 按 region 和 tag 查部件，do --sheet 看返修前后。'
  },
  pick:{
    usage:'ai 工程或.svg pick 请求 [--report 证据.json]',
    query:{points:[[12,28],[27,28]],detail:true,side:640},
    frame:'成片定位用 {frame:[47,30],pixels:[992,1240],points:[[622,300]]}。帧号、像素从 0 开始，取像素中心。也可用 at 指定秒数。裁片另给 view:[x,y,w,h]，对应出片的 --view。省略 pixels 时输入当时的画布坐标。target 为编辑器命中，skin 为蒙皮 ID，有网格时可把 skin 和 stage 交给 weights。transparent 为全透明层，behind 是下方首个非全透明命中。unnamed 配合修订号加 id 后可交 identify。蒙版或滤镜仍可能改变最终颜色。',
    weights:'取点加 weights:true，在 influence 中查看命中网格的前五项权重，超过五项用 bones 标总数。遇到 transparent 查 behind，不能反算则报该点错误。锁点、缝和顶点号详查 ai 工程 weights。',
    under:'查下衬用 {under:"edge",points:[[36,36]],side:160}。self 和 visible 是独显和实见覆盖值。front 表示完全遮挡的前景，below 是下层主导 ID，belowAlpha 和 belowRGB 是揭开后的合成透明度和颜色。范围 0 至 255。混色、半透明或未命中要复核。不可配 --report。',
    compact:'指定 detail 为 table 后，layers 中按列返回详情。共同声明和绑定只返回一次。',
    mark:{marks:{report:'证据.json',items:[[0,'clothing','沿领口连续的同色织纹']]}},
    notes:'原稿 SVG 坐标，最多 24 个点。返回主导绘片、透明度和白底 RGB。半透明交界或模糊边缘保留未判定。--report 另存可见区域供 do 记录判断。序号从 0 开始，材质用 hair、face、skin、clothing、accessory、body 或 background。'
  },
  forms:{
    targets:{use:'成组新建单轴绑定。targets 为绘片 ID，keys 按参数值递增。旋转和缩放须指定局部 pivot。已有同轴绑定请用 ids 返修。',do:{forms:[{targets:['whiteL','irisL'],parameter:'blink',keys:[[0,{opacity:1}],[.83,{opacity:1}],[.9,{opacity:0}],[1,{opacity:0}]]}]}},
    find:'先 find {kind:"forms",q:"blink"} 查 ID。再 find {forms:["lid0","lid1"],at:0} 查手工格点，at 是参数值，可省略，按 next 翻页。null 为空格，vertices 仅为顶点数。',
    example:{forms:[{ids:["lid0","lid1"],parameter:"blink",keys:[[1,{move:[0,2]}]]}]},
    scope:'批量改键按形状轴的参数值定位。do 默认只改现有键指定的 move、angle、scale、opacity、visible。每组加 reset:true 可替换整条轴，保留目标、支点和影响范围。多个目标共用局部数值，键按参数值递增。多轴请用 form.key。'
  },
  adjust:{
    file:'examples/ai-latch.svgrig.json',
    query:{kind:'constraints',ids:['drag.fold','drag.end'],select:['damping','frequency'],detail:'table'},
    example:{revision:0,adjust:{kind:'constraints',ids:['drag.fold','drag.end'],set:{damping:.65}}},
    usage:'批量微调先 find 查询原值，再 do。一个 adjust 写一组或多组，kind 与 ids 同查询，set 只改已有数字和开关。同对象改动放在同一组。',
    limit:'先装骨，再 adjust，再改动作和烘焙。静态值仍可能被时间键覆盖。增删字段、改引用或数组用相应原生命令。'},
  find:{
    wear:{
      query:{wear:['frost','jade'],slots:['armor','weapon'],times:[0,.5]},
      do:{ops:[{op:'outfit.use',ids:['frost','jade']}],times:[0,.5]},
      note:'换装试穿。find {kind:"outfits"} 查套装 ID 和名称，{kind:"slots",detail:true} 查基础选项。wear:true 看当前，[] 卸下，数组按顺序试穿。返回启停骨链和实际槽位，target 是选中绘片，仍可能被遮挡。用 do --sheet 看画面。',
      limit:'默认主轴 0 秒，times 最多 24 个时刻。slots 可指定至多 16 个槽位，[] 只看激活。长列表仅显示前 16 个，遗漏数在 omitted。'
    },
    select:'用 kind 和 ids 精确查建模对象，可选 select 指定字段。省略 select 时取已有标量和至多六个数的短数组。多项查 detail:"table"。示例见 ai help adjust。',
    unnamed:'查匿名绘片用 {parts:"eye0",unnamed:true}。at 从父组起只数元素，首项为 0。用 do {revision:0,identify:[{parent:"eye0",at:[1],tag:"ellipse",id:"whiteL"}]} 可在同批 head、paint、rig 之前命名。用当前修订号，parts 为 true 的根节点省略 parent。连续同级件可先用 groups 成组，见 ai help group。',
    clock:'kind 为 layers 时，非默认速度、起点偏移、循环和混合会列出 rate、offset、loop、mode。负速度反放。省略即 1、0、false、override。另列已有 fadeCurve、eventMinWeight、volume、pan、muted。drivePendulums:false 表示参数摆链求值跳过该层。',
    find:'ai 工程 find 关键词或 JSON。可选 kind 为 params、bones、skins、nodes、clips、layers、tracks、materials、sliders、forms、outlines、deformers、constraints、attachments、slots、orders、physics、pendulums、partSwitches、composites、blendGroups、curves、meshLinks、outfits、sharedEdges。每页 limit 为 1 至 20，分页用 next 返回的起点。',
    query:{kind:'params',q:['眼','眉','口'],detail:'table',limit:30,cursor:0},
    frame:{use:'按帧查邻近键。frame 从 0 开始，片段用局部帧号。frames 每行是帧号、原键值、插值名，事件只列帧号和名称。保留帧间小数。查完整贝塞尔曲线用 at 秒数，查混合结果用 sample。',
      example:{kind:'tracks',q:'ear',frame:99,fps:60}},
    search:'q 可按 1 到 8 个关键词取并集。插值名如 linear 需写全。参数表用 kind:params 与 detail:table，可提高 limit 至 160。',
    region:{region:[50,30,100,80],tag:'g',inside:false,detail:true,limit:4},
    table:{ids:['sleeve','cuff'],detail:'table'},
    parts:{parts:true,region:[0,20,160,40],inside:true},
    sheet:'查局部图层和分件图用 ai 原稿.svg find --sheet 图.png --brief。多页在 find 后加 {pages:4}，或 {parts:"layer1",pages:3,limit:13}。按全局编号回查，有 next 时继续。可在 find 后加 {parts:"组ID"}、{parts:"组ID",unnamed:true}、{ids:["袖","手"]} 或 region 查询。图号从 0 对应本页 ids、rows 或 items，下页用 cursor。省略 --brief 保留完整回执。',
    drill:'parts:true 从根查，parts:"组ID" 列下一层具名对象，每页最多 48 项，另用 cursor 翻页。inside:true 查完整包含。candidate 先试绑，binding 或 boundBelow 核对已有引用，behind 用 see 或 pick 验证。不要与 q、ids、tag、ends、detail 混用。',
    points:{ids:['lowerL'],points:{region:[158,300,30,20],kind:'handle'}},
    cuts:{use:'批查可切段号。ids 按指定顺序列 1–20 条 path，contours:true 排除 M 和 Z，closedZ 为真才可按段截取。支持 region、cursor、limit。box 为原画框。整条拆出请用 contour。',
      example:{ids:['ink','wing'],contours:true}},
    contours:'查内孔、负形和孔洞。用 {contours:"ink",region:[x,y,w,h]} 找原画子路径号。加 nested:true 时按当前页查最近包含候选，opposite 仅表示绕向相反。再用 {contours:"ink",pair:[外轮廓号,孔号],times:[0,.5]}。times 也可换成 parameter 和 values。gap 是蒙皮前原画近似间隙，负值在外。edge 表示在 tolerance 内贴边，默认 0.05。worst 给段号和坐标。加 minGap 放进 do 的 expect 要求保留间隙并预留测量余量。',
    pointPage:'查控制点、控制柄。锚点或曲线柄按原画框 region 或点号 indices 查询，kind 选 point 或 handle。默认每层 8 点，最多 24。行含点号、段号、角色、本地 x/y、原画 x/y。只看一组坐标用 space:"local" 或 "svg"。nextPoint 传入 points.cursor。改形后重查编号。',
    outlines:'查轮廓绑定。points 加 outlines:true 只列已绑点，省略 region 和 indices 可翻全层。bound 为本绑定总点数，hits 为选中数。keys 的局部 offsets 按 indices 点号排列。pointCount 去重，原选区点数不同时另报 sourceCount。outlines:{parameter:"lid",limit:4} 可筛轴。nextOutline 传到 points.outlines.cursor，换点页时归零。pose 仍叠加全部轴。',
    ends:'ids 查 path 可加 ends:true 取原画坐标，或 ends:"local" 取 d 局部坐标。每条最多四个开放子路径 [序号,起点,终点]，两端为 [段号,x,y,向外续画角度]，向右 0°、向下 90°，无方向为 null。闭合或仅 M 跳过。nextEnd 传给 ends:{cursor:4,space:"svg"}。',
    compact:'ids 按名单查 1 至 20 个不重复的 SVG ID，未找到的列入 missing。或用 region 查局部。detail 为 table 时每页的相同字段只列一次 common，其他值按 cols 对应 rows。',
    detail:'region 按静止画幅的左、上、宽、高框选。detail 显示原画声明、几何范围和绑定 [类型,名称,作用层]，不含路径。',
    keys:{kind:'tracks',q:'yaw',at:.6},
    materials:'材质查找用 {kind:"materials",q:"elbowRivet"} 列参数、主轴和所有片段。给 clip 限定片段。at 是各自的参数值或本地秒，回附近三键和单轨系数 [乘色RGB,加色RGB,alpha]，未计混合。detail:true 从首键查。',
    sample:'ai 工程 sample 请求。每次最多 24 个时刻，参数、骨、滑块合计最多 16 条。可指定 digits 为 0 到 12 位小数。按秒取混合后的参数、骨骼世界矩阵。space 为 world 含投影，solved 为约束求解后、投影前。',
    groups:{use:'分段读数与首尾差异。示例用 examples/ai-latch.svgrig.json。sample 可按组取不同列，fps 存在时 times 为帧号。x、y 为骨原点，angle 为骨 X 轴朝向（度），退化时给 null。diff 对两行按输出精度比较，只返回变化列。总计最多 24 个时刻和 16 个不同列。',
      example:{fps:30,digits:5,groups:[{times:[0,30],params:['clock'],bones:['fold','end'],diff:true},{times:[6,15,24],x:['end'],angle:['fold','end']}]}},
    sliders:'查滑块取时用 sample {times:[0,.25],sliders:["curl"],digits:6}。每列含驱动值、片段秒数、区间比例、权重。find {kind:"sliders",q:"curl"} 的 items 可逐个用作 slider.set 的 value。',
    example:{times:[0,.5,1],params:['yaw'],bones:['arm']}
  },
  face:{
    example:{face:{yaw:.6,blink:1},values:{armR:42}},
    units:'face 用直播通道，左右转头、抬头、歪头、视线、眉为 -1 到 1，闭眼和口型为 0 到 1。blink 可联动双眼。values 用工程单位。',
    note:'根层设置静止姿态。需要随主轴播放时，放入 cues。摘要列出匹配通道，也可 map 显式指定通道目标。'
  },
  timeline:{
    newTake:{timeline:{reset:true,duration:8,loop:true},keys:{params:{yaw:[[0,0],[2,8],[8,0]]}}},
    settings:{timeline:{duration:12,loop:false}},
    restore:{timeline:{reset:true,fromKeys:true},keys:{from:'take.motion.json'}},
    scope:'在其他动作之前执行。只有 reset:true 清除现主轴的参数键、骨与附件属性轨、材质轨、事件和混合层。原画、绑定、静态姿态和片段库保留，原片段 ID 仍占用。用 --out 另存新工程，撤销一次恢复旧主轴。'
  },
  motion:{
    save:'ai 工程 motion [请求] 试算合层参数动作，--out 新动作.motion.json 另存。可选 channels 参数名数组及 tolerance 误差。先看 losses。完整分层、事件和骨骼请保留原工程。',
    reopen:'keys:{from:"新动作.motion.json"} 只合并参数键。整段替换时同时传 timeline:{reset:true,fromKeys:true}，从动作读取时长和循环，清空旧主轴后载回。',
    fresh:'用 timeline:{reset:true,duration:8,loop:true} 从现有角色另开表演。先试算并核对 cleared，再 --out 另存。见 ai help timeline。',
    example:{cues:[{at:.45,face:{blink:1}},{id:'wave',at:1,in:.25,hold:.3,out:.4,values:{armR:72},bones:{arm:{angle:35}}}]},
    timing:'秒。at 为到达目标的时刻，in / hold / out 控制进入、保持、退出，可选 weight。未指定的通道沿用原动作。每个动作生成可编辑片段和叠加层。drivePendulums:false 可跳过该层对参数摆链的驱动。',
    edit:'用 cues:[{edit:"wave",at:1.2,weight:0.6}] 调整已有单值动作，可加 enabled、face、values 或 bones。共享或含多帧的片段见 ai help keys。'
  },
  keys:{
    find:{kind:'tracks',clip:'look',q:'yaw',at:.6},
    guard:{use:'保护前后曲线，防止局部改键牵连邻帧。guard 写保持原值的两端，所有改键都在开区间内。省略 fps 时用秒。支持已有非循环参数和骨骼 x、y、angle。',
      keys:{fps:60,guard:[19,41],clip:'wink',member:'ParamEyeROpen',params:{blink:[[30,0]]}},
      read:'共用一轴时可加 member 指向其中一个外部成员，查 find tracks。片段用局部时间，画面用主轴 audit change 复验。'},
    edit:{keys:{clip:'look',params:{yaw:[[.6,10],[1,0,'linear']]},props:{armTurn:[[.7,35]]}}},
    bones:{do:{keys:{bones:{wing:{angle:[[0,0],[1,24,'smooth']],x:[[1,12]]}}}},
      find:{kind:'bones',detail:'table'},
      move:{keys:{times:[0,.5,1],bones:{wing:{dy:[0,-12,0],dAngle:[0,20,null]}}}},
      note:'骨骼关键帧（bone-key）写在 keys.bones。可和 rig 一次建骨建轨，按骨和通道续写已有轨或新建。x、y、angle、scaleX、scaleY、shear 用局部绝对值，角度用度，scale 是相对初始比例。dx、dy、dAngle 是相对静止局部值的偏移。可选 clip、snap。支持与参数共用 times，列中 null 跳过。'},
    beats:{keys:{fps:30,curve:'pchip',bones:{lead:{times:[0,12,21,30],dx:[0,12,19,0],dy:[0,-8,null,0]},
      tail:{dx:{copy:'lead',delay:2,lockStart:true,offset:3},dy:{copy:'lead',gain:-1,set:[[12,5]]}}}},
      note:'按帧打键、镜像拍翅或延时拖尾。fps 可写 30000/1001。时刻、delay、set、drop 用帧号。snap 仍用秒。旧稿有微秒舍入且本批也要新键时，用 snap:"frame"。同骨共享 times，curve 可写在 keys 或骨内。pchip 是单调曲线，两端和换向时停下，同向段连接处速度连续。手写出段曲线优先。',
      copy:'骨通道复制同批源骨的同名直接键。先给 delay，lockStart 锁首刻，lockEnds 锁首尾。围绕 center 乘 gain，再加 offset。可用 drop 列时刻或用 set 改值。用改后的时间算曲线，不删除工程旧键。'},
    repeat:{use:'循环步态和每轮位移。只写首轮和例外值，展开为可编辑的普通键。',keys:{fps:30,curve:'pchip',bones:{foot:{times:[0,4,7,16],x:[10,10,38,51],y:[60,60,42,60]}},repeat:[{bones:['foot'],every:8,to:24,add:{x:20}}]},
      note:'在 keys.repeat 中指定 bones 或 params 名单。from 默认 0，取 [from,from+every) 帧直写键，复制至 to 之前。add 按直写通道名每轮累加，digits 可给小数位。后续同刻明写优先，null 不阻断重复。同一对象的窗口不能重叠，先展开再 copy 与插值。'},
    repair:{keys:{snap:.02,params:{yaw:[[.99,12]]}}},
    snap:'吸附到容差秒数内的最近已有键。0 只改精确匹配，省略允许新增。等距、未命中或两行撞键会退回。snapped.first 列出原时刻和实际时刻。',
    take:{timeline:{reset:true,duration:8,loop:true},keys:{from:'take.motion.json',firstPose:true}},
    select:{keys:{from:'take.motion.json',channels:['blinkL','blinkR']}},
    from:'从 tracks 或 animation.tracks 取直接参数轨。CLI 路径相对请求文件，网页传对象。可同时写别的轨或从选中轨 copy。只合并键，不改时长、循环或其他内容。明确另起主轴才用 timeline.reset，复杂动作迁移用 transfer。',
    shared:{keys:{firstPose:true,times:[0,.6,1.5,2],columns:{yaw:[0,8,6,0],pitch:[0,null,4,0]},
      params:{hair:{copy:'yaw',delay:.08,gain:.6,lockEnds:true,digits:3,set:[[.68,5]]}}}},
    reuse:'columns 按 keys.times 写参数，null 跳过。firstPose 只给有 0 秒键的主轴参数设置静态姿态。copy 从本批直接写的参数复制，未指定 fps 时 delay 按秒，gain 围绕 center 缩放，lockEnds 固定首末时间。digits 可取 0 到 12，set 在复制后的时刻覆写。',
    notes:'省略 clip 表示主轴。at 返回前后最多三个原始键，长数组只回长度。按 [片段秒数,值,可选出段插值] 写入。已有参数用 params，已有属性轨 ID 用 props。同刻省略曲线保留原值的插值。共享片段会影响全部引用层。',
    curves:'smooth、linear、step、inverseStep 或 [x1,y1,x2,y2]。用 sample 核对主轴最终效果。整体平移、区间修改或删除用 motion-keys-shift、motion-range、motion-keys-remove。'
  },
  reimport:{
    usage:'更新分层 SVG 用 ai 工程 do 请求。换稿先试算 {reimport:{from:"新稿.svg"}}，有冲突返回 issues、newIds，next 填入 reimport.cursor。--report 存完整冲突。相对路径从请求文件所在目录解析。',
    example:{reimport:{from:'ai-arm.revised.svg',map:'shell,piping=sleeve\nclaw=hand',skip:['hub']},paint:[{id:'seal',attrs:{fill:'#fff4ca'}}]},
    map:'每行写 新ID=原ID。拆层写 新甲,新乙=原ID，只能合并同组内连续的层，按稿中顺序绘制。skip 保留原层。先核对父层、类型、拓扑与自动编号，确认后用 accept 指定原 ID 数组。缺失的层不能直接接受。',
    keepSpace:'换稿重写组或父层变换，原网格仍在旧位置时用 reimport:{from:"新稿.svg",keepSpace:["sleeve"]}。填原 SVG 蒙皮组 ID，保留网格坐标和新稿画面。只支持可静态量测的普通组，组上裁剪、蒙版、滤镜或复用需另行处理。确实移动材料时用 accept，复核动作。',
    check:'画幅与外部样式表声明需一致。换上新稿后才执行其他编辑，整批可撤销。用 --sheet 和 --audit 核对接缝、遮挡和蒙皮边界。网页 from 传 {source,generatedIds}。'
  },
  svg:{
    separate:{use:'拆片、轮廓拆分。用 find {contours:"ink"} 查子路径号，再带 revision 把 contour 拆出为同级绘片，沿用样式和变换。',
      do:{revision:0,separate:[{id:'ink',newId:'feather',contour:0}]},
      note:'先拆再编组、装骨。负形和渐变可能变色，要看局部图。应保持画面时用 --audit 的 change.maxPixels 验收。'},
    bridge:{use:'按段号截取连续路径段。segments 含首尾，不含 M、Z。join 在原件补闭弧，back 在新件回接，默认反向复用 join。各用局部三次曲线的两个控制点或 "line"，space:"svg" 改用原画坐标。',
      find:{contours:'body',segments:[4,9]},
      do:{revision:0,separate:[{id:'body',newId:'head',segments:[4,9],join:[24,35,62,35],back:[62,44,24,44]}]}},
    draw:{intent:'同批装骨',use:'补画并绑定。顶层 create 在拆片后、编组和建骨前执行，ops 在 rig 后执行。父骨竖直向下时，水平子骨的静止局部角为 -90°，用 dAngle 从原姿势偏转。',
      do:{create:[{id:'cord',tag:'path',attrs:{d:'M24 40V64',stroke:'#964'}},{id:'tuft',tag:'path',attrs:{d:'M24 64q9 -8 18 0q-9 8 -18 0',fill:'#c65'}}],
        rig:[{id:'string',root:[24,40],tip:[24,64],targets:['cord']},{id:'swing',parent:'string',root:[24,64],targets:['tuft']}],
        keys:{fps:30,times:[0,6,12],bones:{swing:{dAngle:[0,12,0]}}}}},
    canvas:{use:'改画布尺寸、扩画幅或调整工程 viewBox。view 是 [左,上,宽,高]，原稿坐标和绑定不动。只改校样取景用 region。',
      do:{ops:[{op:'project.set',view:[-10,-30,200,160]}]}},
    background:{use:'添加背景。先 find {parts:true} 查顶层绘序，before 写第一件前景的 ID。例用 ai-arm 的 guide，已有底纸也可直接 paint 改色。',
      do:{ops:[{op:'create',tag:'rect',id:'sky',before:'guide',attrs:{width:'180',height:'120',fill:'#deedf5'}}]}},
    morph:{use:'轮廓补间。带上当前 revision，to 为局部路径 d 或 {id} 引用另一条 path 的 d。只配同段序，注意起点和方向。at 写终值或离开参数默认值的一串采样位置，最后一格抵达目标。ease 默认 linear，上下眼睑用 upperLid 或 lowerLid。digits 可指定局部位移小数位。',do:{revision:2,paint:[{ids:['lashL','lashR'],morph:{parameter:'blink',to:'M0 0Q10 4 20 0',at:[.25,.5,.75,1],ease:'upperLid'}}]},
      edit:'已有绑定按点号改局部。先用 find 查看对应路径和参数，原稿不同形请先按作者意图对齐。'},
    fields:{use:'程序化绑定多个图层时，用可信本地脚本从 ai-outline-fields.mjs 导入 outlineFields。传工程、路径 ID 和按参数名列出的函数，返回原生 ops。',call:'outlineFields(model,["hair","ink"],{turn:(x,y,side,id,index,kind)=>[side*8,y>230?3:0]},{digits:4})',
      note:'x,y 是原画画布坐标，side 为相对默认值的方向 ±1，函数给画布位移。未建参数按双向轴计算，须在 ops 前建好。脚本留在本地，不从工程执行。'},
    example:{paint:[{ids:['sleeve','cuff'],attrs:{fill:'#226688'}},{id:'trim',style:{opacity:'.7'}}]},
    regions:{find:{ids:['whiteL','upperL'],points:{kind:'handle',regions:[[160,242,8,8],[204,242,24,8]]}},
      do:{revision:0,paint:[{ids:['whiteL','upperL'],points:{kind:'handle',regions:[[160,242,8,8],[204,242,24,8]],
        counts:[[1,1],[1,2]],by:[[0,3],[0,7]],key:{parameter:'lid',at:1,create:true}}}]},
      note:'分区移点。1–24 个原画框，按层把 pointCounts 填进 counts，每框一组位移。只选每层都有点的框。overlap 是重复命中的点数，重叠时改框后复查。省略 key 就直接改原画。'},
    outline:{do:{revision:0,paint:[{ids:['whiteL','upperL'],points:{region:[160,242,68,8],kind:'handle',counts:[2,3],by:[0,8],key:{parameter:'lid',at:1,create:true}}}],values:{lid:.25}},
      find:{ids:['whiteL','upperL'],points:{region:[160,242,68,8],kind:'handle',space:'svg',pose:{lid:.5}}},
      note:'轮廓键让 SVG 锚点或柄随参数连续移动。按原画选区，by 从原位算。create 仅首次建 0–1 轴，已有轴省略。参数默认值回到原画。points.pose 查原选点形变后的位置，不含蒙皮和父级动画。find 的 kind:outlines 查绑定。'},
    points:{find:{ids:['whiteL','upperL'],points:{region:[160,242,68,8],kind:'handle',limit:1}},
      do:{revision:0,paint:[{ids:['whiteL','upperL'],points:{region:[160,242,68,8],kind:'handle',by:[0,2],counts:[2,3]}}]},
      note:'face-plan.svg 框选并同移眼白和上眼线。沿用 find 返回的 revision，counts 按名单填各层 pointCount。region 为原画 [x,y,宽,高]，by 为原画位移。kind 可选 handle 曲线手柄、point 端点，省略两者都选。整框生效，不限返回页。改后重查点号。'},
    indices:{use:'按点号写回各自的位移。多层同形可共用一组。',find:{ids:['whiteL','upperL'],points:{indices:[1,2],space:'svg'}},
      do:{revision:0,paint:[{ids:['whiteL','upperL'],points:{indices:[1,2],by:[[0,6],[2,4]],key:{parameter:'tilt',at:1,create:[-1,1]}}}],values:{tilt:.5}},
      note:'使用查询返回的 revision。by 也可写一对 [dx,dy] 同移。indices 与原画点号同序，不与 region、counts 共用。'},
    keepBand:'跨异色底层的实色条可用 paint:[{id:"hem",unmatte:{paper:"#f5efe1",keepBand:[202.5,133,251.5,133]}}]。原画两点各作一条垂直于连线的边界，两线之间保色。单独运动时复查穿口。',
    unmatte:'去纸色前先确认背景和独立实色碎片。paint:[{ids:["inkA","inkB"],unmatte:"#fefefe"}] 取可行的最小透明通道值。纸层需单独处理。半透明、样式表或复用等不明确时退回。用 --sheet 和 --matte both 对照。',
    note:'只改指定属性。按图层 ID 查询，不用读路径数据。其他原生命令放在 ops。'
  },
  mesh:{
    simplify:'保形减点用 mesh:{id:"upper",simplify:true,maxDrift:0.1,fps:60}，可加 keep:[16] 保护旧顶点邻域。只回收能复原原始分面和绘序的从属细分。按交付帧率和主轴区间查限差，勿与 grid、extend、maxError 或 preserveMotion 混用。',
    drift:'跨网格先试 mesh:{id:"upper",grid:[4,6],from:2.4,to:2.8,fps:60,maxDrift:0.1}。限采样时同一材料点的画布距离。只给区间或 fps 可查 motion。maxError 仅约束回采，不能代表动态偏差。',
    extend:'换稿后 coverage 列出疑似越界或无法测量的蒙皮。确认越过矩形网格时用 mesh:{id:"sleeve",extend:true}。按部件局部几何自动扩边，保留旧三角形和权重。笔触、滤镜和遮罩范围需另看校样。',
    example:{mesh:{id:'woven',grid:[8,4]}},note:'按静止边界加密，默认保留原边、接缝和动作。另换轮廓或强制重排时显式给 preserveMotion:false，另查回采和动画。'},
  edit:{
    usage:'ai 工程 do 请求 [--out 新工程 | --apply] [--html 编辑页] [--player 播放页] [--sheet 新图.png] [--commands 新命令.json] [--report 详情.json] [--brief]',
    example:{revision:7,values:{yaw:10},ops:[{op:'attr',id:'sleeve',name:'fill',value:'#246'}]},
    note:'可混合多种编辑。整批只进一次历史。补画和装骨一起做用 ai help svg draw。预览和另存不改源文件。原位执行使用工程版本保护。反复修正可用 --brief 缩短成功回执，失败仍给出位置。',
    history:{intent:'撤销',command:'node studio/cli.mjs undo 副本.json 撤销上一批。重做用 node studio/cli.mjs redo 副本.json。两条都原位写入。重开用 node studio/cli.mjs pack 副本.json 新页面.html editor，页面请用新文件名。继续编辑前重新查 revision。'},
    expect:[{at:.5,values:{blink:1},tolerance:.001}],
    check:'可用 expect 核对主轴合成后的实际参数。任一目标不符，整批不写。',
    review:'对照默认取动作关键时刻，可用 times 指定 1 到 8 个主轴时刻，region:[x,y,宽,高] 局部放大。'
  }
};

async function topicGuide(topic,expand=false){
  if(!topic)return intro;
  if(Object.hasOwn(topics,topic))return topics[topic];
  if(topic==='head'){
    const {facePlanHelp}=await import('./face-plan.mjs');
    return {...facePlanHelp,wink:{
      use:'单眼眨眼和左右眼独立控制。eyes 里分别指定 blink 轴。两眼共用时省略这两个字段。示例用 face-plan.svg。',
      do:{head:{eyes:{L:{white:'whiteL',iris:['irisL','pupilL'],upper:'upperL',lower:'lowerL',light:'lightL',blink:'blinkL'},
        R:{white:'whiteR',iris:['irisR','pupilR'],upper:'upperR',lower:'lowerR',light:'lightR',blink:'blinkR'}}},cues:[{at:.5,face:{blinkL:1}}]}},
      combined:'ai 分层.svg do 请求 --out 角色.json。head 放绑定方案，cues 放表演，整批可撤回。'};
  }
  if(topic==='interact')return (await import('./interaction-plan.mjs')).interactionHelp;
  if(topic==='scene')return (await import('./scene-plan.mjs')).scenePlanHelp;
  if(topic==='sculpt')return (await import('./ai-sculpt.mjs')).sculptHelp;
  if(topic==='pin')return (await import('./ai-pin.mjs')).pinHelp;
  if(topic==='weights')return (await import('./ai-weights.mjs')).weightsHelp;
  if(topic==='contact')return (await import('./ai-contact.mjs')).contactHelp;
  if(topic==='take')return (await import('./take-review.mjs')).takeHelp;
  if(topic==='rig')return (await import('./ai-rig.mjs')).rigHelp;
  if(topic==='dynamics')return (await import('./ai-dynamics.mjs')).dynamicsHelp;
  if(topic==='performance')return (await import('./performance-plan.mjs')).performanceHelp;
  if(topic==='transfer')return (await import('./ai-transfer.mjs')).transferHelp;
  if(topic==='psd')return (await import('./psd-help.mjs')).psdHelp;
  if(topic==='asset'){
    const {assetHelp,assetGuide,assetFormats}=await import('./interop-asset-guide.mjs');
    if(!expand)return assetHelp;
    const {import:read,export:write,inspectOnly,unsupported}=assetFormats();
    const formats=new Set([...read,...write,...inspectOnly,...unsupported]);
    return {...assetHelp,...Object.fromEntries([...formats].map(key=>[key,assetGuide(key)]))};
  }
  if(topic==='binding')return (await import('./binding-brief.mjs')).bindingHelp;
  const rows=capabilities().commands;
  const exact=rows.find(c=>c.op===topic);
  if(exact)return Object.hasOwn(nativeGuide,topic)?{...exact,...structuredClone(nativeGuide[topic])}:exact;
  const matches=rows.filter(c=>(c.group+' '+c.op).toLowerCase().includes(topic.toLowerCase()));
  if(!matches.length)throw Error('没有匹配的命令，请用 ai help --find "关键词" 查入口');
  return {total:matches.length,ops:matches.slice(0,12).map(c=>c.op),hint:'用 ai help 命令名 查字段'};
}

const pageSize=8,maxQuestions=8;
const intents={'骨骼绑定':'rig rigid'};

async function guideHits(query,from=0){
  if(!from&&Object.hasOwn(intents,query))return {total:1,hits:[intents[query]]};
  const words=query.toLowerCase().split(/\s+/);
  function include(text){
    const lower=text.toLowerCase();
    return words.every(word=>lower.includes(word));
  }
  const hits=[];
  for(const [topic,label] of Object.entries(intro.topics)){
    if(include(topic+' '+label)){
      hits.push(topic);
      continue;
    }
    const fields=await topicGuide(topic,true);
    for(const [field,value] of Object.entries(fields)){
      if(!from&&value?.intent===query)return {total:1,hits:[topic+' '+field]};
      if(include(topic+' '+field+' '+JSON.stringify(value)))hits.push(topic+' '+field);
    }
  }
  for(const {op,group,fields} of capabilities().commands)
    if(include([group,op,...fields,nativeGuide[op]?.intent,nativeGuide[op]?.use].join(' ')))hits.push(op);
  const direct=!from&&hits.find(op=>nativeGuide[op]?.intent===query);
  if(direct)return {total:1,hits:[direct]};
  const next=from+pageSize;
  return {total:hits.length,hits:hits.slice(from,next),next:next<hits.length?next:undefined};
}

async function guideEntry(path,short){
  if(Object.hasOwn(nativeGuide,path)){
    const data=structuredClone(nativeGuide[path]);
    return short?{file:data.file,example:data.example}:{op:path,...data};
  }
  const [topic,part]=path.split(' ');
  if(!part)return;
  const field=structuredClone((await topicGuide(topic,true))[part]);
  if(!short)return {topic,[part]:field};
  return shortField(topic,field);
}

function shortField(topic,field){
  if(!field||typeof field!=='object')return field;
  for(const key of ['do','example','command'])if(Object.hasOwn(field,key))return {[key]:field[key]};
  if(topic==='keys'&&Object.hasOwn(field,'keys')&&!field.timeline)return {keys:field.keys};
  return field;
}

async function groupedGuide(terms,keysOnly){
  const matches=new Map(),samples=new Map(),missing=[],more=new Map();
  for(const term of new Set(terms)){
    const {total,hits,next}=await guideHits(term);
    if(!total){missing.push(term);continue;}
    matches.set(term,hits);
    if(next)more.set(term,{total,next});
    if(keysOnly||total!==1||samples.has(hits[0]))continue;
    const entry=await guideEntry(hits[0],true);
    if(entry!==undefined)samples.set(hits[0],entry);
  }
  return {hits:Object.fromEntries(matches),...samples.size&&{samples:Object.fromEntries(samples)},
    ...missing.length&&{missing},...more.size&&{more:Object.fromEntries(more)}};
}

async function findGuide(query,cursor,...extra){
  const terms=query?.split('+').map(t=>t.trim());
  const keysOnly=cursor==='--keys';
  if(!terms?.length||terms.some(t=>!t)||terms.length>maxQuestions||extra.length||
    (cursor!==undefined&&!keysOnly&&(terms.length>1||!/^\d+$/.test(cursor)||!Number.isSafeInteger(Number(cursor)))))
    throw Error('用 ai help --find "关键词" [起点]。空格表示同时匹配。用 "词+词" 合查最多 '+maxQuestions+' 组，可加 --keys 只列入口');
  if(keysOnly||terms.length>1)return groupedGuide(terms,keysOnly);
  const page=await guideHits(terms[0],Number(cursor??0));
  const entry=page.total===1&&page.hits.length&&await guideEntry(page.hits[0],false);
  if(entry)return {total:1,...entry};
  return {...page,hint:page.total?'在 ai help 后接一条结果':'换一个短词，或用 ai 查看主题'};
}

async function selectGuide(topic,...parts){
  const help=await topicGuide(topic,parts.length>0);
  if(!parts.length)return help;
  const keys=Object.keys(help);
  if(parts.length===1&&parts[0]==='--keys')return keys;
  const result={};
  for(const key of parts){
    if(!Object.hasOwn(help,key))throw Error(topic+' 没有 '+key+'。可选 '+keys.join('、'));
    result[key]=help[key];
  }
  return result;
}

// A wrong field in a discovery request must not discard the useful examples.
async function briefTopics(tokens){
  const samples=new Map(),missing=new Map(),known=new Set(capabilities().commands.map(c=>c.op));
  let start=0,count=0;
  for(const [i,token] of [...tokens,'+'].entries()){
    if(token!=='+')continue;
    const [topic,...parts]=tokens.slice(start,i);
    start=i+1;
    count+=parts.length||1;
    if(!topic||topic.startsWith('--')||count>maxQuestions)
      throw Error('用 ai help --brief 主题 字段 + 主题 字段，最多查 '+maxQuestions+' 项');
    if(!known.has(topic)&&!Object.hasOwn(intro.topics,topic)){
      missing.set([topic,...parts].join(' '),(await guideHits(topic)).hits);
      continue;
    }
    const help=await topicGuide(topic,true);
    if(!parts.length||parts.length===1&&parts[0]==='--keys'){
      const native=known.has(topic)&&!parts.length;
      samples.set(topic,native?await guideEntry(topic,true)??help:Object.keys(help));
      continue;
    }
    for(const key of parts){
      const path=topic+' '+key;
      if(Object.hasOwn(help,key))samples.set(path,shortField(topic,structuredClone(help[key])));
      else missing.set(path,(await guideHits(path)).hits);
    }
  }
  return {samples:Object.fromEntries(samples),...missing.size&&{missing:Object.fromEntries(missing)}};
}

export async function aiGuide(topic,...parts){
  if(topic==='--brief')return briefTopics(parts);
  if(topic==='--find')return findGuide(...parts);
  if(topic!=='+'&&!parts.includes('+'))return selectGuide(topic,...parts);
  const groups=new Map();
  let group=[];
  for(const token of [topic,...parts,'+']){
    if(token!=='+'){group.push(token);continue;}
    const [name,...fields]=group;
    if(!name||name==='--find')throw Error('用 ai help 主题 字段 + 主题 字段。--find 单独查询');
    if(groups.has(name))throw Error(name+' 重复，请把同一主题的字段写在一起');
    groups.set(name,await selectGuide(name,...fields));
    group=[];
  }
  return Object.fromEntries(groups);
}
