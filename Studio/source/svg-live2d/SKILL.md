---
name: svg-live2d
description: 将立绘、三视图或现有 Studio 角色高精度还原为可编辑、无位图贴图的分层 SVG 木偶。适用于拆分遮挡、渐变材质拟合、五官表情、发缕跟随、绑定、动作迁移、同帧返修、MP4 和 GIF 动画交付。涉及双手、四肢、躯干、服装、肤色时按目标部件调用专项技能。
---

# SVG Live2D · 角色建模与整合

先查用户最近认可的造型、已有图层和实际生成入口。保留未涉及的画稿与动作。只问做法时直接解释。修改已发布作品先创建工作副本，旧版只作对照。判断依据分为原画事实、可撤回推定、用户决定和实测结果。

观察原画后自行判断材质、归属、转轴、遮挡与表演。用[局部试摆与复查](references/08_智能体绑定与复查.md)验证判断。保留原稿，在副本批量试算，查看关键姿态和异常位置，只返修受影响部位。交付前复看整段、重开工程，说明可复现的操作和未验证范围。候选失效时直接从原画继续。

## Studio 短入口

有 project.json 的作品先走下方 auto。独立作品在含 `studio/` 的目录操作。

1. 用 `node studio/cli.mjs ai 原画.svg see --sheet 原稿.png` 看图。已有工程先用 `node studio/cli.mjs ai 工程` 看摘要。
2. `find` 只读局部。成片按帧取点查 `ai help pick frame`，多幕查 `ai help scene pick`。用 `ai help --find "拆片+单眼眨眼+保护前后"` 一次取几种操作。已知部分字段时用 `ai help --brief head gaze eyes + audit lid`，缺项单列。
3. 带 `revision` 批量 `do`，先试算再另存。同批补画和装骨查 `ai help svg draw`。按表演阶段取参数、骨方向与首尾差异查 `ai help find groups`。`--brief` 看短回执，`--sheet` 看同帧对照，`--audit` 查异常。局部改键先用 `ai help find frame` 找邻近键，再用 `keys.guard` 留住两端，用 `audit.change` 逐帧比较可见差异。录制修补要保留发梢原有惯性时查 `ai help performance pendulums`。重开副本核对只改了选区，并复验极值和回程。

按需读[短指令试作和常用返修](references/08_智能体绑定与复查.md#先用短指令试作)。完整手册随 Studio 源码提供，位于 `studio/AI制作.md`。

## 选取工作范围

- 已接入木偶动画工作区且有 project.json 的工程，先在工作区根运行 `python build.py auto "用户原话" --project "工程目录"`，再读本地 `workflow/README.md` 中相应步骤。独立作品直接用现有入口。由你选模式，可以组合。
- **CREATE**　新立绘先看[拆分与参考图](references/01_拆分与参考图.md)，按[完整流程](references/完整制作流程.md)做六图、定归属与试摆范围。只要求局部时缩到受影响的层和依赖。
- **EDIT**　查[分层绘制](references/02_绘制分层SVG.md)、[材质还原](references/05_按原画还原材质.md)、[露底补画](references/06_动作范围与补画.md)。需要生成参考时看[拆分与补画提示](references/07_AI拆分与补画提示词.md)。
- **MOTION**　按[绑定复查](references/08_智能体绑定与复查.md)和[动画](references/04_动画.md)处理转心、父级、节奏、表情、跟随和回稳。摄像机、骨骼、画面投影分别核对。
- **PREVIEW / RELEASE**　预览只看实际播放器。明确交付才做相应导出，按[审核](references/03_审核.md)及项目要求检查首尾、极值、录屏或成片。模板可作回归样本。

## 部件怎么接

| 需要处理 | 调用 | 交接数据 |
| --- | --- | --- |
| 五官、额发、发束、躯干以上的二维跟随 | [正面脸发实作](references/正面脸发实作.md) | 眼线、颈根、发根、独立表情和输入范围 |
| 五指、手型、翻掌 | `$svg-live2d-hands` | 角色左右、腕心、肘向、手型与手势 |
| 臂腿、脚、独立鞋靴 | `$svg-live2d-limbs` | 四段骨长、腕踝环、足底与根变换 |
| 肩带、胸廓、骨盆 | `$svg-live2d-torso` | 标尺、截面、肩窝与髋心 |
| 服装、袖口、裙片、配饰 | `$svg-live2d-garments` | 纸样、固定边、自由边、前后片层序 |
| 局部肤色与肌肉 | `$svg-live2d-skin-wash` | 骨轴、转折、裁剪范围、色样与强度 |

新角色可以从[换角色演练](references/换角色演练.md)和[跨项目对照课](references/跨项目对照课.md)入手。组合任务先读[跨角色交接](references/跨角色交接.md)。跨骨架、跨角色搬运动作再查[动作迁移](references/动作迁移.md)。已安装的专项按名称定位，也可直接从同级技能文件夹读其 SKILL.md。只装主包时，分层与脸发练习仍独立可用。按实际任务取需要的章节。历史体型、版本号、示例配色、标识和关节角都不能代替用户原稿。

默认以可见原画 100% 还原为目标。可密集采样颜色、按误差加色标、使用可编辑曲面和原生渐变图案、闭合贝塞尔高光与明暗恢复墨线。母版禁嵌图、裁片贴图、逐像素色块和无部件归属的碎片。只有同尺寸渲染逐像素无差异才称像素一致。返修按同帧先检查归属、层序、绑定和补画范围，再看运动。不能用缩小幅度、隐藏图层或整体模糊来掩盖问题。

## 运行独立练习

在本技能根目录用 PowerShell 执行。Node.js 24 可直接运行本例，无需联网或安装 npm 包。正式改型把输入复制到工作区，换成目标稿的值。输出使用新目录。

```powershell
$s = (Get-Location).Path
$out = Join-Path $env:TEMP ("svg-live2d-" + [guid]::NewGuid().ToString("N"))
node "$s/scripts/face-study.mjs" --out "$out" --design "$s/assets/潮汐.json"
if ($LASTEXITCODE -ne 0) { throw "生成失败" }
node "$s/scripts/check-face.mjs" --dir "$out"
if ($LASTEXITCODE -eq 0) { Write-Output "$out/脸发试摆.html" }
```

这个正面练习演示局部参数和遮挡。它独立于 Studio 和原有 template。完整立绘的重绘、审核与视频工具按对应章节准备依赖。

## 教程与出处

[正面脸发实作](references/正面脸发实作.md)　·　[发组与发片观察](references/发组与发片观察.md)　·　[跨角色交接](references/跨角色交接.md)　·　[历次返工记录](references/历次返工记录.md)　·　[完整制作流程](references/完整制作流程.md)

需要更多教程、参考和复盘时，按[检索指南](references/检索指南.md)查[本专题索引](references/资料索引.jsonl)，先按问题和作者筛选，再读对应条目。历史结论与用户最新决定冲突时以后者为准。
