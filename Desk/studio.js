(()=>{
"use strict";
const DB={"skills":[{"id":"svg-live2d-studio","title":"项目制作与交付","entry":".agents/skills/svg-live2d-studio/SKILL.md","summary":"在本地套件选择合适的动画技能，试算局部改动、看校样和交付作品","keywords":"工程版本 创建 查找 动作 试算 命令 预览 局部 重开 交付 分场 返修 撤销","description":"用 SVG Live2D Studio 处理 SVG、角色或分场。按意图找专项技能，在副本上批量试算、核对关键姿态和导出。","prompt":"使用 $svg-live2d-studio，从这份工程找出有问题的两帧，先给我一张局部校样，保留当前版本。","guide":"Guide/read/workflow--README.html","href":"Guide/read/svg-live2d-studio--SKILL.html","topic":"studio"},{"id":"svg-live2d","title":"原画、脸部与头发","entry":"Studio/source/svg-live2d/SKILL.md","summary":"从任意角色参考拆出可编辑分层，试摆五官和发束，核对整身连接与遮挡","keywords":"原画 分层 表情 脸发 发丝 发梢 材质 发缕 转头 遮挡 眨眼 AI 补画 拆分 装骨 立绘 口型","description":"将立绘、三视图或现有 Studio 角色高精度还原为可编辑、无位图贴图的分层 SVG 木偶。适用于拆分遮挡、渐变材质拟合、五官表情、发缕跟随、绑定、动作迁移、同帧返修、MP4 和 GIF 动画交付。涉及双手、四肢、躯干、服装、肤色时按目标部件调用专项技能。","prompt":"使用 $svg-live2d，观察原稿，拆开眼睑和发束。先试一次转头后眨眼，检查眼线和发根。","guide":"Guide/read/svg-live2d--references--08_智能体绑定与复查.html","href":"Guide/read/svg-live2d--SKILL.html","topic":"base","model":"Studio/modeling/base.html","image":"Studio/modeling/base.svg"},{"id":"svg-live2d-hands","title":"双手与接腕","entry":"Studio/source/svg-live2d-hands/SKILL.md","summary":"按参考量掌宽和厚度，独立调整五指翻掌与接腕，回读手势并检查穿插","keywords":"掌心 翻掌 接腕 握拳 抓握 虎口 拇指 关节 五指 手背 对掌 掌指 手势 断腕","description":"为人形角色、SVG 皮套或矢量木偶建立独立可动双手。按掌宽、掌长、指区、厚度和肘腕坐标换型，处理手势、掌心翻转、拇指对掌、指间穿插、断腕、多角度线稿与双手姿势导出。","prompt":"使用 $svg-live2d-hands，让右手从掌心朝前转到侧放。保持腕口相接，给我正面、换向中点和侧掌校样。","guide":"Guide/read/svg-live2d-hands--references--接腕与动画.html","href":"Guide/read/svg-live2d-hands--SKILL.html","topic":"hands","model":"Studio/modeling/hands.html","image":"Studio/modeling/hands.svg"},{"id":"svg-live2d-limbs","title":"四肢与鞋靴","entry":"Studio/source/svg-live2d-limbs/SKILL.md","summary":"按四段骨长和围度适配手脚，分别建脚与鞋，复测肘膝和腕踝接点","keywords":"手臂 抬手 举手 肘膝 前臂 弯肘 屈膝 脚踝 脚底 足弓 贴地 手脚 接腕 滑步 鞋靴 关节 骨段 长度","description":"为不同身材的人形角色建立或修复可动手臂、腿、肘膝、肩腕、髋踝、脚与鞋靴。适用于骨段改长、关节轮廓、末端接合、动作重定向、分件转面、SVG 平涂投影和 Blender 骨架复建。仅改掌指时选 svg-live2d-hands。","prompt":"使用 $svg-live2d-limbs，按图里手脚的比例调四肢。试一下抬腿落地，检查膝盖、鞋口和脚底。","guide":"Guide/read/svg-live2d-limbs--references--四肢改型实作.html","href":"Guide/read/svg-live2d-limbs--SKILL.html","topic":"limbs","model":"Studio/modeling/limbs.html","image":"Studio/modeling/limbs.svg"},{"id":"svg-live2d-torso","title":"躯干与肩髋","entry":"Studio/source/svg-live2d-torso/SKILL.md","summary":"在正侧图量出五个高度和宽深，重建可动躯干并核对肩髋接合","keywords":"量体 正侧 图纸 肩膀 肩胛 脊柱 髋心 骨盆 肩窝 提肩 侧弯 转身 躯干 比例","description":"按人形角色正侧背参考量体，建立躯干网格与脊柱控制。适用于换身材、重定颈肩腰髋高度、肩带和骨盆接点、侧弯扭转、提肩移胯、领口腰封对位、分件试穿及 SVG 和 Blender 复建。袖裙打版和布料动作配合 svg-live2d-garments。","prompt":"使用 $svg-live2d-torso，从正面和侧面量出躯干比例，试着提肩再侧弯，标出肩髋接点的变化。","guide":"Guide/read/svg-live2d-torso--references--图纸量体实作.html","href":"Guide/read/svg-live2d-torso--SKILL.html","topic":"torso","model":"Studio/modeling/torso.html","image":"Studio/modeling/torso.svg"},{"id":"svg-live2d-garments","title":"衣装与布料","entry":"Studio/source/svg-live2d-garments/SKILL.md","summary":"按纸样处理袖口保长、肘侧回褶和前后裙片，检查抬手与屈膝时的遮挡","keywords":"衣服 服装 打版 衣装 领口 袖子 裙片 衣袖 举手 袖口 拉长 抬手 广袖 回褶 余摆 遮挡 保长","description":"为角色建立可分件的服装、广袖、领口、裙摆、披帛和饰物。适用于三视图矛盾、纸样与开口、衣袖缩放、屈肘余布、腰口接缝、动作惯性、衣物穿插、前裙与腿的层序、网格和 SVG 投影核验。","prompt":"使用 $svg-live2d-garments，抬起前臂时收拢袖口，保留肘侧回褶。对照平举、高举和回落后的衣摆。","guide":"Guide/read/svg-live2d-garments--references--衣装打版实作.html","href":"Guide/read/svg-live2d-garments--SKILL.html","topic":"garments","model":"Studio/modeling/garments.html","image":"Studio/modeling/garments.svg"},{"id":"svg-live2d-skin-wash","title":"肤色与关节晕染","entry":"Studio/source/svg-live2d-skin-wash/SKILL.md","summary":"局部着色表现骨点与肌肉，用两点对位迁移不同肤色、姿态和朝向","keywords":"肤色 血色 红晕 透色 关节 指间 膝盖 肌肉 色带 色阶 对位 配色 串色 皮肤","description":"在二次元平涂 SVG 或网格投影上用局部血色、红晕和色阶表现膝肘、指间关节、锁骨、胸廓、肩背和肌肉轮廓。适用于肤色迁移、两点对位、弧线过重、指根串色、遮挡透色、骨点漂移和衣物独立受力色带。","prompt":"使用 $svg-live2d-skin-wash，把局部血色对准肘尖和指节，屈伸时不要透过衣袖。给我同姿势的开关对比。","guide":"Guide/read/svg-live2d-skin-wash--references--对位与换肤实作.html","href":"Guide/read/svg-live2d-skin-wash--SKILL.html","topic":"skin","model":"Studio/modeling/skin.html","image":"Studio/modeling/skin.svg"},{"id":"mdpro3-summon","title":"召唤动画","entry":"Studio/source/mdpro3-summon/SKILL.md","summary":"查询卡片与时间线，用透明角色、七属性配色、名条和音效合成召唤短片","keywords":"卡片 卡号 星枭 召唤 动效 特效 名条 声音 时间线 合成 能量 属性 MDPro3 透明","description":"为 MDPro3 风格的怪兽登场制作独立召唤动画。用于查询卡号、异画、属性底效、召唤时间线与声音触发点，或将透明角色、动态名条、底效与声音合成有声 MP4。可接收 svg-live2d 的透明动画序列、透明 WebM 或单张立绘，支持本地素材库。","prompt":"使用 $mdpro3-summon，用随包星枭和原创底效制作一段出场动画，核对卡名、落场帧、音效和透明边缘。","guide":"Guide/read/mdpro3-summon--references--离线制作.html","href":"Guide/read/mdpro3-summon--SKILL.html","topic":"summon"}],"tools":[{"group":"原画与分层","id":"new","title":"新建工程","summary":"设定画幅，在当前 Studio 开始画稿。","keywords":"画布 宽高 空白","action":"new","command":".\\svg-live2d.cmd studio new 新工程.svgrig.json 新工程 1280 720"},{"group":"原画与分层","id":"open","title":"打开画稿或工程","summary":"矢量和分层 PSD 进入画布，分场文件进入剪辑台。","keywords":"导入 svg svgrig json psd scene 分场","guide":"Guide/read/studio--README.html","action":"open"},{"group":"原画与分层","id":"psd","title":"分层 PSD","summary":"保留图层编号，生成分层图、编辑工程和校样。","keywords":"Photoshop 改稿 psd","job":"psd","guide":"Guide/read/studio--分层PSD.html","action":"psd","command":".\\svg-live2d.cmd studio psd \"立绘.psd\" --out 角色.svgrig.json --sheet 分层.png --report 导入.json"},{"group":"原画与分层","id":"split","title":"拆分六图","summary":"用原画、部件和发缕标注检查分区与遮挡。","keywords":"masks occlusion strands 分件 头发 头发丝 遮挡 空缺","job":"split","guide":"Guide/read/svg-live2d--references--01_拆分与参考图.html","command":".\\svg-live2d.cmd split toolkit\\example\\原图.png toolkit\\example\\parts.json toolkit\\example\\strands.json 六图"},{"group":"原画与分层","id":"review","title":"原画与矢量比对","summary":"将分层 SVG 对回原画，查重影和偏位。","keywords":"审核 轮廓 review 还原","job":"review","guide":"Guide/read/svg-live2d--references--03_审核.html","command":".\\svg-live2d.cmd review toolkit\\example\\character.svg toolkit\\example\\原图.png --out 审核"},{"group":"原画与分层","id":"paint","title":"材质与渐变拟合","summary":"按部件可见面取样，比较明暗和高光。","keywords":"paint surface sample 校色 色差 渐变","guide":"Guide/read/svg-live2d--references--05_按原画还原材质.html","command":".\\svg-live2d.cmd surface sample toolkit\\example\\character.svg body --out 取色"},{"group":"原画与分层","id":"surfaces","title":"原生 SVG 表面动画","summary":"生成松风铃，检查纸签与丝带交换前后顺序时的轮廓和循环。","keywords":"局部遮挡 表面复核 表面形变 原生 surface motion SMIL 风铃","job":"surfaces","command":".\\svg-live2d.cmd surfaces demo --out 风铃"},{"group":"原画与分层","id":"outline","title":"发缕轮廓","summary":"从分层 SVG 提取可复核的发片描边。","keywords":"发丝 轮廓 描边 strands outlines","guide":"Guide/read/svg-live2d--references--发组与发片观察.html","command":".\\svg-live2d.cmd outlines toolkit\\example\\character.svg 描边.svg"},{"group":"原画与分层","id":"draw","title":"矢量编辑与补画","summary":"编辑节点、拆片、补形，核对前后遮挡。","keywords":"拆分 补画 路径 贝塞尔 控制点","guide":"Guide/read/studio--vector-editing.html","find":"路径"},{"group":"原画与分层","id":"parts","title":"分件图与编号","summary":"在猫头鹰的 39 个部件间切换，找到要改的路径。","keywords":"编号 分组 局部 矢量 ai parts","href":"Labs/parts/index.html","guide":"Guide/read/studio--examples--ai-part-sheet.html"},{"group":"原画与分层","id":"crystal","title":"水晶示范工程","summary":"查看原图、标注、分层、材质和两帧校样。","keywords":"旧版 兼容 教程 init still video","job":"example","guide":"Guide/read/svg-live2d--references--04_动画.html","command":".\\svg-live2d.cmd init 水晶示范"},{"group":"建模与表演","id":"portrait","title":"头像表演","summary":"在巡夜猫上调整转头、视线、眨眼和口型。","keywords":"Live2D 头部 五官 眼睛 说话","guide":"Guide/read/studio--头像制作.html","action":"portrait"},{"group":"建模与表演","id":"model","title":"六项建模复建","summary":"按脸发、双手、四肢、躯干、衣装和肤色生成试摆。","keywords":"建模 角色 参考 技能 量体","job":"model","guide":"Guide/read/modeling--README.html","action":"skills","command":".\\svg-live2d.cmd model rebuild --out 模型复建 --all"},{"group":"建模与表演","id":"bones","title":"骨骼与约束","summary":"装骨、设置支点，核对正反向运动。","keywords":"Spine IK FK 转轴 层级 运动学 约束","guide":"Guide/read/studio--modeling.html","find":"骨骼"},{"group":"建模与表演","id":"mesh","title":"网格、权重与接缝","summary":"局部刷权重，检查贴合与变形范围。","keywords":"骨骼 权重 胶水 Glue 网格 蒙皮 变形笔刷","guide":"Guide/read/studio--modeling.html","find":"网格"},{"group":"建模与表演","id":"params","title":"参数与关键形","summary":"管理表达范围，联动面部和姿态。","keywords":"参数管理 Live2D Cubism 关键形","guide":"Guide/read/studio--参数管理.html","find":"参数"},{"group":"建模与表演","id":"timing","title":"关键帧与曲线","summary":"定位插值和缓动，调整动作的轻重。","keywords":"轨道 时间轴 关键帧 贝塞尔 插值 动作","guide":"Guide/read/studio--motion.html","find":"关键帧"},{"group":"建模与表演","id":"physics","title":"物理与摆动","summary":"调整发梢、饰物和衣摆的惯性。","keywords":"物理 惯性 摆锤 外力 约束 二级运动","guide":"Guide/read/studio--motion.html","find":"物理"},{"group":"建模与表演","id":"skin","title":"换装与部件切换","summary":"管理可见性、挂点与衣装组合。","keywords":"skin 换装 插槽 附件 部件","guide":"Guide/read/studio--部件切换.html","find":"部件"},{"group":"建模与表演","id":"ai","title":"AI 局部试算","summary":"在当前工程查对象，预览操作后整批应用或丢弃。","keywords":"ai do sample query 批量 试算 撤销 redo 回复","guide":"Guide/read/studio--AI制作.html","action":"ai","command":".\\svg-live2d.cmd ai help --find \"拆片+单眼眨眼+保护前后\""},{"group":"建模与表演","id":"desk","title":"原画返修台","summary":"从原稿复做五个案例，对照第一次动作与局部返工。","keywords":"小样 AI 返修 练习 拆分","href":"Library/art-desk/index.html","guide":"Guide/read/studio--art-desk--README.html"},{"group":"建模与表演","id":"workshop","title":"八项制作练习","summary":"从双稿支点到飘带、转角和接缝。","keywords":"练习 案例 绑定 双图","href":"Library/workshop/index.html","guide":"Guide/read/studio--离线创作台.html"},{"group":"录制与分场","id":"live","title":"直播与校准","summary":"用试播信号调参数。使用真实设备时另行授权。","keywords":"摄像头 麦克风 直播 面捕 口型 录制","job":"stream","href":"Show/stream/index.html","guide":"Guide/read/studio--直播面捕.html","command":".\\svg-live2d.cmd studio stream Library\\cases\\amber\\project.svgrig.json 直播.html"},{"group":"录制与分场","id":"take","title":"录制返修","summary":"按同一时刻对照录制曲线，复听后修补。","keywords":"录制 对比 调音台 失跟","href":"Library/workshop/take-lab.html","guide":"Guide/read/studio--录制返修.html"},{"group":"录制与分场","id":"tracking","title":"失跟与发梢","summary":"比较原始跟踪、修订轨和发梢联动。","keywords":"失跟 物理 发梢 惯性 drivePendulums","href":"Labs/tracking/index.html","guide":"Guide/read/studio--录制返修.html"},{"group":"录制与分场","id":"scene","title":"分场剪辑","summary":"直接剪辑巡夜猫，管理镜头、字幕、音轨和角色。","keywords":"场景 多幕 多角色 字幕 对白 转场","href":"Library/cases/night/edit.html","guide":"Guide/read/studio--分场剪辑.html","command":".\\svg-live2d.cmd studio scene Library\\cases\\night\\project.scene.json 分场.html"},{"group":"录制与分场","id":"audio","title":"多幕与声音","summary":"查看三幕剪辑中的对白、提示音与音效。","keywords":"音频 配音 音效 多幕 音量 混音","href":"Library/cases/reply/edit.html","guide":"Guide/read/studio--分场剪辑.html"},{"group":"录制与分场","id":"summon","title":"MDPro3 召唤动画","summary":"用透明角色、名条和原创底效合成星枭登场。","keywords":"召唤 索引 卡片 透明 webm 60fps mdpro3","job":"summon","guide":"Guide/read/mdpro3-summon--README.html","command":".\\svg-live2d.cmd summon compose --demo --out 星枭.mp4"},{"group":"录制与分场","id":"lookup","title":"召唤特效索引","summary":"按卡号、属性和召唤条件查询本地目录。","keywords":"卡片 属性 声音 特效 线索 时间点 lookup","guide":"Guide/read/mdpro3-summon--references--特效总览.html","command":".\\svg-live2d.cmd summon lookup attribute 暗"},{"group":"导出与迁移","id":"flow","title":"项目版本管理","summary":"查看制作范围、从交付版开新草稿，按需复用结果。","keywords":"flow auto plan fork verify 发布 工程 撤销 历史 版本","guide":"Guide/read/workflow--README.html","command":".\\svg-live2d.cmd flow plan --project \"我的作品\" --target preview"},{"group":"导出与迁移","id":"make","title":"工程与三帧校样","summary":"选 SVG、PSD、角色或分场，另存工程、编辑页与关键姿态。","keywords":"make 创建 预览 试片 另存 重开","job":"make","guide":"Guide/read/workflow--README.html","command":".\\svg-live2d.cmd make Studio\\source\\studio\\examples\\ai-leaf.svg --out 叶片校样"},{"group":"导出与迁移","id":"movie","title":"成片与交付检查","summary":"导出角色 MP4 和 GIF，或制作多幕 MP4。","keywords":"release 渲染 视频 编码 导出 成片 预览 检查","job":"release","guide":"Guide/read/studio--export.html","action":"export","command":".\\svg-live2d.cmd make Library\\cases\\cuff\\project.svgrig.json --out 绸带成片 --release"},{"group":"导出与迁移","id":"gif","title":"循环 GIF","summary":"把本地成片转换为循环动图。","keywords":"gif 视频 转码","job":"gif","command":".\\svg-live2d.cmd gif Library\\cases\\cuff\\film.mp4 绸带.gif"},{"group":"导出与迁移","id":"frames","title":"成片转 Spine","summary":"由视频或 PNG 序列打包逐帧附件、图集和时间线。","keywords":"Spine 4.2 atlas 帧动画 视频 导出","job":"frames","guide":"Guide/read/studio--interop.html","command":".\\svg-live2d.cmd frames Library\\cases\\cuff\\film.mp4 --out 绸带帧包.zip"},{"group":"导出与迁移","id":"interop","title":"Spine 与 Cubism 迁移","summary":"查可编辑网格、参数、动作与表情的往返示例。","keywords":"Spine Deform Live2D Cubism 外部导入 moc3 cmo3 motion3","href":"Labs/exchange/index.html","guide":"Guide/read/studio--interop.html","command":".\\svg-live2d.cmd asset formats export"},{"group":"导出与迁移","id":"sdk","title":"Web 播放库","summary":"导出自己的播放器和模型，或查看 SDK 接入示例。","keywords":"Web SDK JavaScript 集成 运行时","job":"sdk","href":"Show/sdk/index.html","guide":"Guide/read/studio--Web运行库.html","command":".\\svg-live2d.cmd studio sdk Library\\cases\\amber\\project.svgrig.json 播放库"},{"group":"导出与迁移","id":"interaction","title":"点击互动","summary":"触碰巡夜猫耳朵和脸颊，观察不同反应。","keywords":"热点 hit 交互 点击 触发","href":"Show/interaction/index.html","guide":"Guide/read/studio--互动制作.html"},{"group":"导出与迁移","id":"game","title":"Phaser 试场","summary":"试用同屏多角色、换装与命中事件。","keywords":"游戏 WebGL Phaser 3.90","href":"Show/game/index.html","guide":"Guide/read/studio--Web运行库.html"},{"group":"导出与迁移","id":"findframe","title":"以图找帧","summary":"从参考图找到成片中的匹配时刻。","keywords":"match reference 找帧 逐帧 比对","command":".\\svg-live2d.cmd match 参考.png 成片.mp4 --fps 60"},{"group":"导出与迁移","id":"doctor","title":"运行环境检查","summary":"验证本地引擎、浏览器、字体和媒体工具。","keywords":"诊断 运行库 环境 doctor","job":"doctor","command":".\\svg-live2d.cmd doctor"},{"group":"导出与迁移","id":"check","title":"套件完整性","summary":"按清单核对文件摘要，定位缺失和变动。","keywords":"check SHA256 校验 完整性","job":"check","command":".\\svg-live2d.cmd check"}],"projects":[{"id":"relay","title":"心跳接力 · 修脚版","subtitle":"跑步、急停与换手，复核落脚时的支撑。","group":"archive","author":"Sirrob01","source":"Cartoon Robot","license":"原画 · Openclipart CC0 1.0","width":1920,"height":1080,"fps":30,"frames":300,"seconds":10.0,"audio":"无音轨","kind":"rig","image":"Library/cases/relay/cover.webp","editor":"Library/cases/relay/edit.html","project":"Library/cases/relay/project.svgrig.json","video":"Library/cases/relay/film.mp4","player":"Library/cases/relay/watch.html"},{"id":"star","title":"羽尖上的星光","subtitle":"单爪站稳，展开飞羽接住星星，再眨一只眼。","group":"latest","author":"Schade","source":"happy owl","license":"原画 · Openclipart CC0 1.0","width":1536,"height":1536,"fps":60,"frames":432,"seconds":7.2,"audio":"全静音音轨","kind":"rig","image":"Library/cases/star/cover.webp","editor":"Library/cases/star/edit.html","project":"Library/cases/star/project.svgrig.json","video":"Library/cases/star/film.mp4","player":"Library/cases/star/watch.html"},{"id":"listen","title":"听见了什么","subtitle":"耳朵先动，眼睛跟过去，头和尾尖晚一步。","group":"latest","author":"lemmling","source":"Cartoon squirrel","license":"原画 · Openclipart CC0 1.0","width":1440,"height":1920,"fps":60,"frames":312,"seconds":5.2,"audio":"无音轨","kind":"rig","image":"Library/cases/listen/cover.webp","editor":"Library/cases/listen/edit.html","project":"Library/cases/listen/project.svgrig.json","video":"Library/cases/listen/film.mp4","player":"Library/cases/listen/watch.html"},{"id":"night","title":"巡夜猫","subtitle":"分场返修。对照同一角色在不同镜头的表情。","group":"latest","author":"SVG Live2D Studio","source":"巡夜猫","license":"Studio 原创示例","width":768,"height":768,"fps":24,"frames":57,"seconds":2.375,"audio":"全静音音轨","kind":"scene","image":"Library/cases/night/cover.webp","editor":"Library/cases/night/edit.html","project":"Library/cases/night/project.scene.json","video":"Library/cases/night/film.mp4","player":"Library/cases/night/film.mp4"},{"id":"moon","title":"借一页月光","subtitle":"追视与双翼持书","group":"archive","author":"tadmac","source":"The owl is reading a book","license":"原画 · Openclipart CC0 1.0","width":1080,"height":1440,"fps":30,"frames":240,"seconds":8.0,"audio":"全静音音轨","kind":"rig","image":"Library/cases/moon/cover.webp","editor":"Library/cases/moon/edit.html","project":"Library/cases/moon/project.svgrig.json","video":"Library/cases/moon/film.mp4","player":"Library/cases/moon/watch.html"},{"id":"reply","title":"月下会合","subtitle":"三幕剪辑与声音","group":"archive","author":"SVG Live2D Studio","source":"琥珀与巡卫","license":"Studio 原创示例","width":1280,"height":720,"fps":24,"frames":192,"seconds":8.0,"audio":"有声","kind":"scene","image":"Library/cases/reply/cover.webp","editor":"Library/cases/reply/edit.html","project":"Library/cases/reply/project.scene.json","video":"Library/cases/reply/film.mp4","player":"Library/cases/reply/film.mp4"},{"id":"arch","title":"回声 · 挑眉","subtitle":"眉眼错拍","group":"archive","author":"xox","source":"Anime style girl","license":"原画 · Openclipart CC0 1.0","width":1600,"height":1600,"fps":60,"frames":450,"seconds":7.5,"audio":"全静音音轨","kind":"rig","image":"Library/cases/arch/cover.webp","editor":"Library/cases/arch/edit.html","project":"Library/cases/arch/project.svgrig.json","video":"Library/cases/arch/film.mp4","player":"Library/cases/arch/watch.html"},{"id":"echo","title":"回声 · 眼线","subtitle":"回眸与眨眼","group":"archive","author":"xox","source":"Anime style girl","license":"原画 · Openclipart CC0 1.0","width":1600,"height":1600,"fps":60,"frames":450,"seconds":7.5,"audio":"全静音音轨","kind":"rig","image":"Library/cases/echo/cover.webp","editor":"Library/cases/echo/edit.html","project":"Library/cases/echo/project.svgrig.json","video":"Library/cases/echo/film.mp4","player":"Library/cases/echo/watch.html"},{"id":"amber","title":"再叫一声","subtitle":"目光与表情","group":"archive","author":"SVG Live2D Studio","source":"琥珀","license":"Studio 原创示例","width":1200,"height":1170,"fps":60,"frames":456,"seconds":7.6,"audio":"全静音音轨","kind":"rig","image":"Library/cases/amber/cover.webp","editor":"Library/cases/amber/edit.html","project":"Library/cases/amber/project.svgrig.json","video":"Library/cases/amber/film.mp4","player":"Library/cases/amber/watch.html"},{"id":"catch","title":"接住一颗星","subtitle":"屈肘与抛接","group":"archive","author":"SVG Live2D Studio","source":"绣锦机械臂","license":"Studio 原创示例","width":1536,"height":1536,"fps":60,"frames":288,"seconds":4.8,"audio":"无音轨","kind":"rig","image":"Library/cases/catch/cover.webp","editor":"Library/cases/catch/edit.html","project":"Library/cases/catch/project.svgrig.json","video":"Library/cases/catch/film.mp4","player":"Library/cases/catch/watch.html"},{"id":"owl","title":"午夜报时","subtitle":"双稿支点","group":"archive","author":"SVG Live2D Studio","source":"机械鸮","license":"Studio 原创示例","width":1920,"height":1440,"fps":60,"frames":240,"seconds":4.0,"audio":"全静音音轨","kind":"rig","image":"Library/cases/owl/cover.webp","editor":"Library/cases/owl/edit.html","project":"Library/cases/owl/project.svgrig.json","video":"Library/cases/owl/film.mp4","player":"Library/cases/owl/watch.html"},{"id":"parrot","title":"枝头侧听","subtitle":"眼神与停栖","group":"archive","author":"j4p4n","source":"Parrot Colour","license":"原画 · Openclipart CC0 1.0","width":1152,"height":1980,"fps":60,"frames":240,"seconds":4.0,"audio":"无音轨","kind":"rig","image":"Library/cases/parrot/cover.webp","editor":"Library/cases/parrot/edit.html","project":"Library/cases/parrot/project.svgrig.json","video":"Library/cases/parrot/film.mp4","player":"Library/cases/parrot/watch.html"},{"id":"dance","title":"踏风","subtitle":"透明边缘","group":"archive","author":"hotta","source":"A Girl Dancing","license":"原画 · Openclipart CC0 1.0","width":1252,"height":2000,"fps":60,"frames":240,"seconds":4.0,"audio":"全静音音轨","kind":"rig","image":"Library/cases/dance/cover.webp","editor":"Library/cases/dance/edit.html","project":"Library/cases/dance/project.svgrig.json","video":"Library/cases/dance/film.mp4","player":"Library/cases/dance/watch.html"},{"id":"portrait","title":"听见了","subtitle":"闭眼修形","group":"archive","author":"molumen","source":"Woman face","license":"原画 · Openclipart CC0 1.0","width":1120,"height":1280,"fps":30,"frames":120,"seconds":4.0,"audio":"全静音音轨","kind":"rig","image":"Library/cases/portrait/cover.webp","editor":"Library/cases/portrait/edit.html","project":"Library/cases/portrait/project.svgrig.json","video":"Library/cases/portrait/film.mp4","player":"Library/cases/portrait/watch.html"},{"id":"wave","title":"下午好","subtitle":"肩袖接线","group":"archive","author":"oksmith","source":"Business Woman (#1e)","license":"原画 · Openclipart CC0 1.0","width":992,"height":1240,"fps":30,"frames":126,"seconds":4.2,"audio":"全静音音轨","kind":"rig","image":"Library/cases/wave/cover.webp","editor":"Library/cases/wave/edit.html","project":"Library/cases/wave/project.svgrig.json","video":"Library/cases/wave/film.mp4","player":"Library/cases/wave/watch.html"},{"id":"robot","title":"黄铜小钳","subtitle":"单柄修形","group":"archive","author":"anarres","source":"Friendly robot in yellow","license":"原画 · Openclipart CC0 1.0","width":680,"height":890,"fps":30,"frames":96,"seconds":3.2,"audio":"全静音音轨","kind":"rig","image":"Library/cases/robot/cover.webp","editor":"Library/cases/robot/edit.html","project":"Library/cases/robot/project.svgrig.json","video":"Library/cases/robot/film.mp4","player":"Library/cases/robot/watch.html"},{"id":"cuff","title":"金线与绸结","subtitle":"袖饰与接缝","group":"archive","author":"SVG Live2D Studio","source":"袖带试片","license":"Studio 原创示例","width":680,"height":436,"fps":60,"frames":90,"seconds":1.5,"audio":"全静音音轨","kind":"rig","image":"Library/cases/cuff/cover.webp","editor":"Library/cases/cuff/edit.html","project":"Library/cases/cuff/project.svgrig.json","video":"Library/cases/cuff/film.mp4","player":"Library/cases/cuff/watch.html"},{"id":"neko","title":"Chibi Neko","subtitle":"双层变形下的围巾","group":"study","kind":"rig","project":"Studio/projects/neko/project.svgrig.json","editor":"Studio/projects/neko/editor.html","player":"Studio/projects/neko/player.html","image":"Desk/images/neko.webp"},{"id":"kimono","title":"Girl in Kimono","subtitle":"串珠、鬓发与遮挡","group":"study","kind":"rig","project":"Studio/projects/kimono/project.svgrig.json","editor":"Studio/projects/kimono/editor.html","player":"Studio/projects/kimono/player.html","image":"Desk/images/kimono.webp"},{"id":"ponytail","title":"Anime Curso Inkscape","subtitle":"发束墨线与填色","group":"study","kind":"rig","project":"Studio/projects/ponytail/project.svgrig.json","editor":"Studio/projects/ponytail/editor.html","player":"Studio/projects/ponytail/player.html","image":"Desk/images/ponytail.webp"},{"id":"wuhon","title":"570711","subtitle":"复核饰品、确认并建立摆动","group":"study","kind":"rig","project":"Studio/projects/wuhon/project.svgrig.json","editor":"Studio/projects/wuhon/editor.html","player":"Studio/projects/wuhon/player.html","image":"Desk/images/wuhon.webp"},{"id":"tux","title":"Tux","subtitle":"透明立绘的可编辑路径","group":"study","kind":"rig","project":"Studio/projects/tux/project.svgrig.json","editor":"Studio/projects/tux/editor.html","player":"Studio/projects/tux/player.html","image":"Desk/images/tux.webp"},{"id":"julio","title":"Julio","subtitle":"发纹与复合暗部","group":"study","kind":"rig","project":"Studio/projects/julio/project.svgrig.json","editor":"Studio/projects/julio/editor.html","player":"Studio/projects/julio/player.html","image":"Desk/images/julio.webp"},{"id":"sobek","title":"Kokeshi Doll","subtitle":"花袖与服身的遮挡","group":"study","kind":"rig","project":"Studio/projects/sobek/project.svgrig.json","editor":"Studio/projects/sobek/editor.html","player":"Studio/projects/sobek/player.html","image":"Desk/images/sobek.webp"}],"films":[{"backdrop":"#132136","fps":60.0,"frames":456,"group":"木偶动画","height":1170,"id":"amber-nod","image":"Desk/films/amber-nod.webp","seconds":7.6,"title":"琥珀 · 闭眼点头","variant":"Studio 实作","video":"Desk/films/amber-nod.mp4","width":1200},{"fps":60.0,"frames":100,"group":"召唤动画","height":900,"id":"star-owl","image":"Desk/films/star-owl.webp","seconds":1.667,"tags":"Studio 实作","title":"星枭 · 登场","variant":"标准召唤","video":"Desk/films/star-owl.mp4","width":1600}],"show":[{"id":"interaction","title":"巡夜猫 · 点触回应","subtitle":"摸摸左耳和右耳，看它朝哪边歪头，再点脸颊打招呼。","href":"interaction/index.html","image":"interaction/cover.webp"},{"id":"game","title":"金羽巡卫 · Phaser 试场","subtitle":"挥剑、打断、换装，观察命中时机，再召集两名队友。","href":"game/index.html","image":"game/cover.webp"},{"id":"sdk","title":"琥珀 · Web SDK","subtitle":"按住头像控制视线，试跑多个实例，查看接入代码。","href":"sdk/index.html","image":"sdk/cover.webp"},{"id":"stream","title":"星岚 · 直播录制","subtitle":"用试播信号校准、录制和保存动作，无需摄像头或麦克风。","href":"stream/index.html","image":"stream/cover.webp"}],"guide":[{"title":"Studio 操作手册","source":"studio/README.md","href":"read/studio--README.html","group":"制作入口"},{"title":"用 AI 制作和返修角色","source":"studio/AI制作.md","href":"read/studio--AI制作.html","group":"制作入口"},{"title":"局部查询和批量绑定","source":"studio/原画绑定短表.md","href":"read/studio--原画绑定短表.html","group":"制作入口"},{"title":"功能矩阵","source":"studio/功能矩阵.md","href":"read/studio--功能矩阵.html","group":"制作入口"},{"title":"离线创作台","source":"studio/离线创作台.md","href":"read/studio--离线创作台.html","group":"制作入口"},{"title":"SVG Live2D Studio 制作总入口","source":"svg-live2d-studio/SKILL.md","href":"read/svg-live2d-studio--SKILL.html","group":"制作入口"},{"title":"SVG Live2D 工具集 · Windows x64","source":"工具集使用说明.md","href":"read/工具集使用说明.html","group":"制作入口"},{"title":"从录制场记定位一次返修","source":"studio/录制返修.md","href":"read/studio--录制返修.html","group":"编辑与动画"},{"title":"分场剪辑与透明视频","source":"studio/分场剪辑.md","href":"read/studio--分场剪辑.html","group":"编辑与动画"},{"title":"导出姿态与动画","source":"studio/export.md","href":"read/studio--export.html","group":"编辑与动画"},{"title":"SVG Live2D Studio 本地体验与 Web 运行库","source":"studio/Web运行库.md","href":"read/studio--Web运行库.html","group":"编辑与动画"},{"title":"局部显露与可编辑补片","source":"studio/exposure.md","href":"read/studio--exposure.html","group":"编辑与动画"},{"title":"外部格式交换","source":"studio/interop.md","href":"read/studio--interop.html","group":"编辑与动画"},{"title":"可编辑材质颜色键","source":"studio/material.md","href":"read/studio--material.html","group":"编辑与动画"},{"title":"参数形状、骨骼与曲线","source":"studio/modeling.md","href":"read/studio--modeling.html","group":"编辑与动画"},{"title":"时间轴、片段与惯性","source":"studio/motion.md","href":"read/studio--motion.html","group":"编辑与动画"},{"title":"鼠耳头部创作实例 · v1 历史记录","source":"studio/mouse-head.md","href":"read/studio--mouse-head.html","group":"编辑与动画"},{"title":"表情、录音口型与有声导出","source":"studio/performance.md","href":"read/studio--performance.html","group":"编辑与动画"},{"title":"骨、附件与绘序属性帧","source":"studio/property-tracks.md","href":"read/studio--property-tracks.html","group":"编辑与动画"},{"title":"离线发行","source":"studio/release.md","href":"read/studio--release.html","group":"编辑与动画"},{"title":"固定工程的命令重放","source":"studio/replay.md","href":"read/studio--replay.html","group":"编辑与动画"},{"title":"五作者局部动作的交叉制作测评","source":"studio/review-study.md","href":"read/studio--review-study.html","group":"编辑与动画"},{"title":"原生 SVG 的局部覆盖证据","source":"studio/structure-native-orders.md","href":"read/studio--structure-native-orders.html","group":"编辑与动画"},{"title":"结构分析与自动绑定","source":"studio/structure.md","href":"read/studio--structure.html","group":"编辑与动画"},{"title":"SVG 对象编辑","source":"studio/vector-editing.md","href":"read/studio--vector-editing.html","group":"编辑与动画"},{"title":"动漫立绘的可见材质解析","source":"studio/vision-anime.md","href":"read/studio--vision-anime.html","group":"编辑与动画"},{"title":"本地视觉权重","source":"studio/vision/README.md","href":"read/studio--vision--README.html","group":"编辑与动画"},{"title":"互动制作","source":"studio/互动制作.md","href":"read/studio--互动制作.html","group":"编辑与动画"},{"title":"从分层正面稿制作九格转头","source":"studio/五官模板.md","href":"read/studio--五官模板.html","group":"编辑与动画"},{"title":"分层 PSD 与绑定复用","source":"studio/分层PSD.md","href":"read/studio--分层PSD.html","group":"编辑与动画"},{"title":"输出随网格运动的原画笔触","source":"studio/原画笔触校样.md","href":"read/studio--原画笔触校样.html","group":"编辑与动画"},{"title":"参数管理与循环插值","source":"studio/参数管理.md","href":"read/studio--参数管理.html","group":"编辑与动画"},{"title":"用分层 SVG 制作可编辑头像","source":"studio/头像制作.md","href":"read/studio--头像制作.html","group":"编辑与动画"},{"title":"Studio 与任务清单的逐项对照","source":"studio/对照清单.md","href":"read/studio--对照清单.html","group":"编辑与动画"},{"title":"整圈转身与多段绘序","source":"studio/整圈转身.md","href":"read/studio--整圈转身.html","group":"编辑与动画"},{"title":"本机直播台","source":"studio/直播面捕.md","href":"read/studio--直播面捕.html","group":"编辑与动画"},{"title":"部件切换与联动","source":"studio/部件切换.md","href":"read/studio--部件切换.html","group":"编辑与动画"},{"title":"再叫一声 · 琥珀","source":"examples/portrait-acting/README.md","href":"read/examples--portrait-acting--README.html","group":"制作练习"},{"title":"陌生原画作品台","source":"studio/art-desk/README.md","href":"read/studio--art-desk--README.html","group":"制作练习"},{"title":"一次请求绑定手臂并建立手腕动作","source":"studio/examples/ai-arm.md","href":"read/studio--examples--ai-arm.html","group":"制作练习"},{"title":"把多层骨动作和加权网格导回可编辑的主轴","source":"studio/examples/ai-bake-bones.md","href":"read/studio--examples--ai-bake-bones.html","group":"制作练习"},{"title":"把护腕返修烘成独立动作","source":"studio/examples/ai-bake-deforms.md","href":"read/studio--examples--ai-bake-deforms.html","group":"制作练习"},{"title":"把动作层实际触发的事件带到主轴","source":"studio/examples/ai-bake-events.md","href":"read/studio--examples--ai-bake-events.html","group":"制作练习"},{"title":"让护腕换层时的裁剪范围一起导回","source":"studio/examples/ai-bake-orders.md","href":"read/studio--examples--ai-bake-orders.html","group":"制作练习"},{"title":"将加权路径的突然转向写回动作","source":"studio/examples/ai-bake-path-turns.md","href":"read/studio--examples--ai-bake-path-turns.html","group":"制作练习"},{"title":"把滑块控制的握持动作交给骨轨","source":"studio/examples/ai-bake-sliders.md","href":"read/studio--examples--ai-bake-sliders.html","group":"制作练习"},{"title":"让袖套换帧、徽章换装和网格变形按同一条主轴播放","source":"studio/examples/ai-bake-slots.md","href":"read/studio--examples--ai-bake-slots.html","group":"制作练习"},{"title":"将动作层里的槽位双色和透明度带回主轴","source":"studio/examples/ai-bake-tints.md","href":"read/studio--examples--ai-bake-tints.html","group":"制作练习"},{"title":"用一轮脚步写出跑动和急停","source":"studio/examples/ai-beat-repeat.md","href":"read/studio--examples--ai-beat-repeat.html","group":"制作练习"},{"title":"从静止位置抬手，再改一键","source":"studio/examples/ai-bone-keys.md","href":"read/studio--examples--ai-bone-keys.html","group":"制作练习"},{"title":"快划过两处折角，保留笔迹和压力","source":"studio/examples/ai-brush-samples.md","href":"read/studio--examples--ai-brush-samples.html","group":"制作练习"},{"title":"让纸蝶落在会动的耳扣上","source":"studio/examples/ai-contact-drawing.md","href":"read/studio--examples--ai-contact-drawing.html","group":"制作练习"},{"title":"用接触点修一段动作","source":"studio/examples/ai-contact.md","href":"read/studio--examples--ai-contact.html","group":"制作练习"},{"title":"把转头与耳坠摆动交接到空白工程","source":"studio/examples/ai-cubism-channels.md","href":"read/studio--examples--ai-cubism-channels.html","group":"制作练习"},{"title":"把两段表情交接到另一份工程并保留时间键","source":"studio/examples/ai-cubism-expression.md","href":"read/studio--examples--ai-cubism-expression.html","group":"制作练习"},{"title":"对方只改了耳坠，怎样带回这一组","source":"studio/examples/ai-cubism-physics-review.md","href":"read/studio--examples--ai-cubism-physics-review.html","group":"制作练习"},{"title":"带着调好的摆链换工程","source":"studio/examples/ai-cubism-physics.md","href":"read/studio--examples--ai-cubism-physics.html","group":"制作练习"},{"title":"把提眉预设交给另一位作者，仍能按原 ID 修改","source":"studio/examples/ai-cubism-presets.md","href":"read/studio--examples--ai-cubism-presets.html","group":"制作练习"},{"title":"一份表情经外部返修后，保住相邻两段动作","source":"studio/examples/ai-cubism-revision.md","href":"read/studio--examples--ai-cubism-revision.html","group":"制作练习"},{"title":"共用眨眼轴，只返修右眼","source":"studio/examples/ai-cubism-shared-blink.md","href":"read/studio--examples--ai-cubism-shared-blink.html","group":"制作练习"},{"title":"从一条路径拆出绘片，再做单眼眨眼","source":"studio/examples/ai-drawing.md","href":"read/studio--examples--ai-drawing.html","group":"制作练习"},{"title":"跳过活动中节，局部烘焙反折长穗","source":"studio/examples/ai-dynamics-bridge.md","href":"read/studio--examples--ai-dynamics-bridge.html","group":"制作练习"},{"title":"只烘绶带折节，同时检查活动末端","source":"studio/examples/ai-dynamics-follow.md","href":"read/studio--examples--ai-dynamics-follow.html","group":"制作练习"},{"title":"只修绶带扣开合时的一阵风","source":"studio/examples/ai-dynamics-isolate.md","href":"read/studio--examples--ai-dynamics-isolate.html","group":"制作练习"},{"title":"披风急停，按画出来的衣摆控制烘焙误差","source":"studio/examples/ai-dynamics-marks.md","href":"read/studio--examples--ai-dynamics-marks.html","group":"制作练习"},{"title":"翻袖 · 藏金扣","source":"studio/examples/ai-elbow-hold.md","href":"read/studio--examples--ai-elbow-hold.html","group":"制作练习"},{"title":"分帧导出 MP4 并查看进度","source":"studio/examples/ai-export-movie.md","href":"read/studio--examples--ai-export-movie.html","group":"制作练习"},{"title":"眼白收窄和目光移动的同一帧","source":"studio/examples/ai-eye-window.md","href":"read/studio--examples--ai-eye-window.html","group":"制作练习"},{"title":"暂停接星，改一笔前臂随动","source":"studio/examples/ai-frame-pick.md","href":"read/studio--examples--ai-frame-pick.html","group":"制作练习"},{"title":"三瓣绣扣的交汇点返修","source":"studio/examples/ai-glue-corner.md","href":"read/studio--examples--ai-glue-corner.html","group":"制作练习"},{"title":"只改小鸮左上眼睑的光向","source":"studio/examples/ai-gradient-template.md","href":"read/studio--examples--ai-gradient-template.html","group":"制作练习"},{"title":"给分层机械臂装一张网格，半秒碰到十字","source":"studio/examples/ai-groups.md","href":"read/studio--examples--ai-groups.html","group":"制作练习"},{"title":"一次查几个制作步骤","source":"studio/examples/ai-help-visit.md","href":"read/studio--examples--ai-help-visit.html","group":"制作练习"},{"title":"升眉动作交接前，查清哪条路径会少动","source":"studio/examples/ai-interop-outlines.md","href":"read/studio--examples--ai-interop-outlines.html","group":"制作练习"},{"title":"在第 12 帧扣紧绶带，再把开合延后 10 毫秒","source":"studio/examples/ai-latch.md","href":"read/studio--examples--ai-latch.html","group":"制作练习"},{"title":"改一个表情，守住前后画面","source":"studio/examples/ai-local-repair.md","href":"read/studio--examples--ai-local-repair.html","group":"制作练习"},{"title":"把转头和闭眼接进水晶精灵","source":"studio/examples/ai-look.md","href":"read/studio--examples--ai-look.html","group":"制作练习"},{"title":"水晶精灵 · 导出实际播放的转头、闭眼和事件","source":"studio/examples/ai-mixed.md","href":"read/studio--examples--ai-mixed.html","group":"制作练习"},{"title":"按点号联动眼白和眼线，再改一个眉形格点","source":"studio/examples/ai-outline-indices.md","href":"read/studio--examples--ai-outline-indices.html","group":"制作练习"},{"title":"从原画的一小块倒查轮廓绑定","source":"studio/examples/ai-outline-query.md","href":"read/studio--examples--ai-outline-query.html","group":"制作练习"},{"title":"把左眼轮廓键和手修中间位镜像到另一份原画","source":"studio/examples/ai-outline-transfer.md","href":"read/studio--examples--ai-outline-transfer.html","group":"制作练习"},{"title":"找出眼白和上下眼线","source":"studio/examples/ai-part-sheet.md","href":"read/studio--examples--ai-part-sheet.html","group":"制作练习"},{"title":"玉饰换稿后，控制柄还能抬起同样的距离吗","source":"studio/examples/ai-reimport-outlines.md","href":"read/studio--examples--ai-reimport-outlines.html","group":"制作练习"},{"title":"只返修共用片段里的一次出场","source":"studio/examples/ai-ribbon-instance.md","href":"read/studio--examples--ai-ribbon-instance.html","group":"制作练习"},{"title":"一次绑定三节飘带，保留随动和可编辑片段","source":"studio/examples/ai-ribbon.md","href":"read/studio--examples--ai-ribbon.html","group":"制作练习"},{"title":"从转头动作中只读关键时刻","source":"studio/examples/ai-sample.md","href":"read/studio--examples--ai-sample.html","group":"制作练习"},{"title":"只修第二幕反放时的一次反眨","source":"studio/examples/ai-scene-take-repair.md","href":"read/studio--examples--ai-scene-take-repair.html","group":"制作练习"},{"title":"同名动作要交出两份","source":"studio/examples/ai-spine-clip-names.md","href":"read/studio--examples--ai-spine-clip-names.html","group":"制作练习"},{"title":"只返修骨动画的一小段，交付时保留其他曲线","source":"studio/examples/ai-spine-curves.md","href":"read/studio--examples--ai-spine-curves.html","group":"制作练习"},{"title":"重涂护腕后保留 Spine 4.2 变形曲线","source":"studio/examples/ai-spine-deform-curves.md","href":"read/studio--examples--ai-spine-deform-curves.html","group":"制作练习"},{"title":"加权护腕经过图集、裁剪和回编后，画面保留了什么","source":"studio/examples/ai-spine-deform-pixels.md","href":"read/studio--examples--ai-spine-deform-pixels.html","group":"制作练习"},{"title":"动作停住后，让完整片尾参与循环","source":"studio/examples/ai-spine-duration.md","href":"read/studio--examples--ai-spine-duration.html","group":"制作练习"},{"title":"在两次 Spine 往返之间改整片网格的权重","source":"studio/examples/ai-spine-uniform-weights.md","href":"read/studio--examples--ai-spine-uniform-weights.html","group":"制作练习"},{"title":"脚跟没滑，鞋尖却穿过了地面","source":"studio/examples/ai-support.md","href":"read/studio--examples--ai-support.html","group":"制作练习"},{"title":"立领换稿，两侧分段不同也能保留双向 Glue","source":"studio/examples/ai-transfer-align.md","href":"read/studio--examples--ai-transfer-align.html","group":"制作练习"},{"title":"把巡卫的挥剑改成邮差的提灯","source":"studio/examples/ai-transfer.md","href":"read/studio--examples--ai-transfer.html","group":"制作练习"},{"title":"接力杖遮住了眼睛，该改哪四帧","source":"studio/examples/ai-visible.md","href":"read/studio--examples--ai-visible.html","group":"制作练习"},{"title":"看腰线，判断裂缝，再改接缝","source":"studio/examples/ai-waist.md","href":"read/studio--examples--ai-waist.html","group":"制作练习"},{"title":"同一把霜刃，先试三种护臂，再只改赤焰","source":"studio/examples/ai-wear.md","href":"read/studio--examples--ai-wear.html","group":"制作练习"},{"title":"袖口返修 · 选到正在起作用的修形键","source":"studio/examples/ai-weight-deform.md","href":"read/studio--examples--ai-weight-deform.html","group":"制作练习"},{"title":"备用动作中只改三处逐骨修形","source":"studio/examples/ai-weight-offsets.md","href":"read/studio--examples--ai-weight-offsets.html","group":"制作练习"},{"title":"在屈肘的画面上找网格、锁住局部再落笔","source":"studio/examples/ai-weight-pick.md","href":"read/studio--examples--ai-weight-pick.html","group":"制作练习"},{"title":"按材料位置修改权重和接缝","source":"studio/examples/ai-weights.md","href":"read/studio--examples--ai-weights.html","group":"制作练习"},{"title":"羽尖上的星光","source":"studio/examples/artist-catch28/README.md","href":"read/studio--examples--artist-catch28--README.html","group":"制作练习"},{"title":"踏风 · 一只鞋稳稳落地","source":"studio/examples/artist-dance/README.md","href":"read/studio--examples--artist-dance--README.html","group":"制作练习"},{"title":"借一页月光","source":"studio/examples/artist-owl/README.md","href":"read/studio--examples--artist-owl--README.html","group":"制作练习"},{"title":"同一场戏，按帧写拍点","source":"studio/examples/artist-owl/beats.md","href":"read/studio--examples--artist-owl--beats.html","group":"制作练习"},{"title":"枝头侧听","source":"studio/examples/artist-parrot/README.md","href":"read/studio--examples--artist-parrot--README.html","group":"制作练习"},{"title":"听见了 · 一条复合路径的表演","source":"studio/examples/artist-portrait/README.md","href":"read/studio--examples--artist-portrait--README.html","group":"制作练习"},{"title":"看，左上角！","source":"studio/examples/artist-robot/README.md","href":"read/studio--examples--artist-robot--README.html","group":"制作练习"},{"title":"心跳接力","source":"studio/examples/artist-run/README.md","href":"read/studio--examples--artist-run--README.html","group":"制作练习"},{"title":"接住一颗星","source":"studio/examples/artist-star-catch/README.md","href":"read/studio--examples--artist-star-catch--README.html","group":"制作练习"},{"title":"下午好 · 保留静止画稿，找回肩袖和肘弯的接线","source":"studio/examples/artist-wave/README.md","href":"read/studio--examples--artist-wave--README.html","group":"制作练习"},{"title":"怎样确认 30 个角色持续运动","source":"studio/examples/batch-motion-proof.md","href":"read/studio--examples--batch-motion-proof.html","group":"制作练习"},{"title":"只让手背随肩","source":"studio/examples/brush-grid/README.md","href":"read/studio--examples--brush-grid--README.html","group":"制作练习"},{"title":"肩带夹点与交叉腿的动作归属","source":"studio/examples/contact-evidence/README.md","href":"read/studio--examples--contact-evidence--README.html","group":"制作练习"},{"title":"被手挡住的两段发丝能否接对","source":"studio/examples/continuation-evidence/README.md","href":"read/studio--examples--continuation-evidence--README.html","group":"制作练习"},{"title":"借用原稿填色轮廓核对断开的描边","source":"studio/examples/continuation-evidence/authored-outline/README.md","href":"read/studio--examples--continuation-evidence--authored-outline--README.html","group":"制作练习"},{"title":"把发色的一个原生轮廓接入既有动画","source":"studio/examples/continuation-evidence/authored-outline/compound/README.md","href":"read/studio--examples--continuation-evidence--authored-outline--compound--README.html","group":"制作练习"},{"title":"未见美人鱼原稿上的复合路径首测","source":"studio/examples/continuation-evidence/authored-outline/compound/mermaid/README.md","href":"read/studio--examples--continuation-evidence--authored-outline--compound--mermaid--README.html","group":"制作练习"},{"title":"Julio 原稿暗部子路径的回放实验","source":"studio/examples/continuation-evidence/authored-outline/compound/protocol.md","href":"read/studio--examples--continuation-evidence--authored-outline--compound--protocol.html","group":"制作练习"},{"title":"暗部与发束共用同一张变形网格","source":"studio/examples/continuation-evidence/authored-outline/compound/surface/README.md","href":"read/studio--examples--continuation-evidence--authored-outline--compound--surface--README.html","group":"制作练习"},{"title":"用遮挡边缘定位色纹，再核对真实底材","source":"studio/examples/continuation-evidence/contour-contacts/README.md","href":"read/studio--examples--continuation-evidence--contour-contacts--README.html","group":"制作练习"},{"title":"手挡住发丝时，两个可见端点是否来自同一笔","source":"studio/examples/continuation-evidence/jza-holdout/README.md","href":"read/studio--examples--continuation-evidence--jza-holdout--README.html","group":"制作练习"},{"title":"在完整原画上核对被挡住的绘片","source":"studio/examples/continuation-evidence/manual-surface-span/README.md","href":"read/studio--examples--continuation-evidence--manual-surface-span--README.html","group":"制作练习"},{"title":"原生笔触跨遮挡配对","source":"studio/examples/continuation-evidence/native-brush/README.md","href":"read/studio--examples--continuation-evidence--native-brush--README.html","group":"制作练习"},{"title":"前件两侧的原生 SVG 笔触","source":"studio/examples/continuation-evidence/native-pairs/README.md","href":"read/studio--examples--continuation-evidence--native-pairs--README.html","group":"制作练习"},{"title":"原生 SVG 中被手挡住的发丝","source":"studio/examples/continuation-evidence/native/README.md","href":"read/studio--examples--continuation-evidence--native--README.html","group":"制作练习"},{"title":"原生墨线与独立填色的共同绑定","source":"studio/examples/continuation-evidence/paired-material/README.md","href":"read/studio--examples--continuation-evidence--paired-material--README.html","group":"制作练习"},{"title":"整幅像素中的发纹与候选遮挡","source":"studio/examples/continuation-evidence/rgb-ridges/README.md","href":"read/studio--examples--continuation-evidence--rgb-ridges--README.html","group":"制作练习"},{"title":"细线连接的可见材质证据","source":"studio/examples/continuation-evidence/semantic-contacts/README.md","href":"read/studio--examples--continuation-evidence--semantic-contacts--README.html","group":"制作练习"},{"title":"从整幅 SVG 发现遮挡与笔触配对","source":"studio/examples/continuation-evidence/whole-native/README.md","href":"read/studio--examples--continuation-evidence--whole-native--README.html","group":"制作练习"},{"title":"从原画到回放的两个可编辑工程","source":"studio/examples/creation-evidence/README.md","href":"read/studio--examples--creation-evidence--README.html","group":"制作练习"},{"title":"当前画面与默认导出","source":"studio/examples/export-evidence/display/README.md","href":"read/studio--examples--export-evidence--display--README.html","group":"制作练习"},{"title":"围巾的局部绘序和离线 PNG","source":"studio/examples/export-evidence/scarf-orders/README.md","href":"read/studio--examples--export-evidence--scarf-orders--README.html","group":"制作练习"},{"title":"局部显露回归","source":"studio/examples/exposure-evidence/README.md","href":"read/studio--examples--exposure-evidence--README.html","group":"制作练习"},{"title":"两幅作者原稿中的隐藏衣料","source":"studio/examples/exposure-evidence/cloth/README.md","href":"read/studio--examples--exposure-evidence--cloth--README.html","group":"制作练习"},{"title":"薄纱下面的印花折角","source":"studio/examples/exposure-evidence/cloth/assistant-review/README.md","href":"read/studio--examples--exposure-evidence--cloth--assistant-review--README.html","group":"制作练习"},{"title":"调整试袖支点后，接缝还会透底吗","source":"studio/examples/exposure-evidence/cloth/assistant-review/joint.md","href":"read/studio--examples--exposure-evidence--cloth--assistant-review--joint.html","group":"制作练习"},{"title":"DG-RA 披风的第四作者迁移首测","source":"studio/examples/exposure-evidence/cloth/cape/README.md","href":"read/studio--examples--exposure-evidence--cloth--cape--README.html","group":"制作练习"},{"title":"花袖补全为什么被拒绝","source":"studio/examples/exposure-evidence/cloth/contact-diagnosis/README.md","href":"read/studio--examples--exposure-evidence--cloth--contact-diagnosis--README.html","group":"制作练习"},{"title":"接触证据点的定位检验","source":"studio/examples/exposure-evidence/cloth/contact-diagnosis/protocol.md","href":"read/studio--examples--exposure-evidence--cloth--contact-diagnosis--protocol.html","group":"制作练习"},{"title":"透明组内的衣料遮挡","source":"studio/examples/exposure-evidence/cloth/group-opacity/README.md","href":"read/studio--examples--exposure-evidence--cloth--group-opacity--README.html","group":"制作练习"},{"title":"切换局部绘序后，底布是否真的显露","source":"studio/examples/exposure-evidence/cloth/local-order/README.md","href":"read/studio--examples--exposure-evidence--cloth--local-order--README.html","group":"制作练习"},{"title":"H06 作者衣料的原生曲线补全","source":"studio/examples/exposure-evidence/cloth/native-contour/README.md","href":"read/studio--examples--exposure-evidence--cloth--native-contour--README.html","group":"制作练习"},{"title":"前件移走后，另一层薄布仍盖住底布","source":"studio/examples/exposure-evidence/cloth/overlying-cloth/README.md","href":"read/studio--examples--exposure-evidence--cloth--overlying-cloth--README.html","group":"制作练习"},{"title":"遮挡衣料的 SVG 图案坐标","source":"studio/examples/exposure-evidence/cloth/paint-frames/README.md","href":"read/studio--examples--exposure-evidence--cloth--paint-frames--README.html","group":"制作练习"},{"title":"轮廓包围框变化时固定已有材质","source":"studio/examples/exposure-evidence/cloth/paint-frames/fixed/README.md","href":"read/studio--examples--exposure-evidence--cloth--paint-frames--fixed--README.html","group":"制作练习"},{"title":"三层衣料中的白色嵌片与黑色缝边","source":"studio/examples/exposure-evidence/cloth/patterned-kimono/README.md","href":"read/studio--examples--exposure-evidence--cloth--patterned-kimono--README.html","group":"制作练习"},{"title":"作者原稿中的双袖、花瓣与服身","source":"studio/examples/exposure-evidence/cloth/sobek-flower/README.md","href":"read/studio--examples--exposure-evidence--cloth--sobek-flower--README.html","group":"制作练习"},{"title":"Purple girl 衣料迁移首测","source":"studio/examples/exposure-evidence/cloth/third-author/README.md","href":"read/studio--examples--exposure-evidence--cloth--third-author--README.html","group":"制作练习"},{"title":"从一块画面找到一层可绑定对象","source":"studio/examples/find-parts/README.md","href":"read/studio--examples--find-parts--README.html","group":"制作练习"},{"title":"只看要改的一小段笔触","source":"studio/examples/find-points/README.md","href":"read/studio--examples--find-points--README.html","group":"制作练习"},{"title":"去掉纸色灰边","source":"studio/examples/find-unmatte/README.md","href":"read/studio--examples--find-unmatte--README.html","group":"制作练习"},{"title":"红绶带穿过袖口，怎样去掉外沿纸色","source":"studio/examples/find-unmatte/cuff.md","href":"read/studio--examples--find-unmatte--cuff.html","group":"制作练习"},{"title":"一次写完一排接缝","source":"studio/examples/find-unmatte/ribbon-audit-short.md","href":"read/studio--examples--find-unmatte--ribbon-audit-short.html","group":"制作练习"},{"title":"绶带转弯加密，透明共边怎么交片","source":"studio/examples/find-unmatte/ribbon-cuts.md","href":"read/studio--examples--find-unmatte--ribbon-cuts.html","group":"制作练习"},{"title":"绶带换深底，金饰保持挺直","source":"studio/examples/find-unmatte/ribbon.md","href":"read/studio--examples--find-unmatte--ribbon.html","group":"制作练习"},{"title":"H04 原生渐变发束的分叉与透明接缝","source":"studio/examples/hair-fork-evidence/README.md","href":"read/studio--examples--hair-fork-evidence--README.html","group":"制作练习"},{"title":"同一束头发在手前和手后","source":"studio/examples/hair-hand-evidence/README.md","href":"read/studio--examples--hair-hand-evidence--README.html","group":"制作练习"},{"title":"封存样本 Animegirl","source":"studio/examples/holdout/README.md","href":"read/studio--examples--holdout--README.html","group":"制作练习"},{"title":"专用动漫解析的两位独立作者预登记","source":"studio/examples/holdout/anime-parser-2/README.md","href":"read/studio--examples--holdout--anime-parser-2--README.html","group":"制作练习"},{"title":"预登记两位独立作者的首次结果","source":"studio/examples/holdout/anime-parser-2/first-pass/README.md","href":"read/studio--examples--holdout--anime-parser-2--first-pass--README.html","group":"制作练习"},{"title":"五位独立作者的可见结构与单件动作试验","source":"studio/examples/holdout/cohort-5/README.md","href":"read/studio--examples--holdout--cohort-5--README.html","group":"制作练习"},{"title":"五作者首次试验结果","source":"studio/examples/holdout/cohort-5/first-pass/README.md","href":"read/studio--examples--holdout--cohort-5--first-pass--README.html","group":"制作练习"},{"title":"鞋、袜与赤足的独立首测登记","source":"studio/examples/holdout/footwear-context/README.md","href":"read/studio--examples--holdout--footwear-context--README.html","group":"制作练习"},{"title":"独立角色的双鞋、裸踝和叠绘检查","source":"studio/examples/holdout/footwear-context/ankle-holdout/README.md","href":"read/studio--examples--holdout--footwear-context--ankle-holdout--README.html","group":"制作练习"},{"title":"原生鞋面、袜口和踝点","source":"studio/examples/holdout/footwear-context/ankle-review/README.md","href":"read/studio--examples--holdout--footwear-context--ankle-review--README.html","group":"制作练习"},{"title":"鞋口与共享墨线的连续形变","source":"studio/examples/holdout/footwear-context/ankle-review/contact/README.md","href":"read/studio--examples--holdout--footwear-context--ankle-review--contact--README.html","group":"制作练习"},{"title":"双踝局部归属对照","source":"studio/examples/holdout/footwear-context/ankle-review/side-protocol.md","href":"read/studio--examples--holdout--footwear-context--ankle-review--side-protocol.html","group":"制作练习"},{"title":"可见裸足与鞋面冲突","source":"studio/examples/holdout/footwear-context/barefoot-holdout/README.md","href":"read/studio--examples--holdout--footwear-context--barefoot-holdout--README.html","group":"制作练习"},{"title":"四个足部来源的首次结果","source":"studio/examples/holdout/footwear-context/first-pass/README.md","href":"read/studio--examples--holdout--footwear-context--first-pass--README.html","group":"制作练习"},{"title":"在原画上核对重合的踝点","source":"studio/examples/holdout/footwear-context/landmark-overlap/README.md","href":"read/studio--examples--holdout--footwear-context--landmark-overlap--README.html","group":"制作练习"},{"title":"姿态模型漏掉两踝时定位可见材质","source":"studio/examples/holdout/footwear-context/missing-ankles/README.md","href":"read/studio--examples--holdout--footwear-context--missing-ankles--README.html","group":"制作练习"},{"title":"用已经确认的关节点绑定源 SVG 绘片","source":"studio/examples/holdout/footwear-context/missing-ankles/manual-binding/README.md","href":"read/studio--examples--holdout--footwear-context--missing-ankles--manual-binding--README.html","group":"制作练习"},{"title":"Student 双鞋的材质范围与踝点修正","source":"studio/examples/holdout/footwear-context/post-hoc-ankles/README.md","href":"read/studio--examples--holdout--footwear-context--post-hoc-ankles--README.html","group":"制作练习"},{"title":"一处局部确认对赤足误判的作用","source":"studio/examples/holdout/footwear-context/post-hoc-skin/README.md","href":"read/studio--examples--holdout--footwear-context--post-hoc-skin--README.html","group":"制作练习"},{"title":"同一源路径上的两只鞋分别运动","source":"studio/examples/holdout/footwear-context/post-hoc-two-shoes/README.md","href":"read/studio--examples--holdout--footwear-context--post-hoc-two-shoes--README.html","group":"制作练习"},{"title":"《Girl in Kimono (#1)》完整角色首测","source":"studio/examples/holdout/kimono-workflow/README.md","href":"read/studio--examples--holdout--kimono-workflow--README.html","group":"制作练习"},{"title":"末珠内缘与高光的原生图案采样对照","source":"studio/examples/holdout/kimono-workflow/sampled-paint/README.md","href":"read/studio--examples--holdout--kimono-workflow--sampled-paint--README.html","group":"制作练习"},{"title":"和服串珠的单次矢量填色","source":"studio/examples/holdout/kimono-workflow/shared-paint/README.md","href":"read/studio--examples--holdout--kimono-workflow--shared-paint--README.html","group":"制作练习"},{"title":"肢体材质复核和动作窗口转轴的两位作者预登记","source":"studio/examples/holdout/material-axis-2/README.md","href":"read/studio--examples--holdout--material-axis-2--README.html","group":"制作练习"},{"title":"两位新作者的材质与截面轴首次结果","source":"studio/examples/holdout/material-axis-2/first-pass/README.md","href":"read/studio--examples--holdout--material-axis-2--first-pass--README.html","group":"制作练习"},{"title":"五位新作者的可见材质盲测","source":"studio/examples/holdout/material-blind-5/README.md","href":"read/studio--examples--holdout--material-blind-5--README.html","group":"制作练习"},{"title":"五位新作者的首次材质与绑定实测","source":"studio/examples/holdout/material-blind-5/first-pass/README.md","href":"read/studio--examples--holdout--material-blind-5--first-pass--README.html","group":"制作练习"},{"title":"后续五位作者的材质与局部确认实验","source":"studio/examples/holdout/material-blind-5b/README.md","href":"read/studio--examples--holdout--material-blind-5b--README.html","group":"制作练习"},{"title":"第二组五位作者的首次回放","source":"studio/examples/holdout/material-blind-5b/first-pass/README.md","href":"read/studio--examples--holdout--material-blind-5b--first-pass--README.html","group":"制作练习"},{"title":"四处局部确认后的可见材质归属","source":"studio/examples/holdout/material-seed-transfer/README.md","href":"read/studio--examples--holdout--material-seed-transfer--README.html","group":"制作练习"},{"title":"在一条原生路径上确认不同材质","source":"studio/examples/holdout/material-seed-transfer/mixed-surface/point-review/README.md","href":"read/studio--examples--holdout--material-seed-transfer--mixed-surface--point-review--README.html","group":"制作练习"},{"title":"《Ballerina》同一绘片上的脸和颈胸","source":"studio/examples/holdout/material-seed-transfer/mixed-surface/salvor-motion/README.md","href":"read/studio--examples--holdout--material-seed-transfer--mixed-surface--salvor-motion--README.html","group":"制作练习"},{"title":"独立作者的原生遮挡预登记","source":"studio/examples/holdout/native-order-2/README.md","href":"read/studio--examples--holdout--native-order-2--README.html","group":"制作练习"},{"title":"两位新作者的首次局部覆盖测量","source":"studio/examples/holdout/native-order-2/first-pass/README.md","href":"read/studio--examples--holdout--native-order-2--first-pass--README.html","group":"制作练习"},{"title":"透明像素到可编辑的 SVG 路径","source":"studio/examples/holdout/raster-evidence/rgba/README.md","href":"read/studio--examples--holdout--raster-evidence--rgba--README.html","group":"制作练习"},{"title":"Magicgirl 的独立初测与局部确认","source":"studio/examples/holdout/third/README.md","href":"read/studio--examples--holdout--third--README.html","group":"制作练习"},{"title":"Wikipe-tan 独立输入","source":"studio/examples/holdout/wikipe/README.md","href":"read/studio--examples--holdout--wikipe--README.html","group":"制作练习"},{"title":"从可见材料判断肢体归属","source":"studio/examples/limb-ownership/README.md","href":"read/studio--examples--limb-ownership--README.html","group":"制作练习"},{"title":"盘腿交叉处的材质、外轮廓与补全","source":"studio/examples/limb-ownership/span/surface-extension/README.md","href":"read/studio--examples--limb-ownership--span--surface-extension--README.html","group":"制作练习"},{"title":"同材质绘图临时移除后的可见遮挡","source":"studio/examples/material-order-evidence/README.md","href":"read/studio--examples--material-order-evidence--README.html","group":"制作练习"},{"title":"蓝发与黄衣领的曲线遮挡","source":"studio/examples/material-order-evidence/curved-collar/README.md","href":"read/studio--examples--material-order-evidence--curved-collar--README.html","group":"制作练习"},{"title":"原生绘片覆盖与原画拾取","source":"studio/examples/material-order-evidence/gradient-planes/README.md","href":"read/studio--examples--material-order-evidence--gradient-planes--README.html","group":"制作练习"},{"title":"换网格前，先测动作中的偏移","source":"studio/examples/mesh-motion-check/README.md","href":"read/studio--examples--mesh-motion-check--README.html","group":"制作练习"},{"title":"混合图元跟着网格动","source":"studio/examples/mesh-shapes/README.md","href":"read/studio--examples--mesh-shapes--README.html","group":"制作练习"},{"title":"回收保形加密留下的细分点","source":"studio/examples/mesh-simplify/README.md","href":"read/studio--examples--mesh-simplify--README.html","group":"制作练习"},{"title":"裙边切入爱心回归","source":"studio/examples/pink-evidence/hem-regression/README.md","href":"read/studio--examples--pink-evidence--hem-regression--README.html","group":"制作练习"},{"title":"回声","source":"studio/examples/portrait-echo/README.md","href":"read/studio--examples--portrait-echo--README.html","group":"制作练习"},{"title":"听见时，先动一边眉毛","source":"studio/examples/portrait-echo/brows.md","href":"read/studio--examples--portrait-echo--brows.html","group":"制作练习"},{"title":"纸蝶","source":"studio/examples/portrait-turn/README.md","href":"read/studio--examples--portrait-turn--README.html","group":"制作练习"},{"title":"《纸蝶》从第 406 帧找回睫线","source":"studio/examples/portrait-turn/eyelashes.md","href":"read/studio--examples--portrait-turn--eyelashes.html","group":"制作练习"},{"title":"头身投影与关键视角修形","source":"studio/examples/pose-evidence/README.md","href":"read/studio--examples--pose-evidence--README.html","group":"制作练习"},{"title":"弯曲姿态中的舞台节点","source":"studio/examples/posed-edit-evidence/README.md","href":"read/studio--examples--posed-edit-evidence--README.html","group":"制作练习"},{"title":"在角色上编辑原生裁剪边界","source":"studio/examples/posed-edit-evidence/clip-instances/README.md","href":"read/studio--examples--posed-edit-evidence--clip-instances--README.html","group":"制作练习"},{"title":"银铃信使的额外视角","source":"studio/examples/profile-view/README.md","href":"read/studio--examples--profile-view--README.html","group":"制作练习"},{"title":"局部修正的计时与独立画面验收","source":"studio/examples/review-study-evidence/README.md","href":"read/studio--examples--review-study-evidence--README.html","group":"制作练习"},{"title":"从影片帧重开一次出场","source":"studio/examples/scene-instance/README.md","href":"read/studio--examples--scene-instance--README.html","group":"制作练习"},{"title":"分场局部返修 · 林间回声","source":"studio/examples/scene-patch/README.md","href":"read/studio--examples--scene-patch--README.html","group":"制作练习"},{"title":"从影片上的一个像素定位到演员和动作","source":"studio/examples/scene-pick.md","href":"read/studio--examples--scene-pick.html","group":"制作练习"},{"title":"只让第二幕的琥珀回应一次","source":"studio/examples/scene-warm/README.md","href":"read/studio--examples--scene-warm--README.html","group":"制作练习"},{"title":"绣锦机械臂 · 双向缝袖与局部返修","source":"studio/examples/sewn-elbow/README.md","href":"read/studio--examples--sewn-elbow--README.html","group":"制作练习"},{"title":"只修一次反眨","source":"studio/examples/take-spikes/README.md","href":"read/studio--examples--take-spikes--README.html","group":"制作练习"},{"title":"把接星动作借给另一侧袖甲","source":"studio/examples/transfer-seams/README.md","href":"read/studio--examples--transfer-seams--README.html","group":"制作练习"},{"title":"六项建模试摆","source":"modeling/README.md","href":"read/modeling--README.html","group":"建模技能"},{"title":"衣装打版 · 开口、遮挡与动作","source":"svg-live2d-garments/SKILL.md","href":"read/svg-live2d-garments--SKILL.html","group":"建模技能"},{"title":"独立双手 · 从掌型到动作","source":"svg-live2d-hands/SKILL.md","href":"read/svg-live2d-hands--SKILL.html","group":"建模技能"},{"title":"可动四肢 · 骨段、接点与足靴","source":"svg-live2d-limbs/SKILL.md","href":"read/svg-live2d-limbs--SKILL.html","group":"建模技能"},{"title":"局部血色 · 骨点、肌肉与留白","source":"svg-live2d-skin-wash/SKILL.md","href":"read/svg-live2d-skin-wash--SKILL.html","group":"建模技能"},{"title":"躯干量体 · 从正侧图到可动截面","source":"svg-live2d-torso/SKILL.md","href":"read/svg-live2d-torso--SKILL.html","group":"建模技能"},{"title":"SVG Live2D · 角色建模与整合","source":"svg-live2d/SKILL.md","href":"read/svg-live2d--SKILL.html","group":"建模技能"},{"title":"衣物随动与接入角色","source":"svg-live2d-garments/references/动作与接入.md","href":"read/svg-live2d-garments--references--动作与接入.html","group":"建模技能"},{"title":"广袖返修记录","source":"svg-live2d-garments/references/广袖返修记录.md","href":"read/svg-live2d-garments--references--广袖返修记录.html","group":"建模技能"},{"title":"衣装与余摆 · 检索指南","source":"svg-live2d-garments/references/检索指南.md","href":"read/svg-live2d-garments--references--检索指南.html","group":"建模技能"},{"title":"版型观察课","source":"svg-live2d-garments/references/版型观察课.md","href":"read/svg-live2d-garments--references--版型观察课.html","group":"建模技能"},{"title":"衣装打版实作","source":"svg-live2d-garments/references/衣装打版实作.md","href":"read/svg-live2d-garments--references--衣装打版实作.html","group":"建模技能"},{"title":"翻掌与接腕 · 八组对看、七组实拍","source":"svg-live2d-hands/references/十五组手势练习.md","href":"read/svg-live2d-hands--references--十五组手势练习.html","group":"建模技能"},{"title":"参数与复建","source":"svg-live2d-hands/references/参数与复建.md","href":"read/svg-live2d-hands--references--参数与复建.html","group":"建模技能"},{"title":"双手换型实作","source":"svg-live2d-hands/references/双手换型实作.md","href":"read/svg-live2d-hands--references--双手换型实作.html","group":"建模技能"},{"title":"手型与线稿","source":"svg-live2d-hands/references/手型与线稿.md","href":"read/svg-live2d-hands--references--手型与线稿.html","group":"建模技能"},{"title":"接腕与动画","source":"svg-live2d-hands/references/接腕与动画.md","href":"read/svg-live2d-hands--references--接腕与动画.html","group":"建模技能"},{"title":"双手与接腕 · 检索指南","source":"svg-live2d-hands/references/检索指南.md","href":"read/svg-live2d-hands--references--检索指南.html","group":"建模技能"},{"title":"肢体分件 · 八个观察任务","source":"svg-live2d-limbs/references/八组分件练习.md","href":"read/svg-live2d-limbs--references--八组分件练习.html","group":"建模技能"},{"title":"分件与接入","source":"svg-live2d-limbs/references/分件与接入.md","href":"read/svg-live2d-limbs--references--分件与接入.html","group":"建模技能"},{"title":"四肢改型实作","source":"svg-live2d-limbs/references/四肢改型实作.md","href":"read/svg-live2d-limbs--references--四肢改型实作.html","group":"建模技能"},{"title":"数据来源","source":"svg-live2d-limbs/references/数据来源.md","href":"read/svg-live2d-limbs--references--数据来源.html","group":"建模技能"},{"title":"四肢与鞋靴 · 检索指南","source":"svg-live2d-limbs/references/检索指南.md","href":"read/svg-live2d-limbs--references--检索指南.html","group":"建模技能"},{"title":"结构与验收","source":"svg-live2d-limbs/references/结构与验收.md","href":"read/svg-live2d-limbs--references--结构与验收.html","group":"建模技能"},{"title":"基准说明","source":"svg-live2d-skin-wash/references/基准说明.md","href":"read/svg-live2d-skin-wash--references--基准说明.html","group":"建模技能"},{"title":"对位与换肤实作","source":"svg-live2d-skin-wash/references/对位与换肤实作.md","href":"read/svg-live2d-skin-wash--references--对位与换肤实作.html","group":"建模技能"},{"title":"接入与复核","source":"svg-live2d-skin-wash/references/接入与复核.md","href":"read/svg-live2d-skin-wash--references--接入与复核.html","group":"建模技能"},{"title":"关节与肤色 · 检索指南","source":"svg-live2d-skin-wash/references/检索指南.md","href":"read/svg-live2d-skin-wash--references--检索指南.html","group":"建模技能"},{"title":"落笔与配色","source":"svg-live2d-skin-wash/references/落笔与配色.md","href":"read/svg-live2d-skin-wash--references--落笔与配色.html","group":"建模技能"},{"title":"复建和交付","source":"svg-live2d-torso/references/命令与验收.md","href":"read/svg-live2d-torso--references--命令与验收.html","group":"建模技能"},{"title":"图纸量体实作","source":"svg-live2d-torso/references/图纸量体实作.md","href":"read/svg-live2d-torso--references--图纸量体实作.html","group":"建模技能"},{"title":"让躯干、衣物和四肢一起动","source":"svg-live2d-torso/references/接点与正面绑定.md","href":"read/svg-live2d-torso--references--接点与正面绑定.html","group":"建模技能"},{"title":"复现基准和资料","source":"svg-live2d-torso/references/来源.md","href":"read/svg-live2d-torso--references--来源.html","group":"建模技能"},{"title":"躯干与肩髋 · 检索指南","source":"svg-live2d-torso/references/检索指南.md","href":"read/svg-live2d-torso--references--检索指南.html","group":"建模技能"},{"title":"从三视图到可弯曲的躯干","source":"svg-live2d-torso/references/量体与建模.md","href":"read/svg-live2d-torso--references--量体与建模.html","group":"建模技能"},{"title":"角色与任务","source":"svg-live2d/assets/复现单.md","href":"read/svg-live2d--assets--复现单.html","group":"建模技能"},{"title":"第一次审核 · 拆分方案与六张参考图","source":"svg-live2d/references/01_拆分与参考图.md","href":"read/svg-live2d--references--01_拆分与参考图.html","group":"建模技能"},{"title":"第二次审核前 · 绘制分层 SVG","source":"svg-live2d/references/02_绘制分层SVG.md","href":"read/svg-live2d--references--02_绘制分层SVG.html","group":"建模技能"},{"title":"第二次审核 · 分层 SVG 与试摆结果","source":"svg-live2d/references/03_审核.md","href":"read/svg-live2d--references--03_审核.html","group":"建模技能"},{"title":"测试绑定与分层 SVG 通过后的动画制作","source":"svg-live2d/references/04_动画.md","href":"read/svg-live2d--references--04_动画.html","group":"建模技能"},{"title":"按原画还原部件与矢量材质","source":"svg-live2d/references/05_按原画还原材质.md","href":"read/svg-live2d--references--05_按原画还原材质.html","group":"建模技能"},{"title":"先分清归属，再按动作范围补画","source":"svg-live2d/references/06_动作范围与补画.md","href":"read/svg-live2d--references--06_动作范围与补画.html","group":"建模技能"},{"title":"让 AI 拆分立绘、判断遮挡和补画","source":"svg-live2d/references/07_AI拆分与补画提示词.md","href":"read/svg-live2d--references--07_AI拆分与补画提示词.html","group":"建模技能"},{"title":"智能体如何绑定已有分层并验证动作","source":"svg-live2d/references/08_智能体绑定与复查.md","href":"read/svg-live2d--references--08_智能体绑定与复查.html","group":"建模技能"},{"title":"把一段动作迁移给另一角色","source":"svg-live2d/references/动作迁移.md","href":"read/svg-live2d--references--动作迁移.html","group":"建模技能"},{"title":"历次返工记录","source":"svg-live2d/references/历次返工记录.md","href":"read/svg-live2d--references--历次返工记录.html","group":"建模技能"},{"title":"发型拆解 · 从样例读出可以迁移的关系","source":"svg-live2d/references/发组与发片观察.md","href":"read/svg-live2d--references--发组与发片观察.html","group":"建模技能"},{"title":"平面立绘 → 分层矢量图 → 木偶动画","source":"svg-live2d/references/完整制作流程.md","href":"read/svg-live2d--references--完整制作流程.html","group":"建模技能"},{"title":"换角色演练 · 雨杉","source":"svg-live2d/references/换角色演练.md","href":"read/svg-live2d--references--换角色演练.html","group":"建模技能"},{"title":"分层、脸发与整合 · 检索指南","source":"svg-live2d/references/检索指南.md","href":"read/svg-live2d--references--检索指南.html","group":"建模技能"},{"title":"正面脸发实作","source":"svg-live2d/references/正面脸发实作.md","href":"read/svg-live2d--references--正面脸发实作.html","group":"建模技能"},{"title":"从六图拆分到循环校样","source":"svg-live2d/references/甘多拉图例.md","href":"read/svg-live2d--references--甘多拉图例.html","group":"建模技能"},{"title":"跨角色交接","source":"svg-live2d/references/跨角色交接.md","href":"read/svg-live2d--references--跨角色交接.html","group":"建模技能"},{"title":"跨项目对照课","source":"svg-live2d/references/跨项目对照课.md","href":"read/svg-live2d--references--跨项目对照课.html","group":"建模技能"},{"title":"MDPro3 召唤动画制作","source":"mdpro3-summon/README.md","href":"read/mdpro3-summon--README.html","group":"召唤制作"},{"title":"召唤动画制作技能","source":"mdpro3-summon/SKILL.md","href":"read/mdpro3-summon--SKILL.html","group":"召唤制作"},{"title":"原画、法阵与分层粒子检查清单","source":"mdpro3-summon/references/分层镜头清单.md","href":"read/mdpro3-summon--references--分层镜头清单.html","group":"召唤制作"},{"title":"MDPro3 召唤特效总览","source":"mdpro3-summon/references/特效总览.md","href":"read/mdpro3-summon--references--特效总览.html","group":"召唤制作"},{"title":"离线制作与本地素材","source":"mdpro3-summon/references/离线制作.md","href":"read/mdpro3-summon--references--离线制作.html","group":"召唤制作"},{"title":"版本管理与作品续作","source":"workflow/README.md","href":"read/workflow--README.html","group":"版本管理"},{"title":"技能沿革与版本","source":"skills/history.md","href":"read/skills--history.html","group":"版本管理"},{"title":"代码、示例与素材许可","source":"docs/RIGHTS.md","href":"read/docs--RIGHTS.html","group":"许可与资料"},{"title":"软件许可 · MIT","source":"LICENSE","href":"read/LICENSE.html","group":"许可与资料"},{"title":"SVG Live2D Studio 总任务","source":"docs/MASTER_TASK.md","href":"read/docs--MASTER_TASK.html","group":"许可与资料"},{"title":"独立结构与成品验收规约","source":"docs/结构验收.md","href":"read/docs--结构验收.html","group":"许可与资料"},{"title":"许可 · svg-live2d-garments","source":"svg-live2d-garments/RIGHTS.md","href":"read/svg-live2d-garments--RIGHTS.html","group":"许可与资料"},{"title":"许可 · svg-live2d-hands","source":"svg-live2d-hands/RIGHTS.md","href":"read/svg-live2d-hands--RIGHTS.html","group":"许可与资料"},{"title":"Creative Commons CC0 1.0 Universal","source":"svg-live2d-hands/assets/LICENSE.ASSETS.md","href":"read/svg-live2d-hands--assets--LICENSE.ASSETS.html","group":"许可与资料"},{"title":"许可 · svg-live2d-limbs","source":"svg-live2d-limbs/RIGHTS.md","href":"read/svg-live2d-limbs--RIGHTS.html","group":"许可与资料"},{"title":"许可 · svg-live2d-skin-wash","source":"svg-live2d-skin-wash/RIGHTS.md","href":"read/svg-live2d-skin-wash--RIGHTS.html","group":"许可与资料"},{"title":"许可 · svg-live2d-torso","source":"svg-live2d-torso/RIGHTS.md","href":"read/svg-live2d-torso--RIGHTS.html","group":"许可与资料"},{"title":"许可 · svg-live2d","source":"svg-live2d/RIGHTS.md","href":"read/svg-live2d--RIGHTS.html","group":"许可与资料"},{"title":"从分件图到整片复验","source":"studio/roadmap-evidence/2026-12-28-workflow.md","href":"read/studio--roadmap-evidence--2026-12-28-workflow.html","group":"研发记录"},{"title":"Studio 分阶段验收记录","source":"studio/roadmap-evidence/README.md","href":"read/studio--roadmap-evidence--README.html","group":"研发记录"},{"title":"在原稿上框选动作和指定支点","source":"studio/roadmap-evidence/pin-window/README.md","href":"read/studio--roadmap-evidence--pin-window--README.html","group":"研发记录"},{"title":"Studio 研发记录 · 2026 年 12 月 23 日","source":"studio/研发记录-20261223.md","href":"read/studio--研发记录-20261223.html","group":"研发记录"},{"title":"Studio 研发记录 · 2026 年 12 月 24 日","source":"studio/研发记录-20261224.md","href":"read/studio--研发记录-20261224.html","group":"研发记录"},{"title":"Studio 研发记录 · 2026 年 12 月 26 日","source":"studio/研发记录-20261226.md","href":"read/studio--研发记录-20261226.html","group":"研发记录"},{"title":"Studio 研发记录 · 2026 年 12 月 27 日","source":"studio/研发记录-20261227.md","href":"read/studio--研发记录-20261227.html","group":"研发记录"},{"title":"Studio 研发记录 · 2026 年 12 月 18 日及以前","source":"studio/研发记录-早期.md","href":"read/studio--研发记录-早期.html","group":"研发记录"},{"title":"Studio 研发断点","source":"studio/研发进度.md","href":"read/studio--研发进度.html","group":"研发记录"}],"labs":[{"id":"tracking","title":"只修转头，保留发梢","subtitle":"慢放三路转头，切换两段合成录制，在调音台里亲手改一版。","image":"tracking/cover.png","href":"tracking/index.html","related":"amber"},{"id":"cape","title":"披风急停","subtitle":"追踪衣摆实际画出的尖角，在急停的一小段重做烘焙。","image":"cape/cover.png","href":"cape/index.html"},{"id":"eyes","title":"睁眼时别动到前后帧","subtitle":"第 30 帧改一次闭眼值。回看第 18 帧，找出插值影响。","image":"eyes/cover.png","href":"eyes/index.html","related":"amber"},{"id":"ears","title":"听声后的耳朵","subtitle":"右耳先动，左耳迟两帧。让松鼠多抖一下，双脚仍踩在原地。","image":"ears/cover.png","href":"ears/index.html","related":"listen"},{"id":"parts","title":"猫头鹰的 39 个部件","subtitle":"翻三页分件图，点选原画上的路径，复制对应的局部查询。","image":"parts/cover.png","href":"parts/index.html","related":"star"},{"id":"collar","title":"换上朱红立领","subtitle":"对齐两边分段不同的接缝，一端扣紧，另一端保留松动。","image":"collar/cover.png","href":"collar/index.html","related":"amber"},{"id":"exchange","title":"表情与护腕的资产往返","subtitle":"看两只眼共用一个参数时怎样回编，再切换到金色护腕的网格权重。","image":"exchange/cover.png","href":"exchange/index.html"}],"methods":{"notes":227,"refs":742},"version":"0.2.0"};
const CSS="*{box-sizing:border-box}\n[hidden]{display:none!important}\n:host{--ink:#162e43;--gray:#65798a;--line:#dce5ec;--teal:#08796c;--bg:#f3f6f8;--font:\"Segoe UI\",\"Microsoft YaHei UI\",\"Microsoft YaHei\",sans-serif}\ndialog,#assist,#editor-note{font:14px/1.55 var(--font);color:var(--ink);border:0;margin:0;padding:0;background:var(--bg);letter-spacing:.02px}\ndialog::backdrop{background:#071a2c85;backdrop-filter:blur(3px)}\ndialog:focus{outline:none}\nbutton,input,textarea{font:inherit;color:inherit}\nbutton,a{cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:7px;background:none;border:0;color:inherit;text-decoration:none;padding:0;transition:color .15s,background .15s,box-shadow .15s,border-color .15s}\nbutton:disabled{opacity:.45;cursor:default}\nbutton:focus-visible,a:focus-visible,input:focus-visible,textarea:focus-visible{outline:3px solid #2abcad;outline-offset:3px}\nsvg{display:inline-block;vertical-align:middle;flex-shrink:0}\nh1,h2,h3,p{margin:0}\nh1{font-size:28px;letter-spacing:-.6px}\nh2{font-size:19px;letter-spacing:-.3px}\nh3{font-size:15px}\np{color:#5b6f80;line-height:1.75}\nsmall,.metadata{color:var(--gray);font-size:12px}\nbutton,p,small,code,.row b,.page-title{overflow-wrap:anywhere}\ncode,textarea,pre{font:13px/1.65 Consolas,\"Microsoft YaHei UI\",monospace}\npre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:40vh;overflow:auto}\n#desk{inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;overflow:hidden}\n#desk[open]{display:grid;grid-template-columns:210px minmax(0,1fr)}\n#desk.dragging:after{content:\"松开文件，在 Studio 中打开\";position:absolute;inset:16px;z-index:40;border:3px dashed #3bd5b2;background:#edfffcf7;color:var(--teal);font-size:24px;display:grid;place-items:center;border-radius:15px;pointer-events:none}\n.rail{display:flex;flex-direction:column;background:#12283c;color:#c8d6e4;padding:29px 16px 21px;min-height:0}\n.logo{display:flex;align-items:center;color:white;gap:9px;padding:0 8px 35px;line-height:1.05}\n.logo b{font-size:19px;letter-spacing:-.6px;white-space:nowrap}\n.logo b span{display:block;font-size:13px;color:#a8c3d4;letter-spacing:2.3px;font-weight:500;margin-top:4px;text-transform:uppercase}\n.rail nav{display:flex;flex-direction:column;gap:5px;overflow:auto}\n.rail nav button,.rail-end button{justify-content:flex-start;gap:14px;min-height:44px;padding:0 16px;font-size:14px;border-radius:8px;text-align:left}\n.rail nav button:hover,.rail-end button:hover{background:#213e55;color:white}\n.rail nav button[aria-current=page]{background:#245054;color:#8af0d3;font-weight:600}\n.rail nav button:last-child{margin-top:16px}\n.rail-end{margin-top:auto;padding-top:22px}\n.rail-end button{padding-left:10px;font-size:12px;gap:10px;color:#b9cbd8}\n.rail-end svg{color:#67dcbf}\n.repo-link{color:#b9cbd8;padding:6px 11px;font-size:12px}\n.repo-link:hover{color:#8af0d3}\n.get-studio{color:#375c6e;gap:4px;font-size:13px;white-space:nowrap}\n.get-studio:hover{color:var(--teal)}\n.compact-about{display:none}\n.work{min-width:0;min-height:0;display:grid;grid-template-rows:72px minmax(0,1fr)}\nheader{display:flex;align-items:center;gap:20px;min-width:0;padding:0 clamp(20px,3vw,48px);background:#fff;border-bottom:1px solid var(--line)}\n.query{display:flex;min-width:0;align-items:center;gap:10px;background:#f1f5f8;border-radius:9px;max-width:470px;flex:1;height:39px;padding:0 13px;color:#648096;border:1px solid #e7edf1}\n.query:focus-within{background:white;border-color:#179f8e;box-shadow:0 0 0 3px #15948112}\n.query input{min-width:0;flex:1;border:0;background:none;padding:0;font-size:13px;color:#183249;outline:0}\n.query input::placeholder{color:#697d8e}\nkbd{display:inline-grid;place-items:center;border:1px solid #d7e1ea;background:white;border-radius:4px;width:21px;height:21px;font:12px var(--font)}\n#current{display:flex;align-items:center;gap:10px;margin-left:auto;min-width:0;font-size:13px;white-space:nowrap}\n#current span{max-width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.back-to{white-space:nowrap;gap:8px;font-weight:600;color:var(--teal);padding:7px 13px;border:1px solid #bfdbd8;border-radius:7px}\n.back-to:hover{background:#eef9f6}\n#content{padding:clamp(22px,2.2vw,36px) clamp(20px,3vw,48px) 56px;overflow:auto;min-width:0;scrollbar-gutter:stable}\n#content>*{max-width:1460px;margin-inline:auto}\n.page-title,.section,.film-info,.film-bottom,.pager,.skill-head,.pop-title{display:flex;align-items:center;justify-content:space-between;gap:13px}\n.page-title{margin-bottom:23px}\n.page-title p{margin-top:5px}\n.page-title>button,.page-title>a{flex-shrink:0}\n.section{margin-top:28px;margin-bottom:14px}\n.section h2 span{font-size:12px;color:#5f7a89;border-radius:6px;padding:1px 7px;background:#e6edf2;margin-left:9px}\n.soft,.primary,.mint,.ghost,.icon-button{border:1px solid transparent;padding:8px 14px;font-weight:600;border-radius:7px}\n.soft{background:#fff;border-color:#d6e1e8;color:#294359;font-size:13px}\n.soft:hover,.edit:hover{color:#006d63;border-color:#89beb6;background:#e9f8f4}\n.primary{background:var(--teal);color:white}\n.primary:hover{background:#04665b}\n.textlink{font-size:13px;color:#087568;font-weight:600}\n.textlink:hover,.list a:hover,.film a:hover,.lab h3 a:hover{color:#00907b;text-decoration:underline}\n.icon-button{padding:6px;color:#486276}\n.icon-button:hover{background:#ddebf0}\n.row,.shortcuts,.chips,.skill-actions,.start-row,.start-links{display:flex;flex-wrap:wrap;gap:10px;align-items:center}\n.chips{margin-bottom:19px;gap:6px}\n.chips button{color:#546d7f;border-radius:7px;padding:6px 13px;border:1px solid transparent;font-size:13px}\n.chips button:hover{background:#e8eef1}\n.chips button.on{color:#08766b;background:#e0f4ee;border-color:#c1e6df;font-weight:700}\n.tip{font-size:13px}\n.empty{padding:60px 16px;display:flex;gap:14px;align-items:center;justify-content:center;flex-direction:column;color:#62798c}\n#detail{position:fixed;margin:auto;inset:0;width:min(570px,95vw);max-height:90dvh;max-width:96vw;border-radius:17px;overflow:auto;background:white;box-shadow:0 15px 80px #09233a33}\n#detail.cinema{width:min(920px,94vw)}\n.pop-title{position:sticky;top:0;background:white;padding:17px 22px;border-bottom:1px solid #e6ecf0;z-index:1}\n.pop-title h2{font-size:18px}\n.pop-content{padding:20px 24px 25px}\n.pop-content .row,.pop-content p{margin:11px 0}\n.pop-content .row:first-child,.pop-content p:first-child{margin-top:0}\n.pop-content .row:last-child{margin-bottom:0}\n.pop-content h3{margin:21px 0 8px;font-size:14px}\n.pop-content .jump{display:flex;justify-content:flex-start;padding:5px 0;color:var(--teal)}\n.command{display:flex;align-items:center;gap:10px;padding:12px 11px 12px 16px;background:#edf3f7;border-radius:8px}\n.command code{flex:1;white-space:pre-wrap;min-width:0}\n.pop-content video,.project-cover{display:block;width:100%;object-fit:contain;max-height:57vh;background:#102233;border-radius:10px}\n.project-cover{height:245px}\n.cinema .row>div{flex:1;min-width:215px}\n.cinema .row p{font-size:13px;margin:2px 0}\n#notice,#editor-note,#running{position:fixed;z-index:99999;bottom:26px;left:50%;transform:translateX(-50%);border:1px solid #386072;border-radius:9px;padding:10px 18px;box-shadow:0 5px 26px #0d253348;background:#183349;color:white;font:13px var(--font)}\n#running i{display:inline-block;margin-right:9px;width:11px;height:11px;border-radius:50%;background:#7de3cc}\n#popNote{font-size:12px;padding:7px 22px;background:#e0fbf4;color:var(--teal);text-align:center}\n#assist{position:fixed;z-index:80;top:65px;right:14px;max-height:calc(100dvh - 84px);overflow:auto;background:white;width:min(344px,94vw);border:1px solid #cdd9e3;box-shadow:0 7px 28px #0f2c4424;border-radius:13px}\n#assist .pop-title{padding:10px 14px}\n#assist h2{font-size:15px;color:#0a746d;display:flex;align-items:center;gap:8px}\n.ai-body{padding:13px 15px;display:grid;gap:10px;font-size:13px;grid-template-columns:minmax(0,1fr)}\n.ai-body label{font-weight:600}\n#assist input,textarea{min-width:0;flex:1;width:100%;border:1px solid #c5d4dc;border-radius:7px;background:#f6f9fb;padding:8px}\ntextarea{resize:vertical;min-height:112px;height:18vh}\n.ai-body .row{gap:8px}\n.ai-body output{white-space:pre-wrap;overflow-wrap:anywhere;background:#edf5f4;padding:10px;border-radius:7px;font-size:12px;max-height:150px;overflow:auto}\n\n#panel{margin:auto;width:100vw;height:100dvh;max-width:none;max-height:none;overflow:hidden}\n#panel[open]{display:grid;grid-template-rows:auto minmax(0,1fr)}\n.panel-bar{display:flex;align-items:center;gap:16px;padding:8px 18px;min-height:52px;background:#12283c;color:white}\n.panel-bar b{font-size:14px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;min-width:0;margin-right:auto}\n.panel-bar button{padding:6px 10px;font-size:13px;white-space:nowrap}\n.panel-bar .exit-panel{color:#87edda}.exit-panel svg{transform:rotate(180deg)}\n.panel-bar .icon-button{color:#c9e5ee}.panel-bar .icon-button:hover{background:#2c4d65}\n#panel iframe{border:0;width:100%;height:100%}\n@media(max-width:600px){.panel-bar{padding:6px 8px;gap:3px}.panel-bar button{padding:6px;font-size:12px}}\n\n#editor-note.loading{display:grid;place-items:center;gap:12px;inset:0;transform:none;background:#12293c;color:#cbdfeb;border:0;border-radius:0;align-content:center}\n#editor-note.loading strong{color:#fff;font-size:22px}\n#editor-note.loading progress{width:min(220px,80vw);height:5px;accent-color:#65e5c9}\n\n.hero{position:relative;min-height:278px;border-radius:17px;overflow:hidden;color:white;isolation:isolate;display:flex;align-items:center;background:radial-gradient(ellipse 60% 115% at 18% 108%,#1c4654,transparent),var(--hero)}\n.hero-art{position:absolute;inset:0 0 0 auto;width:51%;overflow:hidden;gap:0;background:linear-gradient(90deg,transparent,var(--hero) 19%)}\n.hero-art img,.hero-art video{width:100%;height:100%;object-fit:contain;object-position:center;mask-image:linear-gradient(90deg,transparent,#000 18%,#000 97%,transparent)}\n.hero-art video{position:absolute;inset:0;opacity:0;transition:opacity .2s}\n.hero-art video.on{opacity:1}\n.hero:before{content:\"\";position:absolute;inset:0;z-index:-2;background:radial-gradient(ellipse at 6% -10%,#1a3750,transparent 62%)}\n.hero-body{position:relative;pointer-events:none;padding:31px clamp(26px,3.25vw,56px) 30px;max-width:62%}\n.eyebrow{font-size:11px;font-weight:600;letter-spacing:2.1px;color:#9edfd6;display:flex;gap:9px;align-items:center}\n.eyebrow i{display:inline-block;width:22px;height:2px;background:#6ce0c9}\n.hero h1{font-size:clamp(30px,3.2vw,47px);font-weight:700;line-height:1.24;letter-spacing:.5px;margin:12px 0 6px}\n.hero p{color:#cfdee6;font-size:14px}\n.start-row{margin-top:23px}\n.start-links{margin-top:18px;gap:18px}\n.start-links button,.start-links a{color:#cae3e8;font-size:13px;gap:4px}\n.start-links button:hover,.start-links a:hover{color:#76efdf}\n.start-row button{padding:10px 19px;min-height:42px}\n.mint{background:#70e0c8;color:#103642}\n.mint:hover{background:#9cf2dc}\n.ghost{border-color:#9ab5c366;background:#ffffff0a;color:white}\n.ghost:hover{background:#ffffff20}\n.watch-hero{display:inline-flex;align-items:center;white-space:nowrap;color:white;position:absolute;z-index:1;left:0;bottom:16px;padding:8px 13px;gap:9px;font-size:13px;background:#0a1c31bd;backdrop-filter:blur(12px);border:1px solid #c5e2ee38;border-radius:999px}\n.watch-hero svg,.image-play svg{fill:currentColor}\n.hero-art:hover .watch-hero{background:#0f314d}\ntime{color:#bbcad6;font-size:12px}\n.quick,.films,.tool-grid,.skill-grid{display:grid;gap:17px;grid-template-columns:repeat(4,minmax(0,1fr))}\n.quick{margin-top:20px;gap:14px}\n.film,.quick-card,.tool-card,.skill,.list{background:white;border:1px solid #dce5ec;border-radius:13px;box-shadow:0 2px 5px #0c2a4404;min-width:0}\n.quick-card{gap:12px;justify-content:flex-start;text-align:left;min-height:83px;padding:15px 16px}\n.quick-card>svg{margin-left:auto;color:#8096a8}\n.quick-card span{display:flex;flex-direction:column;min-width:0;gap:3px}\n.quick-card span b{font-size:15px}\n.quick-card span small{white-space:nowrap}\n.quick-card i,.tool-card i{display:grid;place-items:center;background:#e0f6ee;color:#057c6d;border-radius:11px;flex-shrink:0;width:41px;height:41px}\n.q1 i{background:#f1ecff;color:#7655b9}.q2 i{background:#e5f0ff;color:#3d70b7}.q3 i{background:#fef0e1;color:#c06516}\n.quick-card:hover,.film:hover,.tool-card:hover,.skill:hover{border-color:#a9c8ce;box-shadow:0 4px 14px #203d5410}\n.film{overflow:hidden;display:flex;flex-direction:column;position:relative}\n.thumb{aspect-ratio:1.56;position:relative;overflow:hidden;display:grid;place-items:center;background:#162b40;width:100%;container-type:inline-size}\n.thumb img,.thumb a:not(.image-play){width:100%;height:100%;position:absolute;inset:0;display:block;object-fit:cover;object-position:50% 42%}\n.study .thumb,.lab .thumb{background:#edf3f7}\n.study .thumb img,.lab .thumb img{object-fit:contain}\n.film-info{padding:14px 15px 0;align-items:flex-start;gap:6px}\n.film-info h3{line-height:1.4;font-size:15px}\n.film-info small{display:block;margin-top:4px;font-size:12px;font-variant-numeric:tabular-nums}\n.film>p{padding:9px 15px 16px;font-size:13px}\n.film-bottom{margin-top:auto;border-top:1px solid #edf1f5;padding:10px 15px;font-size:12px;color:#577084}\n.film-bottom .textlink{font-size:12px}\n.compact .film-bottom,.compact .film>p{display:none}\n.compact .film-info{padding-bottom:15px}\n.film .edit{flex-shrink:0;color:#057968;padding:5px 8px;border-radius:6px;font-size:13px;background:#edf7f4;gap:4px;align-self:center}\n.badge{position:absolute;top:12px;left:12px;padding:3px 9px;font-size:11px;color:white;border-radius:5px;background:#102439b8;backdrop-filter:blur(10px);pointer-events:none}\n.bookmark,.image-play{height:28px;width:28px;position:absolute;top:10px;right:10px;background:#11293b70;color:white;border-radius:50%;backdrop-filter:blur(8px)}\n.bookmark:hover,.image-play:hover{color:white;background:#0b293fce}\n.image-play{width:36px;height:36px;left:12px;top:auto;bottom:12px;border:1px solid #ffffff82}\na.image-play svg{fill:none}\n.picked svg{fill:#ffd07b;stroke:#875417}\n.product{display:block;text-align:left}\n.product h3{padding:12px 15px 0}\n.tool-grid{grid-template-columns:repeat(auto-fill,minmax(264px,1fr));gap:13px}\n.tool-card{position:relative;overflow:hidden;display:flex}\n.open-card{width:100%;align-items:flex-start;justify-content:flex-start;padding:19px 38px 17px 16px;gap:12px;text-align:left}\n.open-card b{font-size:15px}\n.open-card p,.skill p{font-size:13px;margin-top:5px}\n.tool-card .bookmark,.skill .bookmark{color:#78909f;background:transparent;backdrop-filter:none}\n.tool-card .bookmark:hover,.skill .bookmark:hover{color:#824900;background:#fff4ce}\n.open-card i{width:33px;height:33px;border-radius:8px}\n.skill-grid{grid-template-columns:repeat(auto-fill,minmax(310px,1fr))}\n.skill{display:flex;flex-direction:column;position:relative;padding:19px}\n.skill-head{justify-content:flex-start;gap:14px}\n.skill h3{font-size:16px}\n.skill code{color:#567080;font-size:12px}\n.skill-head i{width:64px;height:63px;display:grid;place-items:center;border-radius:10px;background:#edf4f8;overflow:hidden;flex-shrink:0}\n.skill-head .studio{background:#16334b}.skill-head .studio img{width:42px;height:42px}\n.skill-head img{width:64px;height:63px;object-fit:contain}\n.skill-head .owl{object-fit:cover}\n.skill p{margin:14px 0 17px}\n.skill-actions{justify-content:space-between;margin-top:auto;gap:8px}\n.skill-actions .soft{font-size:12px;gap:6px}\n.list{overflow:hidden}\n.doc,.method{display:flex;justify-content:flex-start;text-align:left;gap:16px;width:100%;padding:16px 19px}\n.doc+.doc,.method+.method{border-top:1px solid var(--line)}\n.doc:hover{background:#f4fafb}\n.doc span{display:flex;flex-direction:column;min-width:0;overflow-wrap:anywhere}\n.doc label{margin-left:auto;font-size:12px;white-space:nowrap;color:var(--gray)}\n.doc small{margin-top:3px}\n.doc>svg{color:#658797}\n.method code{font-size:12px;color:#637d91}\n.method p{font-size:13px;white-space:pre-line;margin:5px 0}\n.method a{color:var(--teal);text-align:left}\n.pager{justify-content:flex-end;margin-block:12px;color:var(--gray);font-size:13px}\n.pager button{padding:5px 12px}\n.method .note-source{margin-left:9px;color:#9b5316}\n.method small,.method p{overflow-wrap:anywhere}\n.rail nav button:focus-visible{outline:2px solid #6bcfc7;outline-offset:-2px}\n\n@media(min-width:1670px){\n #desk[open]{grid-template-columns:242px minmax(0,1fr)}\n #content{padding-top:40px}.hero{min-height:320px}\n .quick-card{min-height:96px}\n .quick-card span b{font-size:16px}\n .skill-grid{grid-template-columns:repeat(4,minmax(0,1fr))}\n}\n@media(max-width:1300px){\n #desk[open]{grid-template-columns:188px minmax(0,1fr)}\n .rail{padding:25px 12px}.logo{padding-inline:4px}.logo b{font-size:18px}\n .quick,.films{gap:13px}\n header{padding-inline:26px}\n #content{padding:23px 24px 40px}\n .quick-card{padding:13px;gap:10px}.quick-card>svg{display:none}\n .quick-card span b{font-size:14px}.quick-card span small{font-size:11px}\n .quick-card i{width:35px;height:35px;border-radius:9px}\n .film-info{padding:12px 12px 0}.film-info h3{font-size:14px}\n .compact .film-info{padding-bottom:12px}\n}\n@media(max-width:1110px){\n #desk[open]{grid-template-columns:85px minmax(0,1fr)}\n .rail{padding:19px 5px 13px}.rail nav button,.rail-end button{flex-direction:column;justify-content:center;gap:4px;min-height:60px;padding:0;font-size:12px}\n .rail nav button:last-child{margin-top:1px}\n .logo{padding:0 0 24px;justify-content:center}.logo b{display:none}\n .rail-end{padding:0;text-align:center}.repo-link{font-size:11px;padding:5px 0}.rail-end button{width:100%}.rail-end button span{font-size:10px}\n .thumb{aspect-ratio:1.4}.hero-body{padding-inline:30px}\n .skill-grid{grid-template-columns:repeat(2,minmax(0,1fr))}\n}\n@media(max-width:920px){\n .quick,.films{grid-template-columns:repeat(2,minmax(0,1fr))}\n .quick-card{min-height:65px}.quick-card>svg{display:block}\n .quick-card small{display:none}\n .hero-body{padding:24px;max-width:66%}.hero h1{font-size:31px}\n .hero p{font-size:13px}\n .start-links{gap:12px}.start-links a,.start-links button{font-size:12px}\n .start-row button{padding:9px 13px;font-size:13px}\n .hero{min-height:242px}\n .thumb{aspect-ratio:1.74}\n #current small{display:none}\n .query{max-width:345px}\n .work{grid-template-rows:61px minmax(0,1fr)}\n #current span{max-width:110px}\n .skill{padding:15px}.skill-head i{width:48px;height:54px}\n .skill-head img{width:48px;height:54px}\n .skill h3{font-size:14px}\n .skill-head{gap:10px}\n .skill code{font-size:11px}\n .skill .bookmark{top:5px;right:5px}\n}\n@media(max-width:740px){\n #desk[open]{display:flex;flex-direction:column}\n .rail{display:flex;flex-direction:row;align-items:center;padding:0 8px;min-height:62px;flex-shrink:0}\n .logo{padding:0 11px 0 5px}.logo img{width:28px}\n .rail nav{flex-direction:row;align-items:center;flex:1;gap:2px}\n .rail nav button{flex:1;white-space:nowrap;min-height:50px;padding:4px;font-size:11px;gap:3px}\n .rail-end{display:none}\n .compact-about{display:flex;justify-content:space-between;margin-top:18px}\n .work{flex:1;grid-template-rows:56px minmax(0,1fr)}\n header{gap:10px;padding-inline:16px}\n #content{padding:16px 16px 39px;scrollbar-gutter:auto}\n .query{max-width:none;min-width:0;height:36px}\n .query input{font-size:12px}.query kbd{display:none}\n #current{display:none}\n .back-to{font-size:12px;padding:7px;gap:5px}\n .hero{min-height:208px}\n .hero-body{padding:20px;max-width:70%}\n .hero p{display:none}.hero h1{font-size:28px;margin-top:9px}\n .start-row{margin-top:16px}.start-links{margin-top:12px}\n .start-links button:last-child{display:none}\n .watch-hero{padding:6px 10px;font-size:12px}\n .watch-hero time{display:none}\n .section{margin-top:22px}.section h2{font-size:17px}\n .skill-grid{grid-template-columns:repeat(auto-fill,minmax(255px,1fr))}\n .page-title{flex-wrap:wrap;gap:12px}.page-title h1{font-size:23px}.page-title p{font-size:13px}\n .method{display:block}.method div{margin-top:6px}\n #assist{top:58px;right:3vw}.doc{gap:9px;padding:12px}.doc label{display:none}\n .doc>svg:last-child{margin-left:auto}\n}\n@media(max-width:535px){\n .rail{padding:4px;min-height:58px}.logo{display:none}\n .rail nav{gap:1px}\n .rail nav button{white-space:normal;font-size:10px;line-height:1.2;padding:3px 1px;text-align:center}\n .rail nav button span{word-break:keep-all}\n .rail nav button svg{width:16px}\n #content{padding:12px 12px 36px}\n header{padding-inline:12px}\n .query{padding-inline:10px;gap:6px}\n .get-studio span,.back-to span{display:none}\n .hero{border-radius:12px;min-height:200px}\n .hero-body{padding:17px 0 17px 16px;max-width:68%}\n .hero h1{font-size:24px}\n .eyebrow{font-size:9px;letter-spacing:1px}.eyebrow i{width:12px}\n .start-row{gap:6px;margin-top:14px;align-items:flex-start;flex-direction:column}\n .start-row button{padding:6px 12px;font-size:12px;min-height:31px}\n .start-row button svg{width:15px}\n .start-links{gap:12px}.start-links a,.start-links button{font-size:11px}\n .watch-hero{font-size:11px;gap:4px}\n .watch-hero svg{width:13px}\n .quick{margin-top:12px;gap:9px}\n .quick-card{padding:10px;min-height:57px;gap:8px;border-radius:10px}\n .quick-card span b{font-size:13px}\n .quick-card>svg{display:none}.quick-card i{width:32px;height:32px}\n .films{gap:10px}\n .thumb{aspect-ratio:1.12}\n .film-info{display:block;padding:10px 11px 0}.film-info h3{font-size:13px}\n .film .edit{margin-top:7px;width:100%;font-size:12px}\n .film small,.film-bottom,.film-bottom .textlink{font-size:11px}\n .film>p{font-size:12px;padding:7px 11px}\n .film-bottom{gap:4px;flex-wrap:wrap;padding:9px}\n .badge{font-size:10px;top:8px;left:8px}\n .film .bookmark{top:6px;right:6px}\n .image-play{left:8px;bottom:8px;width:31px;height:31px}\n .chips{gap:3px}.chips button{padding:5px 8px;font-size:12px}\n .lab-cards{grid-template-columns:1fr}.lab .thumb{aspect-ratio:1.75}.lab .film-info>svg{display:none}\n .pop-content{padding:14px 17px 21px}.pop-title{padding:12px 17px}.pop-content .row{gap:8px}\n}\n@media(max-width:370px){\n .rail nav button{font-size:9px}\n .start-links{gap:8px}.start-links svg{display:none}\n .quick-card{gap:6px;padding:9px}.quick-card span b{font-size:12px}\n .film-info h3{font-size:12px}\n .film-bottom{display:grid;justify-content:flex-start;justify-items:start}\n .film-bottom a{margin-top:3px}\n .soft,.primary{padding:7px 9px}\n}\n@media(min-width:601px) and (max-width:859px){.watch-hero{padding:7px 10px}.watch-hero time{display:none}}\n\n.hero-art:focus-visible{outline-offset:-4px}\n.hero-body button{pointer-events:auto}\n#spotlight .section{justify-content:flex-start;gap:22px;flex-wrap:wrap;margin-top:23px}\n#spotlight .chips{margin:0;gap:2px}\n#spotlight .textlink{margin-left:auto}\n.film-tabs span{font-size:11px;opacity:.85;font-variant-numeric:tabular-nums}\n.reel .thumb{aspect-ratio:16/9;background:#16273a}\n.still{position:absolute;inset:0;width:100%;height:100%;overflow:hidden}\n.still:focus-visible{outline-offset:-3px}\n.still:not(.crop) img:not(.backdrop){object-fit:contain;object-position:center}\n.still img.backdrop{filter:blur(14px) brightness(.74);transform:scale(1.3)}\n.still i,.still time{position:absolute;display:grid;place-items:center;color:white;bottom:9px;background:#08192bc7;border-radius:6px}\n.still i{left:10px;width:27px;height:27px;border-radius:50%;border:1px solid #ffffff7a}\n.still svg{fill:currentColor}\n.still time{right:10px;font-size:11px;font-weight:550;padding:3px 7px;font-variant-numeric:tabular-nums}\n.still:hover i,.still:focus-visible i{background:#0c7a70}\n.reel .film-info{flex:1;flex-direction:column;gap:7px;align-items:stretch;padding:12px 14px 14px}\n.reel h3 button{text-align:left;font-weight:650;line-height:1.5}\n.reel h3 button:hover{color:var(--teal)}\n.reel small{margin:0;display:flex;gap:6px;justify-content:space-between;flex-wrap:wrap}\n.reel small span{color:#678097;white-space:nowrap;font-variant-numeric:tabular-nums}\n.playback{border-top:1px solid #edf1f5;padding-top:13px}\n.playback select{font:inherit;font-size:13px;color:#355165;background:white;border:1px solid #dce5ec;border-radius:7px;padding:7px 8px;cursor:pointer}\n.playback [data-op=replay]{margin-left:auto}\n@media(max-width:1110px){\n .watch-hero{left:auto;right:14px;bottom:12px}\n .rail nav{min-height:0}\n}\n@media(max-width:740px){\n .hero-art{width:52%}\n #spotlight .section{gap:8px}\n .rail nav button{padding-inline:1px}\n .rail nav button span{line-height:1.2}\n .playback [data-op=replay]{margin-left:0}\n .reel small span{display:none}\n}\n@media(max-width:535px){\n .hero-art{width:60%}\n .hero-art img,.hero-art video{mask-image:linear-gradient(90deg,transparent,#000 14%)}\n .watch-hero{bottom:8px;right:8px;padding:5px 9px}\n #spotlight .chips{width:100%;order:3}\n .reel .film-info{padding:9px 10px 11px;gap:4px}\n .still i{width:21px;height:21px;left:6px;bottom:6px}\n .still time{right:6px;bottom:6px;padding:2px 6px}\n .film-tabs{gap:3px}\n .film-tabs button{gap:3px;padding:4px 5px}\n .film-tabs span{display:none}\n}\n@media(max-width:390px){\n .rail nav button span{word-break:break-all;max-width:2.2em}\n .watch-hero{font-size:10px}\n .hero-body{padding-inline-start:12px}\n}\n";
const art={
 showcase:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M10 8l6 4-6 4Z',
 home:'M3 10 12 3l9 7v10H3ZM9 20v-7h6v7',
 tools:'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 17h6 M17 14v6',
 skills:'M12 2 14.5 9.5 22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z M18.5 2v4 M16.5 4h4',
 library:'M3 5h18v14H3z M3 9h18 M3 15h18 M8 5 6 9 M14 5l-2 4 M20 5l-2 4',
 labs:'M8 3h8 M10 3v6l-6 10a1.5 1.5 0 0 0 1.5 2h13a1.5 1.5 0 0 0 1.5-2L14 9V3 M7 14h10',
 guide:'M3 5q4.5-2 9 1 4.5-3 9-1v15q-4.5-2-9 1-4.5-3-9-1ZM12 6v15',
 star:'m12 3 2.72 5.72L21 9.6l-4.53 4.46L17.55 21 12 17.75 6.45 21l1.08-6.94L3 9.6l6.28-.88Z',
 search:'M17 10.5A6.5 6.5 0 1 1 4 10.5a6.5 6.5 0 1 1 13 0M15.5 15.5 21 21',
 eye:'M2 12q10-16 20 0-10 16-20 0 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 arrow:'M4 12h16m-6-6 6 6-6 6',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 leave:'M14 4h6v6M20 4l-9 9M10 5H4v15h15v-6',
 plus:'M12 5v14M5 12h14',
 folder:'M3 19V5h6l2 2h9v3 M3 19l2-8h17l-2 8Z',
 play:'M7 4v16l13-8Z',
 pause:'M8 5v14M16 5v14',
 close:'m6 6 12 12M18 6 6 18',
 copy:'M9 8h12v13H9z M15 8V3H3v12h6',
 check:'m4 12 5 5L20 6',
 download:'M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5',
 editor:'M5 3H3v4M19 3h2v4M3 17v4h4M21 17v4h-4 M7 7h10v10H7z',
 wand:'m3 18 12-12 3 3L6 21z M11 10l3 3M6 3v5M3.5 5.5h5M19 13v6m-3-3h6',
 layers:'m2 8 10-5 10 5-10 5Z M2 12l10 5 10-5 M2 16l10 5 10-5',
 edit:'M4 20l4-1L21 6l-3-3L5 16z M15 6l3 3 M12 20h9',
 chevron:'m9 6 6 6-6 6',
 mic:'M8 6a4 4 0 1 1 8 0v5a4 4 0 0 1-8 0ZM5 10v1a7 7 0 0 0 14 0v-1M12 18v3',
 screen:'M3 4h18v13H3ZM8 21h8M12 17v4',
 history:'M3 11a9 9 0 1 1 2 7 M3 5v6h6 M12 7v5l4 2',
 code:'m8 7-5 5 5 5 M16 7l5 5-5 5 M14 3l-4 18',
 disk:'M3 3h15l3 3v15H3zM7 3v6h9V3M8 21v-8h8v8',
};
function icon(id,size=18){
 return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${art[id]||art.tools}"/></svg>`;
}
function logo(){
 return '<img src="Desk/mark.svg" width="38" height="38" alt="">';
}

const nav={home:'开始',showcase:'作品展示',tools:'制作工具',skills:'技能库',library:'示例工程',labs:'专项练习',guide:'制作手册',star:'我的收藏'};
const $id=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const byId=(rows,id)=>rows.find(row=>row.id===id);
const desktop=typeof window.workshop==='function';
const online=!desktop&&['https:','http:'].includes(location.protocol);
const repository='https://github.com/YYY-ZSJ/svg-live2d';
const release=repository+'/releases/tag/v'+encodeURIComponent(DB.version);
const edition='v'+esc(DB.version)+' · '+(desktop?'桌面版':'网页版');
const host=document.createElement('div');
host.id='studio-workspace';
const root=host.attachShadow({mode:'open'});
const find=s=>root.querySelector(s);
function prefs(){
 try{
  const saved=JSON.parse(localStorage.getItem('studio.workbench.1'));
  if(Array.isArray(saved?.stars)&&Array.isArray(saved?.recent))return saved;
 }catch{}
 return {stars:[],recent:[]};
}
const state={tab:'home',filter:'全部',...prefs(),query:'',busy:false,base:'',page:1};
let desk,content,search,modal,timer,methods;
function remember(){
 const {stars,recent}=state;
 try{localStorage.setItem('studio.workbench.1',JSON.stringify({stars,recent}));}catch{}
}
function recent(id){
 state.recent=[id,...state.recent.filter(key=>key!==id)].slice(0,4);
 remember();
}
function toast(message){
 const box=desk.open?find('#notice'):find('#editor-note');
 box.textContent=message;box.hidden=false;
 clearTimeout(timer);timer=setTimeout(()=>{box.hidden=true;},3400);
}
function action(kind,value,label,style='',hint=''){
 return `<button type="button" class="${style}" data-op="${kind}" data-key="${esc(value)}"${hint?` aria-label="${esc(hint)}" title="${esc(hint)}"`:''}>${label}</button>`;
}
function route(tab,label,style=''){
 return action('tab',tab,label,style);
}
function link(href,label,style=''){
 return `<a class="${style}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
}
function star(id,title){
 const active=state.stars.includes(id);
 return action('star',id,icon('star',17),'bookmark'+(active?' picked':''),(active?'取消收藏':'收藏')+' · '+title);
}
function keyword(word,text){
 if(text.includes(word))return true;
 if(!/^[\u3400-\u9fff]{4,48}$/.test(word))return false;
 const phrase=word.replace(/如何|怎么|之后|的时候|[时后的与和被]/g,'');
 const pos=[0];
 for(let end=2;end<=phrase.length;end++){
  if(pos.some(i=>end-i>=2&&text.includes(phrase.slice(i,end))))pos.push(end);
 }
 return !!phrase&&pos.includes(phrase.length);
}
function matches(row){
 const value=Object.values(row).join(' ').toLowerCase();
 return state.query.toLowerCase().trim().split(/\s+/).every(k=>keyword(k,value));
}
function section(title,more='',info=''){
 return `<div class="section"><h2>${esc(title)}${info?`<span>${esc(info)}</span>`:''}</h2>${more}</div>`;
}
function chips(values){
 return `<div class="chips">${values.map(v=>action('filter',v,esc(v),v===state.filter?'on':'')).join('')}</div>`;
}
function fallback(text='没有匹配项。试试更短的关键词。'){
 return `<div class="empty">${icon('search',23)}<span>${esc(text)}</span>${state.query? action('clear','','清空搜索','soft'):''}</div>`;
}
function grid(rows,draw,type='cards'){
 return rows.length?`<div class="${type}">${rows.map(draw).join('')}</div>`:fallback();
}
function head(title,subtitle,extra=''){
 return `<div class="page-title"><div><h1>${title}</h1><p>${subtitle}</p></div>${extra}</div>`;
}
function popup(title,body,kind=''){
 if(modal.open){stopFilm();modal.close();}
 modal.className=kind;
 modal.innerHTML=`<div class="pop-title"><h2>${esc(title)}</h2>${action('dismiss','',icon('close',20),'icon-button','关闭')}</div><div class="pop-content">${body}</div><div id="popNote" role="status" hidden></div>`;
 modal.showModal();
}
function pageFile(file){
 return new Promise((resolve,reject)=>{
  const tag=document.createElement('script');
  tag.src='Desk/'+file+'.js';
  tag.onload=()=>{const data=tag.payload;tag.remove();data?resolve(data):reject(new Error('数据包内容不完整'));};
  tag.onerror=()=>{tag.remove();reject(new Error('缺少配套文件，请完整解压后重试'));};
  document.head.append(tag);
 });
}
async function copy(text){
 try{await navigator.clipboard.writeText(text);}
 catch{
  const box=document.createElement('textarea');
  (modal.open?modal:desk).append(box);box.value=text;box.select();
  const ok=document.execCommand('copy');box.remove();
  if(!ok){popup('复制文本',`<textarea readonly>${esc(text)}</textarea>`);find('#detail textarea').select();return;}
 }
 if(modal.open){const msg=find('#popNote');msg.textContent='已复制';msg.hidden=false;}
 else toast('已复制');
}
function projectFrame(){
 if(!window.studio?.ai)return '<span>'+(bootError?'画布未加载':'正在加载画布…')+'</span>';
 const info=window.studio.ai.info();
 const w=Math.round(info.view[2]),h=Math.round(info.view[3]);
 return `<span>${esc(info.title)}</span><small>${w} × ${h}</small>`;
}
function currentButton(){
 return action('canvas','',icon('editor')+'<span>进入画布</span>','back-to','转到当前工程');
}
function shell(){
 return `<aside class="rail">
   <div class="logo">${logo()}<b>SVG Live2D<span>Studio</span></b></div>
   <nav>${Object.entries(nav).map(([id,label])=>route(id,icon(id,19)+`<span>${label}</span>`)).join('')}</nav>
   <div class="rail-end">
    ${action('about','',icon('screen',17)+`<span>${edition}</span>`,'version','SVG Live2D Studio '+edition)}
    ${online?link(repository,'GitHub '+icon('leave',14),'repo-link'):''}
   </div>
  </aside>
  <div class="work">
   <header><label class="query">${icon('search')}<input type="search" id="query" placeholder="搜索作品、工具或技能" aria-label="搜索 Studio" autocomplete="off"><kbd>/</kbd></label>
    <div id="current"></div>
    ${online?link(release,icon('download',16)+'下载<span> Studio</span>','get-studio'):''}
    ${currentButton()}</header>
   <main id="content"></main>
   <div id="running" role="status" hidden></div>
   <div id="notice" role="status" hidden></div>
  </div>`;
}

// 离线页已有编辑器和 import map。静态站点则先展示作品和工具，再按原始字节还原模块。
const enginePath=document.currentScript?.dataset.engine;
let bootError='';
function jsSource(bytes){
 return 'data:text/javascript;base64,'+btoa(bytes);
}
async function loadEngine(){
 const response=await fetch(enginePath);
 if(!response.ok)throw Error('HTTP '+response.status);
 const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
 const {psd,modules}=await new Response(stream).json();
 const map=document.createElement('script');
 map.type='importmap';
 const imports=Object.fromEntries(Object.entries(modules).map(([name,bytes])=>[name,jsSource(bytes)]));
 map.textContent=JSON.stringify({imports});
 document.head.append(map);
 await new Promise((resolve,reject)=>{
  const decoder=document.createElement('script');
  decoder.id='psd-decoder';
  decoder.src=jsSource(psd);
  decoder.onload=resolve;
  decoder.onerror=()=>reject(Error('PSD 解码器载入失败'));
  document.head.append(decoder);
 });
 await import('studio/ui.mjs');
 if(!window.studio?.ai)throw Error('没有可用的画布');
}
function requireEditor(){
 if(window.studio?.ai)return true;
 toast(bootError||'正在加载画布，完成后即可编辑。作品和手册可以先看。');
 return false;
}

async function startEditor(route){
 const loader=find('#editor-note');
 if(!desk.open){
  loader.classList.add('loading');
  loader.innerHTML=logo()+'<strong>SVG Live2D Studio</strong><progress aria-label="正在加载编辑器"></progress>正在加载编辑器…';
  loader.hidden=false;
 }
 try{
  await loadEngine();
  if(desk.open)studio.pause();
 }catch(error){
  bootError='画布未加载，请刷新重试或下载离线网页版。';
  console.error('Studio',error);
  if(!desk.open){
   showDesk();
   history.replaceState(null,'','#'+route);
  }
  toast(bootError);
 }finally{
  loader.hidden=true;
  loader.classList.remove('loading');
  find('#current').innerHTML=projectFrame();
 }
 return !bootError;
}

const examples=DB.projects.filter(p=>p.video).map(p=>({...p,group:'Studio 示例',variant:p.kind==='scene'?'分场剪辑':'角色动画',preset:true}));
const films=[...DB.films,...examples];
const featured=films[0];
const filmRoutes={'showcase/summon':'召唤动画','showcase/puppet':'木偶动画','showcase/examples':'Studio 示例'};
const filmGroups=Object.values(filmRoutes).filter(group=>films.some(p=>p.group===group));
const filmRoute=group=>Object.keys(filmRoutes).find(key=>filmRoutes[key]===group)||'showcase';
const duration=row=>Number(row.seconds.toFixed(1))+' s';

function filmCard(row){
 const saved=(row.preset?'p:':'v:')+row.id;
 const title=row.title+' · '+row.variant;
 const position=row.focus!=null?` style="object-position:50% ${row.focus}%"`:'';
 const background=!position&&row.width/row.height<1.74?`<img loading="lazy" class="backdrop" src="${esc(row.image)}" alt="">`:'';
 const image=`${background}<img loading="lazy" src="${esc(row.image)}" alt=""${position}>
  <i>${icon('play',15)}</i><time>${duration(row)}</time>`;
 return `<article class="film reel" data-film="${esc(row.id)}">
   <div class="thumb">${action('watch',row.id,image,'still'+(position?' crop':''),'播放 '+title)}
    ${star(saved,title)}</div>
   <div class="film-info"><h3>${action('watch',row.id,esc(row.title))}</h3>
   <small>${esc(row.variant)}<span>${Math.round(row.fps)} fps</span></small></div></article>`;
}
function spotlight(filter='精选'){
 const all=filter==='精选';
 const list=films.filter(p=>p!==featured&&(all||p.group===filter)).slice(0,4);
 const filters=['精选',...filmGroups.filter(g=>g!=='Studio 示例')];
 const tabs=filters.map(f=>action('spotlight',f,esc(f),f===filter?'on':'')).join('');
 const more=action('browse',all?'全部':filter,(all?'全部作品':'查看更多')+icon('arrow',16),'textlink');
 return `<div class="section"><h2>作品展示</h2><div class="chips">${tabs}</div>${more}</div>`+
  grid(list.length?list:[featured],filmCard,'films reels');
}
function changeSpotlight(filter){
 find('#spotlight').innerHTML=spotlight(filter);
 find('#spotlight .on').focus({preventScroll:true});
}
function showcase(){
 const list=films.filter(p=>(state.filter==='全部'||p.group===state.filter)&&matches(p));
 const tabs=['全部',...filmGroups].map(f=>{
  const count=films.filter(p=>f==='全部'||p.group===f).length;
  return action('film-filter',f,esc(f)+`<span>${count}</span>`,f===state.filter?'on':'');
 }).join('');
 const playAll=list.length>1?action('playlist',list[0].id,icon('play',16)+'顺序播放','primary'):'';
 return head('作品展示','点击封面播放原片。可按角色、动作或版本搜索。',playAll)+
  `<div class="chips film-tabs">${tabs}</div>`+grid(list,filmCard,'films reels');
}
function filterFilms(value){
 state.filter=value;
 history.replaceState(null,'','#'+filmRoute(value));
 render();
 content.scrollTop=0;
}
function filmSource(row){
 if(!row.preset)return '';
 return action('edit',row.id,'进入编辑','primary')+action('project',row.id,'工程详情','soft');
}
function stopFilm(){
 const player=modal.querySelector('video');
 if(!player)return;
 player.onended=null;
 player.pause();
 player.removeAttribute('src');
 player.load();
}
function watch(id,mode='once'){
 const row=byId(films,id);
 if(!row)throw Error('展映目录中没有这部作品');
 const visible=Array.from(content.querySelectorAll('[data-film]'),node=>node.dataset.film);
 const queue=visible.includes(id)?visible:films.filter(p=>p.group===row.group).map(p=>p.id);
 const index=queue.indexOf(id);
 const next=offset=>queue[(index+queue.length+offset)%queue.length];
 const move=queue.length<2?'':action('step-film',next(-1),'上一部','soft')+
  `<small>${index+1} / ${queue.length}</small>`+action('step-film',next(1),'下一部','soft');
 find('.hero-art video')?.pause();
 popup(row.title,`<video controls autoplay playsinline src="${esc(row.video)}" poster="${esc(row.image)}" aria-label="${esc(row.title)}"></video>
  <div class="row"><div><b>${esc(row.subtitle||row.variant)}</b>
   <p>${row.width} × ${row.height} · ${row.fps} fps · ${row.frames} 帧 · ${duration(row)}</p></div>
   ${filmSource(row)}</div><div class="row playback">${move}
   ${action('replay','',icon('history',16)+'重播','soft') }
   <select id="filmMode" aria-label="播放方式"><option value="once">单片播放</option><option value="loop">单片循环</option>
    ${move?'<option value="list">顺序播放</option>':''}</select></div>`,'cinema');
 const video=modal.querySelector('video');
 const select=find('#filmMode');
 select.value=mode;
 video.loop=mode==='loop';
 select.onchange=()=>{video.loop=select.value==='loop';};
 video.onended=()=>{
  if(modal.open&&video.isConnected&&select.value==='list'&&index<queue.length-1)watch(next(1),'list');
 };
 video.onerror=()=>{
  if(!video.isConnected||!video.hasAttribute('src'))return;
  find('#popNote').textContent='未能读取原片，请检查套件是否完整解压。';
  find('#popNote')?.removeAttribute('hidden');
 };
}
function replay(){
 const video=modal.querySelector('video');
 video.currentTime=0;
 return video.play();
}

function heroMotion(){
 const panel=find('.hero-art');
 if(!panel||!matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches)return;
 const video=document.createElement('video');
 video.muted=true;
 video.playsInline=true;
 video.preload='none';
 video.src=featured.video;
 panel.append(video);
 const stop=()=>{video.classList.remove('on');video.pause();};
 video.onplaying=()=>video.classList.add('on');
 video.onended=stop;
 panel.onmouseenter=()=>{if(!modal.open)video.play().catch(stop);};
 panel.onmouseleave=stop;
 panel.addEventListener('click',stop);
}

function home(){
 const projects=['night','star','relay','reply'].map(id=>byId(DB.projects,id));
 const quick=[
  ['skills','layers','角色与建模','脸发、双手、衣装','tab'],
  ['ai','wand','AI 局部试算','查询、预览、返修','tool'],
  ['tools','grid','制作工具','从原画到成片','tab'],
  ['labs','labs','实作对照','拆片、换稿、校样','tab'],
 ];
 const recently=state.recent.map(id=>byId(DB.projects,id)).filter(Boolean);
 return `<section class="hero" style="--hero:${esc(featured.backdrop||'#162746')}">
   <button class="hero-art" type="button" data-op="watch" data-key="${esc(featured.id)}" aria-label="播放 ${esc(featured.title)}">
    <img alt="${esc(featured.title)}" src="${esc(featured.image)}">
    <span class="watch-hero">${icon('play',17)}<span>${esc(featured.posterLabel||featured.title)}</span><time>${duration(featured)}</time></span>
   </button>
   <div class="hero-body"><div class="eyebrow"><i></i> SVG LIVE2D STUDIO</div>
   <h1>开始创作</h1><p>拖入 SVG、PSD、角色或分场工程，开始制作。</p>
   <div class="start-row">${action('new','',icon('plus',19)+'新建工程','mint')}${action('open','',icon('folder')+'打开文件','ghost')}</div>
   <div class="start-links">${action('psd','','分层 PSD'+icon('arrow',15))}${action('portrait','','试调头像'+icon('arrow',15))}${desktop?action('tool','make','生成校样'+icon('arrow',15)):route('showcase','作品展示'+icon('arrow',15))}</div></div>
  </section>
  <section id="spotlight">${spotlight()}</section>
  <div class="quick">${quick.map(([id,sym,title,note,op],i)=>action(op,id,
   `<i>${icon(sym,22)}</i><span><b>${title}</b><small>${note}</small></span>${icon('chevron',16)}`,'quick-card q'+i)).join('')}</div>
  ${section('从示例开始',route('library','全部工程 '+icon('arrow',17),'textlink'))}
  ${grid(projects,projectCard,'films compact')}
  ${recently.length ? section('最近打开的示例')+grid(recently,projectCard,'films compact'):''}
  ${section('常用入口',route('guide','浏览手册 '+icon('arrow',17),'textlink'))}
  <div class="shortcuts">${['bones','mesh','timing','live','scene','interop','summon'].map(id=>action('tool',id,esc(byId(DB.tools,id).title),'soft')).join('')}</div>
  <footer class="compact-about">${action('about','',edition,'textlink')}${online?link(repository,'GitHub '+icon('leave',14),'textlink'):''}</footer>`;
}
function projectCard(row){
 const scene=row.kind==='scene',id=row.id;
 const info=row.fps?`${row.fps} fps · ${+row.seconds.toFixed(2)} s`:'可编辑矢量稿';
 const preview=row.video?action('watch',id,icon('play',20),'image-play','播放 '+row.title):link(row.player,icon('eye',20),'image-play');
 return `<article class="film ${row.group}">
   <div class="thumb"><img src="${row.image}" loading="lazy" alt="${esc(row.title)}">
    <span class="badge">${scene?'分场':'角色'}</span>${preview}${star('p:'+id,row.title)}</div>
   <div class="film-info"><div><h3>${esc(row.title)}</h3><small>${info}</small></div>
   ${action('edit',id,'编辑'+icon('arrow',14),'edit','编辑 '+row.title)}</div>
   <p>${esc(row.subtitle)}</p>
   <div class="film-bottom">${action('project',id,'工程详情','textlink')}
    ${desktop?action('case',id,'另存副本','textlink'):`<a href="${row.project}" download="${esc(row.title)}.${scene?'scene':'svgrig'}.json">下载工程</a>`}</div>
  </article>`;
}
function projectDetails(id){
 const row=byId(DB.projects,id);
 const info=row.video?`${row.width} × ${row.height}　·　${row.frames} 帧　·　${row.fps} fps`:'Studio 建模示例';
 const related=DB.labs.filter(k=>k.related===id);
 popup(row.title,`<img class="project-cover" src="${row.image}" alt="${esc(row.title)}"><p>${esc(row.subtitle)}</p>
  <p class="metadata">${info}${row.license?'<br>'+esc(row.author)+'　·　'+esc(row.license):''}</p>
  <div class="row">${action('edit',id,'进入编辑','primary')}${link(row.player,row.kind==='scene'?'成片':'独立播放器','soft')}
  ${link(row.editor,'独立编辑页','soft')}<a href="${row.project}" class="soft" download="${esc(row.title)}.${row.kind==='scene'?'scene':'svgrig'}.json">下载工程</a></div>
  ${related.length?'<h3>配套练习</h3>'+related.map(m=>link('Labs/'+m.href,esc(m.title),'jump')).join(''):''}
  ${desktop?`<div class="row">${action('case',id,'生成工作副本','soft')}${action('render',id,'重新出片','soft')}</div>`:''}`);
}
function library(){
 const groups={全部:'',最新作品:'latest',角色动画:'rig',分场剪辑:'scene',建模示例:'study'};
 const value=groups[state.filter];
 const projects=DB.projects.filter(p=>!value||p.group===value||p.kind===value);
 return head('示例工程','打开原生工程调动作，或先用播放器查看表演。')+
  chips(Object.keys(groups))+grid(projects,projectCard,'films');
}
function labCard(row){
 return `<article class="film lab"><div class="thumb">${link('Labs/'+row.href,`<img loading="lazy" src="Labs/${row.image}" alt="${esc(row.title)}">`)}
   ${star('x:'+row.id,row.title)}</div>
   <div class="film-info"><h3>${link('Labs/'+row.href,esc(row.title))}</h3>${icon('leave',17)}</div>
   <p>${esc(row.subtitle)}</p></article>`;
}
function labs(){
 return head('专项练习','在相同时刻比较不同版本，定位遮挡、接缝与动作偏差。',link('Library/workshop/index.html','打开基础练习 '+icon('leave',15),'soft'))+
 grid(DB.labs,labCard,'films lab-cards');
}
const toolIcons={'原画与分层':'layers','建模与表演':'wand','录制与分场':'mic','导出与迁移':'screen'};
function toolCard(row){
 return `<article class="tool-card">${action('tool',row.id,`<i>${icon(toolIcons[row.group],21)}</i><div><b>${esc(row.title)}</b><p>${!desktop&&row.job&&!row.action&&!row.find&&!row.href?'桌面版 · ':''}${esc(row.summary)}</p></div>`,'open-card')}
  ${star('t:'+row.id,row.title)}</article>`;
}
function tools(){
 const groups=['全部',...Object.keys(toolIcons)];
 const data=DB.tools.filter(t=>state.filter==='全部'||t.group===state.filter);
 return head('制作工具','从原画分层到动画交付，可直接定位编辑器中的工具。',desktop?action('folder','',icon('folder')+'保存位置','soft'):action('about','','版本与使用说明','soft'))+
  chips(groups)+grid(data,toolCard,'tool-grid')+section('互动与运行时')+
  `<div class="films">${DB.show.map(i=>link('Show/'+i.href,
   `<div class="thumb"><img loading="lazy" src="Show/${i.image}" alt=""></div><h3>${esc(i.title)}</h3><p>${esc(i.subtitle)}</p>`,'film product')).join('')}</div>`;
}
function commandBox(text){
 return `<div class="command"><code>${esc(text)}</code>${action('copy',text,icon('copy',17),'icon-button','复制命令')}</div>`;
}
function toolDetails(id){
 const t=byId(DB.tools,id),buttons=[];
 if(t.action)buttons.push(action(t.action==='skills'?'tab':t.action,t.action,
       ({ai:'在当前工程试算',skills:'查看六项建模',export:'导出当前动画',portrait:'载入巡夜猫',new:'新建工程',open:'打开文件',psd:'在当前画布打开或更新 PSD'})[t.action],'primary'));
 if(t.find)buttons.push(action('find',t.find,'去画布查找「'+esc(t.find)+'」','primary'));
 if(t.href)buttons.push(link(t.href,'打开示例'+icon('leave',15),buttons.length?'soft':'primary'));
 if(desktop&&['make','release','stream','sdk'].includes(t.job))buttons.push(action('active',t.job,'用当前工程','primary'));
 if(t.job&&desktop)buttons.push(action('run',t.job,({doctor:'运行检查',check:'核对文件',summon:'生成星枭样片',model:'复建全部模型',example:'生成示范工程',surfaces:'复建松风铃'})[t.job]||'选择文件运行',buttons.length?'soft':'primary'));
 if(t.guide)buttons.push(link(t.guide,'查看做法','soft'));
 const textures=desktop&&['make','release'].includes(t.job)?
  `<h3>含位图的角色工程</h3><p class="metadata">保留已嵌入的 PNG、JPEG、WebP，逐层校验。直接选择 PSD 时会自动使用这条路径。</p>
   <div class="row">${action('active','image-'+t.job,'使用当前含位图工程','soft')}${action('run','image-'+t.job,'选择含位图工程','soft')}</div>`:'';
 const tip=t.id==='interop'?'支持的格式请查迁移表。完整 .moc3 与 .cmo3 原稿导入未开放。':
   t.id==='frames'?'生成逐帧附件与图集，不含骨架还原和音轨。':
   t.id==='live'?'试播可直接使用，面部识别需要自行选择本地识别文件。':'';
 popup(t.title,`<p>${esc(t.summary)} ${tip}</p><div class="row">${buttons.join('')}</div>
  ${t.job?`<p class="metadata">${desktop?saveHint(t.job):'本机文件处理需要桌面版，网页版可查阅步骤和命令。'}</p>`:''}
  ${textures}
  ${t.id==='surfaces'?`<img class="project-cover" src="Desk/images/chime.png" alt="松风铃六帧校样">`:''}
  ${t.command?`<h3>从桌面版根目录运行</h3>${commandBox(t.command)}`:''}`);
}

const nativeNew=()=>$id('newProject').click();
function restoreFocus(){
 find('.hero-art video')?.pause();
 if(modal.open)modal.close();
 if(desk.open)desk.close();
 find('#assist').hidden=true;
 const skip=document.querySelector('.start-skip');
 if(skip)skip.click();
 if(location.hash)history.replaceState(null,'','#editor');
}
function canvasTool(word){
 restoreFocus();
 const input=$id('toolSearch');
 input.value=word;
 input.dispatchEvent(new Event('input',{bubbles:true}));
 input.focus();
 input.select();
}
function guardLoad(next,label){
 const info=studio.ai.info();
 if(info.revision===0&&info.title==='未命名工程'&&document.querySelector('.start-panel'))return next();
 popup('替换当前画布？',`<p>即将载入「${esc(label)}」。建议先另存当前工程「${esc(info.title)}」，未保存的修改会丢失。</p>
   <div class="row">${action('save','','另存当前工程','soft')}${action('dismiss','','取消','soft')}${action('replace','','继续载入','primary')}</div>`);
 find('[data-op="replace"]').onclick=()=>runSafely(next);
}
async function loadPreset(key){
 const row=byId(DB.projects,key);
 if(row?.kind==='scene'){
  recent(row.id);
  return openPanel(row.editor,row.title);
 }
 const portrait=key==='portrait-demo';
 if(!row&&!portrait)throw Error('找不到工程');
 const name=portrait?'巡夜猫':row.title;
 const open=async()=>{
  const previous=studio.ai.info();
  const data=portrait?JSON.parse($id('starter').textContent):await pageFile('presets/'+key);
  const current=studio.ai.info();
  if(current.revision!==previous.revision||current.title!==previous.title)throw Error('工程已变更，请重新选择');
  studio.load(data);
  restoreFocus();
  if(row)recent(row.id);
 };
 return guardLoad(open,name);
}
function launch(href){
 if(desktop&&!/^[a-z]+:/i.test(href)&&href.split(/[?#]/)[0].endsWith('.html')){
  return window.workshop('open',href);
 }
 window.open(href,'_blank','noopener,noreferrer');
}
function saveHint(job){
 if(['doctor','check'].includes(job))return '检查桌面环境与已安装的文件。';
 return '新建文件夹保存在 '+esc(state.base)+'，不会覆盖已有作品。';
}
const resultLabels={folder:'打开文件夹',editor:'打开编辑页',sheet:'查看校样',layers:'分层图',player:'播放',movie:'成片',gif:'动图',stream:'直播台',demo:'浏览示例'};
async function runJob(job,key='',active=false){
 if(!desktop||state.busy)return;
 state.busy=true;
 const notice=find('#running');
 if(modal.open)modal.close();
 notice.hidden=false;
 notice.innerHTML='<i></i>等待选择或处理文件，完成前请保留窗口';
 try{
  const answer=active?await window.workshop('active',job,JSON.stringify(studio.snapshot())):await window.workshop('run',job,key);
  if(answer.cancelled)return;
  const buttons=(answer.open||[]).map(id=>action('result',id,resultLabels[id],id==='folder'?'primary':'soft')).join('');
  popup('已完成',`<pre>${esc(answer.message)}</pre><div class="row">${buttons}</div>`);
 }finally{
  state.busy=false;notice.hidden=true;
 }
}
function about(){
 popup('SVG Live2D Studio',`<p>${edition}</p>
  <p>${desktop?'当前窗口可直接调用本机制作工具。点击修改保存位置后，后续任务会在新位置创建独立副本。':'网页版支持编辑、试摆、示例和手册。要使用拆图、视频编码和文件检查，请在 Windows 桌面版目录运行 setup-windows.cmd，完成后双击「打开 SVG Live2D Studio.cmd」。'}</p>
  ${desktop?`<p class="metadata">${saveHint('make')}</p><div class="row">${action('folder','','修改保存位置','soft')}${action('run','doctor','运行环境检查','soft')}${action('run','check','文件校验','soft')}</div>`:''}
  <h3>快捷键</h3><p>Ctrl + K　工作台与当前画布之间切换<br> /　搜索当前工作台或画布工具<br>Esc　关闭面板</p>
  <div class="row">${link('Guide/read/docs--RIGHTS.html','作品来源与使用范围','soft')}${link('Guide/index.html','制作手册','soft')}${online?link(repository,'GitHub','soft'):''}</div>`);
}
function render(){
 const methodSearch=state.tab==='skills'&&state.filter!=='全部';
 const searching=state.query.trim()&&!methodSearch&&state.tab!=='showcase';
 const views={home,showcase,tools,skills:skillPage,library,labs,guide:guidePage,star:()=>combined(true)};
 find('.hero-art video')?.pause();
 content.innerHTML=searching?combined(false):views[state.tab]();
 if(!searching&&state.tab==='home')heroMotion();
 root.querySelectorAll('.rail nav button').forEach(el=>{
  el.setAttribute('aria-current',!searching&&el.dataset.key===state.tab?'page':'false');
 });
 search.placeholder=methodSearch?'搜索'+state.filter+'或编号':
  state.tab==='showcase'?'搜索角色、动作或版本':'搜索作品、工具或技能';
}
function switchTab(name){
 const group=Object.hasOwn(filmRoutes,name)?filmRoutes[name]:null;
 if(group)name='showcase';
 if(!Object.hasOwn(nav,name))name='home';
 if(modal.open)modal.close();
 state.tab=name;state.filter=group||'全部';state.query='';state.page=1;search.value='';
 render();
 content.scrollTop=0;
 const hash='#'+(group?filmRoute(group):name);
 if(location.hash!==hash)history.replaceState(null,'',hash);
}
function showDesk(tab='home'){
 if(!desk.open)desk.showModal();
 window.studio?.pause();
 find('#assist').hidden=true;
 find('#current').innerHTML=projectFrame();
 switchTab(tab);
 find('.rail nav [aria-current="page"]')?.focus({preventScroll:true});
}

function loadFile(){
 const input=document.createElement('input');
 input.type='file';
 input.accept='.svg,.svgrig,.json,.psd';
 input.onchange=()=>{if(input.files[0])runSafely(()=>openArtwork(input.files[0]));};
 input.click();
}
function sendFile(input,file){
 const transfer=new DataTransfer();
 transfer.items.add(file);
 input.files=transfer.files;
 input.dispatchEvent(new Event('change',{bubbles:true}));
}
function psdPanel(file){
 const input=document.querySelector('input[accept=".psd"]');
 if(!input)throw Error('PSD 解码组件未加载，请完整解压后重试');
 restoreFocus();
 const pane=input.closest('details');
 for(let parent=pane;parent;parent=parent.parentElement?.closest('details'))parent.open=true;
 if(file){
  sendFile(input,file);
  pane.querySelector('[data-open]').click();
 }
 if(input.getClientRects().length){
  input.scrollIntoView({block:'center'});
  input.focus({preventScroll:true});
 }else canvasTool('PSD');
}
async function openArtwork(file){
 if(!requireEditor())return;
 const name=file.name.toLowerCase();
 if(name.endsWith('.json')){
  const head=await file.slice(0,16384).text();
  if(name.endsWith('.scene.json')||/"format"\s*:\s*"svg-live2d\.scene"/.test(head)){
   const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
   if(data?.format!=='svg-live2d.scene')throw Error('请检查分场文件格式');
   const [start,end]=await pageFile('scene');
   const safe=JSON.stringify(data).replaceAll('<','\\u003c');
   return openPanel('about:blank',data.title||file.name,start+safe+end);
  }
 }
 if(!/\.(svg|json|svgrig|psd)$/.test(name))throw Error('请拖入分层 SVG、PSD、角色或分场 JSON。其他文件可在制作工具中处理。');
 return guardLoad(()=>{
  if(name.endsWith('.psd'))return psdPanel(file);
  restoreFocus();
  sendFile($id('file'),file);
 },file.name);
}

function skillCard(s){
 const mark=s.model?`<img src="${s.image}" loading="lazy" alt="">`:s.topic==='summon'?
  '<img class="owl" src="Studio/source/mdpro3-summon/assets/examples/preview.jpg" alt="">':logo();
 return `<article class="skill">${star('s:'+s.id,s.title)}
  <div class="skill-head"><i class="${s.topic}">${mark}</i><div><h3>${esc(s.title)}</h3><code>$${s.id}</code></div></div>
  <p>${esc(s.summary)}</p>
  <div class="skill-actions">${action('prompt',s.id,icon('copy',15)+'复制任务','soft')}
    ${s.model?link(s.model,'试摆'+icon('leave',13),'textlink'):
     action('tool',s.topic==='studio'?'ai':'summon',s.topic==='studio'?'试算':'合成','textlink')}
    ${action('skill',s.id,'用法'+icon('chevron',14),'textlink')}</div></article>`;
}
function skillDetails(id){
 const s=byId(DB.skills,id);
 popup(s.title,`<p>${esc(s.description)}</p>
   <div class="row">${link(s.href,'阅读 Skill '+icon('leave',15),'primary')}${link(s.guide,'实作步骤','soft')}
    ${s.model?link(s.model,'打开试摆','soft'):''}</div>
   <h3>发送给 AI 的示例</h3>${commandBox(s.prompt)}
   <h3>桌面版技能目录</h3><code class="location">${esc(s.entry)}</code>
   <h3>在桌面版另存此技能</h3>${commandBox('.\\svg-live2d.cmd skills export '+s.id+' --out "我的技能"')}
   <p class="metadata">另存到新目录，不覆盖已安装项。使用动画内核时请保留整套 Studio。</p>`);
}
function skillHeader(){
 return head('技能库','Studio 总入口与 7 个项目技能。点“复制任务”后，把需求和原稿一起交给 AI。',
  action('skill-pack','',icon('download',16)+'取用技能','soft'))+
  chips(['全部','制作摘记','资料索引','专业解剖']);
}
function skillPage(){
 if(state.filter!=='全部')return methodPage();
 return skillHeader()+grid(DB.skills,skillCard,'skill-grid')+
  section('制作经验',link('Guide/read/skills--history.html','查看旧方法与新版对应 '+icon('leave',15),'textlink'))+
  `<div class="shortcuts">${action('filter','制作摘记',DB.methods.notes+' 条制作摘记','soft')}
   ${action('filter','资料索引',DB.methods.refs+' 项参考资料','soft')}</div>`;
}
function skillPack(){
 popup('取用项目技能',`<p>桌面版可把 7 个专项技能和 Studio 总入口另存到一个新文件夹。保留脚本、参数、参考资料和许可，已有技能不会被修改。</p>
  ${desktop?action('run','skills',icon('download')+'另存全部技能','primary'):''}
  <h3>在桌面版根目录运行</h3>${commandBox('.\\svg-live2d.cmd skills export --out "我的技能"')}
  <p>从生成的目录选择所需技能，放到目标工程的 <code>.agents/skills/</code> 下。需要原生编辑、批量试算或出片时，向 AI 提供 Studio 套件所在位置。</p>
  ${link('Guide/read/skills--history.html','查看项目旧方法与新版对应 '+icon('leave',15),'textlink')}`);
}
function methodPage(){
 if(!methods){
  pageFile('methods').then(rows=>{methods=rows;if(state.tab==='skills')render();}).catch(e=>toast(e.message));
  return skillHeader()+'<p>正在读取资料…</p>';
 }
 const specialty=state.filter==='专业解剖';
 const kind=state.filter==='制作摘记'?'notes':'refs';
 const data=methods.filter(m=>matches(m)&&(specialty?m.specialty:!m.specialty&&m.kind===kind));
 return skillHeader()+`<p class="tip">${specialty?'仅提供专业教学文字索引，未附外部图稿。':
   kind==='notes'?'按项目笔记整理。用顶部搜索框查部位、材料、动作或资料编号。':'外部资料仅列出处，点击资料链接将使用网络。'}</p>`+
   paginate(data,m=>{
    const tags=(m.skills||[]).map(id=>DB.skills.find(x=>x.topic===id)?.title).filter(Boolean).join(' · ');
    const title=esc(m.title||m.id);
    const source=/^https?:\/\//i.test(m.url||'')?link(m.url,title+' '+icon('leave',14)):title;
    const terms=m.historicalLicense;
    const mark=terms?`<small>历史记录 · ${link(terms.terms,esc(terms.license)+' '+icon('leave',13))}　${esc(terms.note)}</small>`:'';
    return `<article class="method"><code>${esc(m.id)}</code><div><b>${source}</b><p>${esc(m.summary)}</p><small>${esc(tags)}</small>${mark}</div></article>`;
   });
}
function paginate(rows,draw){
 const perPage=18;
 if(!rows.length)return fallback();
 const pages=Math.ceil(rows.length/perPage);
 const page=Math.min(state.page,pages),start=(page-1)*perPage;
 const buttons=`<div class="pager"><span>${rows.length} 项　${page} / ${pages}</span>
   ${page>1?action('page',page-1,'上一页','soft'):''}${page<pages?action('page',page+1,'下一页','soft'):''}</div>`;
 return buttons+'<div class="list">'+rows.slice(start,start+perPage).map(draw).join('')+'</div>'+(rows.length>10?buttons:'');
}
function article(row){
 return link('Guide/'+row.href,icon('guide')+`<span><b>${esc(row.title)}</b><small>${esc(row.source)}</small></span><label>${esc(row.group)}</label>`+icon('leave',15),'doc');
}
function guidePage(){
 const groups=[...new Set(DB.guide.map(r=>r.group))];
 return head('制作手册','查阅 '+DB.guide.length+' 篇项目文档和操作示例。打开完整手册还能搜小节。',
  link('Guide/index.html','完整手册 '+icon('leave',16),'soft'))+
  chips(['全部',...groups])+paginate(DB.guide.filter(r=>state.filter==='全部'||r.group===state.filter),article);
}
function combined(onlySaved){
 const sections=[
  ['showcase','v',DB.films,'films reels',filmCard],
  ['tools','t',DB.tools,'tool-grid',toolCard],['skills','s',DB.skills,'skill-grid',skillCard],
  ['library','p',DB.projects,'films',projectCard],['labs','x',DB.labs,'films lab-cards',labCard],
  ['guide','g',DB.guide,'list',article],
 ];
 let html='';
 for(const [tab,prefix,list,layout,draw] of sections){
  const rows=list.filter(row=>onlySaved?state.stars.includes(prefix+':'+row.id):matches(row));
  if(rows.length)html+=section(nav[tab],'',rows.length)+(tab==='guide'?paginate(rows,draw):grid(rows,draw,layout));
 }
 if(!html)return fallback(onlySaved?'在作品、技能、工具或示例右上角点星号，在这里快速找到它。':undefined);
 return (onlySaved?head('我的收藏','在这台设备上保存常用的制作入口。'):'')+html;
}

let draft=null;
function assistantPanel(){
 return `<div class="pop-title"><h2>${icon('wand')} AI 局部试算</h2>${action('ai-close','',icon('close',17),'icon-button','关闭试算')}</div>
  <div class="ai-body"><p id="ai-title"></p><div class="row"><input id="ai-q" placeholder="部件、参数或骨骼名" aria-label="查询当前工程">${action('ai-find','','查找','soft')}</div>
  <label for="request">Studio 操作 JSON</label>
  <textarea id="request" spellcheck="false" placeholder="粘贴 AI 编写的 do 请求"></textarea>
  <div class="row">${action('ai-sample','','眨眼示例','textlink')}${action('ai-prompt','',icon('copy',14)+'复制当前摘要','textlink')}</div>
  <div class="row">${action('try','','试算','primary')}${action('apply','','应用此稿','soft')}${action('discard','','丢弃','soft')}</div>
  <output id="ai-result" role="status"></output>
  <div class="row">${action('undo','','撤销','soft')}${action('redo','','重做','soft')}${link('Guide/read/studio--AI制作.html','指令手册 '+icon('leave',14),'textlink')}</div></div>`;
}
function note(info){
 const result=find('#ai-result');
 result.textContent=typeof info==='string'?info:JSON.stringify(info,null,2).slice(0,1600);
 const data=studio.ai.info();
 find('#ai-title').textContent=`${data.title} · 修订 ${data.revision} · ${data.counts.params} 参数 · ${data.counts.bones} 骨 · ${data.counts.tracks} 轨 · ${data.counts.clips} 片段`;
 find('[data-op="apply"]').disabled=!draft;
 find('[data-op="discard"]').disabled=!draft;
}
function closeAssistant(){
 if(draft)studio.ai.discard();
 draft=null;
 find('#assist').hidden=true;
}
function assistant(){
 restoreFocus();
 find('#assist').hidden=false;
 const request=find('#request');
 request.value='';
 note('可先查对象，或让 AI 按工程摘要写一份请求。试算只在画布上预览，应用后可整批撤销。');
 find('#ai-q').focus();
}
function blinkExample(){
 const {duration,face,revision}=studio.ai.info();
 if(duration<=0||!face?.blink){
  note('当前工程没有通用 blink 参数。可从开始页打开「试调头像」，或按实际参数编写请求。');
  return;
 }
 const at=Number((duration*.5).toFixed(4));
 find('#request').value=JSON.stringify({revision,cues:[{at,face:{blink:1}}]},null,2);
 find('#request').dispatchEvent(new Event('input'));
 note('眨眼示例已填入。点试算，在画布上查看闭眼状态。');
}
function tryRequest(){
 const text=find('#request').value;
 if(!text.trim())throw Error('先粘贴一份操作 JSON，或选择眨眼示例');
 let request;
 try{request=JSON.parse(text);}catch{throw Error('操作 JSON 解析失败，请检查字段和括号');}
 if(!request||Array.isArray(request)||typeof request!=='object')throw Error('操作必须是 JSON 对象');
 const info=studio.ai.info();
 request.revision??=info.revision;
 if(request.revision!==info.revision)throw Error('修订号与画布不符，请重新查询');
 if(draft){studio.ai.discard();draft=null;}
 const result=studio.ai.preview(request);
 draft={request,text};
 note({状态:'仅试算，原稿未改',时刻:result.at,有变化:result.changed,修订:info.revision});
}
async function applyRequest(){
 if(!draft||draft.text!==find('#request').value)throw Error('请先试算当前内容');
 const {request}=draft;
 if(studio.ai.info().revision!==request.revision)throw Error('工程已改变，请重新试算');
 // 只有原来的草案仍在画布时才能应用，防止从预览期间更换的项目提交。
 studio.ai.find({q:'',limit:1},true);
 const result=await studio.ai.apply(request);
 draft=null;
 note({状态:'已应用，可撤销',修订:result.revision});
}
async function aiAction(key){
 try{
  if(key==='ai-find'){
   const q=find('#ai-q').value.trim();
   return note(q?studio.ai.find(q):studio.ai.info());
  }
  if(key==='ai-sample')return blinkExample();
  if(key==='ai-prompt')return await copy(JSON.stringify(studio.ai.info()));
  if(key==='ai-close')return closeAssistant();
  if(key==='try')return tryRequest();
  if(key==='apply')return await applyRequest();
  if(draft){studio.ai.discard();draft=null;}
  if(key==='undo'||key==='redo'){
   await studio.dispatch({op:key});
   return note(key==='undo'?'已撤销。':'已重做。');
  }
  note('已丢弃试算。');
 }catch(error){note(error.message);}
}

let panel,frame,poseTitle,poseWaiting=0;
function openPanel(href,title,scene=''){
 if(!scene&&(!/^(?:Studio|Desk|Labs|Library|Guide|Show)\/[^?\\:]+\.html(?:[?#].*)?$/i.test(href)||href.includes('../')))return launch(href);
 if(modal.open)modal.close();
 const model=DB.skills.find(row=>row.model===href);
 poseTitle=model?.title||'';
 const label=model?model.title+' · 试摆':title;
 const content=`<div class="panel-bar">
   ${action('panel-close','',icon('arrow')+'返回 Studio','exit-panel')}
   <b>${esc(label)}</b>
   ${model?action('send-pose','',icon('layers')+'送入画布','mint','把当前矢量姿态作为新 SVG 送入画布'):''}
   ${scene?'':action('external',href,icon('leave',16),'icon-button','在独立窗口打开')}
  </div>
  <iframe title="${esc(label)}" src="${esc(href)}"></iframe>`;
 panel.innerHTML=content;
 frame=panel.querySelector('iframe');
 if(scene)frame.srcdoc=scene;
 panel.showModal();
}
function closePanel(){
 clearTimeout(poseWaiting);poseWaiting=0;
 if(panel.open)panel.close();
 if(frame)frame.remove();
 frame=null;
}
function sendPose(){
 if(!poseTitle||!frame||poseWaiting)return;
 frame.contentWindow.postMessage({type:'studio:export-pose'},'*');
 poseWaiting=setTimeout(()=>{
  poseWaiting=0;
  popup('暂时无法读取姿态','<p>请等试摆页加载完成后重试，或在试摆页中导出 SVG 再打开。</p>');
 },4500);
}
function receive(event){
 if(!panel.open||!frame||event.source!==frame.contentWindow)return;
 const data=event.data;
 if(data?.type==='studio:return'&&Object.hasOwn(nav,data.tab)){
  closePanel();showDesk(data.tab);return;
 }
 if(data?.type!=='studio:pose'||!poseWaiting||!poseTitle)return;
 clearTimeout(poseWaiting);poseWaiting=0;
 if(data.error||typeof data.svg!=='string'||!data.svg.includes('<svg')){
  popup('未能导入',`<p>${esc(data.error||'没有找到矢量姿态。')}</p>`);return;
 }
 const file=new File([data.svg],poseTitle+'.svg',{type:'image/svg+xml'});
 const transfer=new DataTransfer();
 transfer.items.add(file);
 closePanel();
 restoreFocus();
 // 走编辑器自身的导入确认。使用者仍可取消或先保存现有工程。
 $id('board').parentNode.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}));
}
function panelEvents(){
 panel=find('#panel');
 panel.addEventListener('cancel',event=>{event.preventDefault();closePanel();});
 window.addEventListener('message',receive);
}

async function runSafely(fn){
 try{await fn();}
 catch(error){
  if(desk.open)popup('未能完成',`<pre>${esc(error.message)}</pre>`);
  else toast(error.message);
 }
}
function favorite(value){
 const i=state.stars.indexOf(value);
 if(i===-1)state.stars.push(value);else state.stars.splice(i,1);
 remember();
 for(const el of root.querySelectorAll('[data-op="star"]')){
  if(el.dataset.key!==value)continue;
  el.classList.toggle('picked',i===-1);
  el.title=el.title.replace(/^(取消)?收藏/,i===-1?'取消收藏':'收藏');
  el.setAttribute('aria-label',el.title);
 }
 if(state.tab==='star')render();
}
function chooseFilter(label){
 state.filter=label;state.page=1;state.query='';search.value='';
 content.scrollTop=0;
 render();
}
async function pickFolder(){
 const reply=await window.workshop('folder');
 state.base=reply.folder;
 about();
}
const actions={
 spotlight:changeSpotlight,'film-filter':filterFilms,replay,
 browse:filter=>switchTab(filmRoute(filter)),playlist:id=>watch(id,'list'),
 'step-film':id=>watch(id,find('#filmMode').value),
 tab:switchTab,star:favorite,filter:chooseFilter,tool:toolDetails,skill:skillDetails,watch,project:projectDetails,
 edit:loadPreset,portrait:()=>loadPreset('portrait-demo'),new:()=>{restoreFocus();nativeNew();},
 open:loadFile,psd:()=>psdPanel(),canvas:restoreFocus,find:canvasTool,ai:assistant,about,
 prompt:id=>copy(byId(DB.skills,id).prompt),copy,
 'skill-pack':skillPack,
 export:()=>{restoreFocus();$id('openExport').click();},
 save:()=>$id('save').click(),
 dismiss:()=>modal.close(),
 clear:()=>{search.value='';state.query='';state.page=1;render();search.focus();},
 page:number=>{state.page=Number(number);render();content.scrollTop=0;},
 folder:pickFolder,run:job=>runJob(job),case:id=>runJob('make',id),render:id=>runJob('release',id),
 'panel-close':closePanel,external:launch,'send-pose':sendPose,
 active:job=>runJob(job,'',true),
 result:id=>window.workshop('result',id),
};
const editorActions=new Set(['edit','portrait','new','open','psd','canvas','find','ai','export','save','send-pose']);
function click(event){
 const el=event.target.closest('button,a');
 if(!el)return;
 if(state.busy&&el.closest('#desk')){event.preventDefault();return;}
 if(el.localName==='a'){
  if(!el.hasAttribute('download')){
   const url=el.getAttribute('href');
   if(desktop&&/^https?:/i.test(url)){
    event.preventDefault();runSafely(()=>window.workshop('reference',url));return;
   }
   if(url.split(/[?#]/)[0].endsWith('.html')){
    event.preventDefault();runSafely(()=>openPanel(url,el.textContent.trim()||el.querySelector('img')?.alt||'Studio'));
   }
  }
  return;
 }
 const {op,key}=el.dataset;
 if(!op||op==='replace')return;
 event.preventDefault();
 if(editorActions.has(op)&&!requireEditor())return;
 if(el.closest('#assist'))runSafely(()=>aiAction(op));
 else if(Object.hasOwn(actions,op))runSafely(()=>actions[op](key));
}
function shortcut(e){
 if(e.isComposing)return;
 if(state.busy&&desk.open&&(e.key==='Escape'||(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k')){
  e.preventDefault();e.stopImmediatePropagation();return;
 }
 if(panel?.open){
  if(e.key==='Escape'&&!modal.open){e.preventDefault();closePanel();}
  return;
 }
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
  if(document.querySelector('dialog[open]'))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(modal.open)modal.close();
  if(desk.open){if(requireEditor())restoreFocus();}
  else{if(draft)closeAssistant();showDesk(state.tab);}
  return;
 }
 if(!desk.open)return;
 if(e.key==='Escape'){
  e.preventDefault();e.stopImmediatePropagation();
  if(modal.open)modal.close();
  else if(search.value)actions.clear();
  else if(requireEditor())restoreFocus();
 }else if(e.key==='/'&&!modal.open&&root.activeElement!==search){
  e.preventDefault();e.stopImmediatePropagation();search.focus();
 }
}
function events(){
 root.addEventListener('click',click);
 window.addEventListener('drop',event=>{
  if(desk.open||panel.open||event.dataTransfer?.files.length!==1)return;
  const file=event.dataTransfer.files[0];
  if(!/\.(psd|scene\.json)$/i.test(file.name))return;
  event.preventDefault();event.stopImmediatePropagation();runSafely(()=>openArtwork(file));
 },true);
 desk.addEventListener('dragover',event=>{
  if(!event.dataTransfer.types.includes('Files'))return;
  event.preventDefault();event.dataTransfer.dropEffect='copy';desk.classList.add('dragging');
 });
 desk.addEventListener('dragleave',event=>{if(!event.relatedTarget)desk.classList.remove('dragging');});
 desk.addEventListener('drop',event=>{desk.classList.remove('dragging');event.preventDefault();event.stopPropagation();
  if(state.busy)return;
  const files=event.dataTransfer?.files;
  if(files?.length===1)runSafely(()=>openArtwork(files[0]));
  else toast('请一次拖入一个工程或画稿');});
 modal.addEventListener('close',()=>{
  if(!modal.open){stopFilm();modal.replaceChildren();}
 });
 modal.addEventListener('click',e=>{
  if(e.target===modal&&e.offsetX<0)modal.close();
 });
 window.addEventListener('keydown',shortcut,true);
 root.addEventListener('keydown',event=>{
  if(event.key==='Enter'&&event.target===find('#ai-q'))aiAction('ai-find');
  if(event.key==='Escape'&&!find('#assist').hidden)closeAssistant();
  if(desk.open||event.target.closest('#assist'))event.stopPropagation();
 });
 search.addEventListener('input',()=>{
  state.query=search.value;state.page=1;content.scrollTop=0;render();
 });
 find('#request').addEventListener('input',()=>{
  if(draft){studio.ai.discard();draft=null;note('请求已更改，请重新试算。');}
 });
 window.addEventListener('hashchange',()=>{
  const tab=location.hash.slice(1);
  if(Object.hasOwn(nav,tab)||Object.hasOwn(filmRoutes,tab))showDesk(tab);
 });
 window.addEventListener('beforeunload',e=>{
  if(state.busy){e.preventDefault();e.returnValue=true;}
 });
}

function mountHeader(){
 const brand=document.querySelector('body>header .brand');
 const opener=document.createElement('button');
 opener.id='deskOpen';
 opener.innerHTML=icon('grid',16)+'<span>工作台</span>';
 opener.setAttribute('aria-label','打开工作台与技能库');
 opener.title='工作台、工具与技能库  Ctrl + K';
 opener.onclick=()=>{closeAssistant();showDesk();};
 brand.after(opener);
 const css=document.createElement('style');
 css.textContent=`
 #studio-workspace{display:contents}
 #deskOpen{color:#84f4d9;background:#173e4a;border-color:#41716f;padding-inline:11px}
 #deskOpen:hover{color:#c4fff4;background:#245365}
 body>header .file-name{flex:1 1 auto;min-width:0}
 @media(max-width:1100px){body>header{gap:9px;padding-inline:9px}#deskOpen{padding-inline:7px}.brand span{display:none}}
 @media(max-width:800px){body>header .file-name{display:none}body>header nav{margin-left:auto}#deskOpen svg{display:none}}
 @media(max-width:600px){body>header .brand{display:none}#deskOpen{font-size:12px;padding-inline:5px}}
 @media(max-width:425px){body>header{gap:3px;padding-inline:4px}#deskOpen span{display:none}body>header #deskOpen svg{display:block;margin:0;width:15px}body>header nav{gap:3px}}
 `;
 document.head.append(css);
}
async function init(){
 if(parent!==self&&Object.hasOwn(nav,location.hash.slice(1))){
  parent.postMessage({type:'studio:return',tab:location.hash.slice(1)},'*');
  return;
 }
 if(!enginePath&&!window.studio?.ai){requestAnimationFrame(init);return;}
 host.style.visibility='visible';
 document.body.append(host);
 root.innerHTML=`<style>${CSS}</style><dialog id="desk" aria-label="SVG Live2D Studio 工作台">${shell()}</dialog>
    <dialog id="detail" aria-label="详情"></dialog>
    <dialog id="panel" aria-label="Studio 内嵌工具"></dialog>
    <aside id="assist" aria-label="AI 局部试算" hidden>${assistantPanel()}</aside><div id="editor-note" hidden role="status"></div>`;
 desk=find('#desk');modal=find('#detail');content=find('#content');search=find('#query');
 events();panelEvents();
 const route=location.hash.slice(1);
 if(!['portrait','open','new','editor'].includes(route))showDesk(route);
 if(enginePath&&!(await startEditor(route)))return;
 mountHeader();
 $id('open').onclick=loadFile;
 $id('open').title='打开 SVG、分层 PSD、角色或分场工程';
 if(desktop){
  try{
   const {folder}=await window.workshop('info');
   state.base=folder;
   if(desk.open)render();
  }catch(error){toast(error.message);}
 }
}
init();

})();
