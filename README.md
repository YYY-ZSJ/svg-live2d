# SVG Live2D Studio

**简体中文** · [English](README.en.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

在浏览器里让 SVG 角色动起来。调整眼神和口形，给四肢绑定骨骼，编排动作，再导出交互网页、视频或 Spine 动画。

**[下载 Studio Alpha](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SVG-Live2D-Studio-v0.1.0-alpha.2.zip)**　·　[单文件编辑器](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SVG-Live2D-Studio-v0.1.0-alpha.2-editor.html)　·　[稳定版](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-studio.zip)　·　[版本说明与已知问题](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.1.0-alpha.2)

[<img src="examples/previews/studio-v0.1.0-alpha.2.png" width="880" alt="Studio Alpha 实际编辑界面，左侧选择图层，在中央预览头像，用右侧滑杆调整转头、眨眼和视线">](examples/previews/studio-v0.1.0-alpha.2.png)

**v0.1.0-alpha.2**　打开 `启动 Studio.html`，拖入一张 SVG，或点「巡夜猫」试调转头、视线和眨眼。完整包解压后可从 `Studio/index.html` 进入工作台，选择 7 个可编辑工程和 6 组建模工具。

[工作台预览](examples/previews/studio-v0.1.0-alpha.2-workbench.png) · [AI 制作与返修](https://github.com/YYY-ZSJ/svg-live2d/blob/v0.1.0-alpha.2/studio/AI制作.md) · [制作 Skill](https://github.com/YYY-ZSJ/svg-live2d/blob/v0.1.0-alpha.2/svg-live2d/SKILL.md) · [Web 运行库](https://github.com/YYY-ZSJ/svg-live2d/blob/v0.1.0-alpha.2/studio/Web运行库.md) · [六项建模工具](#modeling) · [可编辑教程](#tutorial) · [Spine 4.2](#spine) · [全部下载](#downloads)

## 《绝区零》千夏 · 六秒循环

[<img src="examples/previews/sunna-v14.gif" width="247" alt="千夏轻轻前倾，交叠的双手随手肘起落，身后的翅膀摆动">](https://raw.githubusercontent.com/YYY-ZSJ/svg-live2d/main/examples/sunna-v14.gif) [<img src="examples/previews/sunna-v14-detail.gif" width="300" alt="同一段表演的局部，能看到指尖、眨眼和发夹的运动">](examples/previews/sunna-v14-detail.gif?raw=true)

全幅看重心前移和双翼摆动，特写看交叠的手指和随发束移动的发夹。这是成片展示，想动手编辑可以从下面的围巾工程开始。

**[观看高清 MP4](https://raw.githubusercontent.com/YYY-ZSJ/svg-live2d/main/examples/sunna-v14.mp4)** (1038 × 1516, 24 fps) · [打开完整 GIF](https://raw.githubusercontent.com/YYY-ZSJ/svg-live2d/main/examples/sunna-v14.gif) (640 × 934)

<a name="modeling"></a>

## 六项建模工具

从 Alpha 包打开 `Studio/index.html`，或从稳定版打开 `index.html`。选择「建模试摆」里的任一工具。比如在衣装里拖动「抬臂」，对照袖口的缝边长度、投影宽度和肘侧回褶。

[<img src="examples/previews/modeling-tools.png" width="850" alt="离线建模工具，脸与头发、双手、四肢与鞋靴、躯干、衣装、局部肤色">](modeling/README.md)

**[下载六项技能](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-modeling.zip)** · [复建与换角色教程](modeling/README.md) · [查看试摆界面](modeling/preview/garments.png)

<a name="downloads"></a>

## 下载与安装

> [Alpha 版说明](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.1.0-alpha.2)　使用近期的 Chrome 或 Edge。打开文件和编辑工程都在本机完成。

| 用途 | 入口 | 打开方式 |
| --- | --- | --- |
| 离线创作台 · Alpha | [ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SVG-Live2D-Studio-v0.1.0-alpha.2.zip) | 在 Alpha 工作台顶部选择「新建工程」或「打开 SVG 或工程」。头像练习已内置在单文件编辑器里。 |
| 单文件编辑器 | [HTML](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SVG-Live2D-Studio-v0.1.0-alpha.2-editor.html) | 下载后直接用浏览器打开，无需解压。 |
| Alpha 源码 | [ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/svg-live2d-0.1.0-alpha.2-source.zip) · [查看源码](https://github.com/YYY-ZSJ/svg-live2d/tree/v0.1.0-alpha.2) | 包含本版源码、测试和示例。 [校验值](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SHA256SUMS.txt) |
| 正式版 Studio | [下载 ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-studio.zip) · 2026-12-18.1 | 解压后用桌面 Chrome 或 Edge 打开 `index.html`，内含 6 个试摆工具和 7 个可编辑工程 |
| 六项建模技能 | [下载技能合集](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-modeling.zip) · 2026-12-18.1 | 将六个 `svg-live2d*` 目录放入 `.agents/skills/`。保留 `modeling/` 和同级技能即可在解压目录复建 |
| 独立 AI Skill | [独立 Skill ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d.zip) · 2026-12-18.1 | 将解压出的 `svg-live2d/` 放进项目的 `.agents/skills/`，在 Codex 中调用 `$svg-live2d` |
| Spine 4.2 双模式示例 | [下载示例 ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-spine-examples.zip) · 2026-12-18.1 | 解压后，在 Spine 中导入逐帧版 `frames/skeleton.json` 或骨架版 `rig/skeleton.json`，缩放设为 1 |
| MDPro3 召唤动画 Skill | [下载独立 ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/mdpro3-summon-v1.0.0/mdpro3-summon.zip) · v1.0.0 | 解压到 `.agents/skills/`，调用 `$mdpro3-summon`。透明角色、属性底效、名条与声音合成 MP4。[安装与试跑](mdpro3-summon/) |
| Windows x64 便携工具集 | [下载 ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-05.1/svg-live2d-toolkit-windows-x64.zip) · 2026-12-05.1 | 解压后运行 `svg-live2d.cmd doctor`。内含 Python、Node.js、Chromium 和 FFmpeg |
| 示例工程与素材 | [围巾教程](examples/chibi-neko/README.md) | 在 Alpha 包中打开 `Studio/projects/neko/assets/stilg4r.svgrig.json`。 |
| Studio 开发验证版 | [通过检查的构建](https://github.com/YYY-ZSJ/svg-live2d/actions/workflows/studio-release.yml?query=branch%3Amain+is%3Asuccess) | 登录 GitHub，选最新成功的 main 运行，下载 `studio-creator-…`。解压后用 Chrome 或 Edge 打开 `index.html` |

开发验证包保留 14 天，过期可从源码生成。正式版请看[发行说明与文件校验值](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/2026-12-18.1)。离线页面不调用 AI。

[稳定版校验值](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/SHA256SUMS.txt) · [本地打包](studio/release.md) · [作品版本与导出](workflow/README.md) · [当前 Skill 源码](svg-live2d/) · [MIT 代码许可](LICENSE) · [素材与第三方声明](docs/RIGHTS.md) · [历史七角色体验版](https://github.com/YYY-ZSJ/svg-live2d/releases/download/studio-creator-3f04c9e/svg-live2d-studio-creator-3f04c9e.zip)

<a name="tutorial"></a>

## 跟做一次 · 让 Chibi Neko 的围巾摆动

| 原始 SVG | 两秒循环 | 改色并重新打开 |
| :---: | :---: | :---: |
| [<img src="studio/examples/holdout/cohort-5/stilg4r/Chibi-Neko.svg" width="205" alt="Chibi Neko · 原始 SVG">](studio/examples/holdout/cohort-5/stilg4r/Chibi-Neko.svg) | [<img src="examples/chibi-neko/scarf.gif" width="205" alt="Chibi Neko · 两秒循环">](studio/examples/creation-evidence/stilg4r.mp4) | [<img src="examples/chibi-neko/reopened.png" width="205" alt="Chibi Neko · 改色并重新打开">](examples/chibi-neko/README.md) |

围巾的条纹、阴影和轮廓跟着垂端摆动，颈圈保持原位。试着把条纹改成绿色，保存工程后再看两个摆动极限。

**[从原画到改稿，跟做七步](examples/chibi-neko/README.md)** · [原画](studio/examples/holdout/cohort-5/stilg4r/Chibi-Neko.svg) · [可编辑工程](studio/examples/creation-evidence/stilg4r.svgrig.json) · [完整 MP4](studio/examples/creation-evidence/stilg4r.mp4) · [重放脚本](studio/examples/creation-evidence/stilg4r-script.json)

<a name="spine"></a>

## 把围巾动画带进 Spine 4.2

打开上面的可编辑工程，点击顶部「导出动画」。要保留每帧的完整画面，选「逐帧保真」。要在 Spine 里调整围巾动作，选「可编辑骨架」。点击「导出文件」，解压后在 Spine 中导入 `skeleton.json`。

<details>
<summary>查看新版导出界面</summary>

[<img src="examples/chibi-neko/studio-spine.png" width="820" alt="Chibi Neko 工程中的逐帧保真与可编辑骨架导出选项">](examples/chibi-neko/studio-spine.png)

</details>

右侧「导出画面与动画」也能导出这两种 ZIP。已有 MP4、WebM、GIF 或 Studio PNG 序列可用命令行转为逐帧版，Windows 用户也可将文件拖到 Studio 包内的 `成片转Spine.cmd`。 [查看命令、导入步骤与保真范围](studio/export.md#spine)

### 把拆分、绑定和补画交给智能体

**从本分支开始**　运行 `node studio/cli.mjs ai`，按任务查询需要的字段，用短配方编辑原生工程。可以先试算、只看局部对照、整批撤销。[AI 制作与返修](studio/AI制作.md) · [制作分层头像](studio/头像制作.md) · [手臂与 IK](studio/examples/ai-arm.md) · [分场影片](studio/分场剪辑.md) · [逐项进度和限制](studio/对照清单.md)。

**离线试作**　用 `node studio/build-showcase.mjs "制作练习" --workshop` 构建[本机制作台](studio/离线创作台.md)。从原稿看表演，改一小段配方，对照同一时刻后保存试算稿。浏览器页面无需连接模型或打开摄像头。

> 用 $svg-live2d 把这张立绘做成六秒循环。发束错开摆动，发夹跟随头发，让我先看拆分图。

附上原画、分层 SVG 或保存的 `.svgrig.json`，说清要动和要保持静止的地方。智能体读图判断材质和肢体归属、找支点、建立绑定，再试摆检查分叉发束、穿过手背的头发和半透明衣料。你无需预先标注部件或安装识别模型。智能体需要能读图、操作文件和运行本地工具。离线首页提供提示词，页面本身不调用 AI。

- **先看拆分**　「用 $svg-live2d 拆这张图。发夹随发束动，手保持原位。先给我六图和部件表。」
- **直接做到 SVG**　「用 $svg-live2d 自查拆分结果，试摆并补画，交付分层 SVG 和对照图，暂不做视频。」
- **已有分层，直接绑定**　「给右侧马尾加可调的轻摆，发夹跟着动，手保持原位。自己找发根，交付可编辑工程和两端对照。」
- **修已有工程**　「用 $svg-live2d 查裙摆抬起时的白缝。保留原幅度，另存修订版，给我同帧对比。」

[复制四种任务提示词](svg-live2d/references/07_AI拆分与补画提示词.md) · [查看绑定、试摆与复查示例](svg-live2d/references/08_智能体绑定与复查.md)。默认沿原图层续画矢量路径，生图参考须另有明确授权。

## 在 Studio 里能改什么

[<img src="examples/mouse-head-studio/editor.png" width="720" alt="鼠耳少女的早期 Studio 工程：左侧是图层，中间是角色画布，下方是时间轴，右侧可调头部与眼睛参数">](examples/mouse-head-studio/README.md)

[打开鼠耳少女示例与操作说明](examples/mouse-head-studio/README.md)

- **矢量画稿** — 拖动贝塞尔控制点修改轮廓，编辑渐变、描边、裁剪和图层顺序。把发束、饰品和外侧白边分组，后续改色或换形时仍能单独选中。
- **绑定与表演** — 给肩、肘和颈根设置转轴，让发梢和吊坠延迟回摆。用参数和时间轴组合眨眼、视线、呼吸与手势，在动作两端检查遮挡。
- **工程与交付** — `.svgrig.json` 保存 SVG 源图层、绑定和动作，可重开、撤销和重做。工程可打包成离线 HTML 编辑器或播放器，也可导出透明 PNG、PNG 序列、GIF 或 MP4。

## 更多动画与制作案例

| 真红眼超越黑龙 | 娜兹玲 | 亚美子 |
| :---: | :---: | :---: |
| [<img src="examples/previews/steel-dragon.gif" width="180" alt="真红眼超越黑龙">](examples/steel-dragon.gif?raw=true) | [<img src="examples/previews/mouse-eared-girl.gif" width="180" alt="娜兹玲">](examples/mouse-eared-girl.gif?raw=true) | [<img src="examples/previews/pink-ribbon-girl.gif" width="180" alt="亚美子">](examples/pink-ribbon-girl.gif?raw=true) |

### 牧濑红莉栖与电视墙

[<img src="examples/previews/kurisu-tv-wall.gif" width="196" alt="牧濑红莉栖与电视墙">](examples/kurisu-tv-wall.gif?raw=true) [<img src="examples/previews/kurisu-blink.gif" width="210" alt="眼部特写">](examples/kurisu-blink.gif?raw=true)

角色的两次慢眨眼与身后电视的错时切换共用六秒时间轴。 [MP4](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-05.1/kurisu-tv-wall-v7.mp4) · [可编辑工程](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-05.1/kurisu-tv-wall-project-v7.zip)

红莉栖原插画标注 ©2009–2012 5pb. / Nitroplus。

### 甘多拉

[<img src="svg-live2d/references/甘多拉/晶光_V6_预览.gif" width="180" alt="甘多拉">](examples/gandora.gif?raw=true) [<img src="svg-live2d/references/甘多拉/六图总览.jpg" width="340" alt="拆分与补画图解">](svg-live2d/references/甘多拉图例.md)

对照八秒动画和六张拆分图，看移开前爪后如何补全躯甲。 [全幅循环](examples/gandora.gif?raw=true) · [拆分与补画图解](svg-live2d/references/甘多拉图例.md)

## 从原画到循环动画

以 **100% 还原原画** 为目标，所有绘画内容用可独立编辑的矢量路径重建。优先保留轮廓、光影、渐变和纹理，允许增大文件。把独立可动组与原图对齐后，可在该组的可见区域密集采色，按拟合误差调整 SVG 渐变色标，再用独立曲线补出明暗。母版禁用位图、逐像素拼块和自动分色草稿。

先看同尺寸差异图，再从 SVG 四倍渲染局部，实改节点和颜色。发现偏差就返修对应部件，在同一位置复测并记录剩余差异。[水晶精灵校色与复查示例](工具集使用说明.md#材质与其他工具)

[检查部件归属 → 检查遮挡关系 → 检查连接与绑定 → 确定补画范围 → 补画 → 动态验证](svg-live2d/references/06_动作范围与补画.md)

用六张参考图核实表面归属，移开前件检查已有原稿，再分别试动各控制。静态卡图可保留遮挡。做动画前让四肢、发辫、裙摆、绸缎和道具试到约定极限，并检查组合动作和回程。按后件合并实际会露出的缺口，仅对缺口续画。同条件对照静止与极限，原速回放导出成片三圈。

[查看甘多拉翼甲从底形、明暗到亮边的对照图](svg-live2d/references/翼甲校色对照.png) · [蒙版、六图与发束输入](svg-live2d/references/01_拆分与参考图.md)

## 在 Windows 导出第一段动画

在便携包解压目录打开 PowerShell。下面用内置水晶精灵建一个新工程，再导出第一段 MP4。自己的角色可以沿用这个目录结构，替换 `character.svg` 和 `rig.config.js`。

```powershell
.\svg-live2d.cmd doctor
.\svg-live2d.cmd init my-sprite
.\svg-live2d.cmd video my-sprite --out my-sprite/loop.mp4
.\svg-live2d.cmd gif my-sprite/loop.mp4 my-sprite/loop.gif
```

## 从源码打开示例

在仓库根目录使用 Node.js 22 或更高版本运行。第一条命令检查水晶精灵母版里的资源引用，第二条生成可直接在浏览器打开的 `studio.html`。四倍局部对照与路径编辑可进一步检查重绘质量。

```sh
node studio/cli.mjs diagnostics studio/examples/crystal.svgrig.json --pure-vector
node studio/cli.mjs pack studio/examples/crystal.svgrig.json studio.html editor
```

## 文档与版本

历史离线包对应各自的发布版本，当前纯矢量审核规则见仓库主分支。

- [Studio 操作手册](studio/README.md) · [Windows 工具集](工具集使用说明.md) · [矢量材质画法](svg-live2d/references/05_按原画还原材质.md) · [功能与验收范围](studio/功能矩阵.md)
- [离线示例工程](examples/studio-2d5/README.md) · [历史发行包](https://github.com/YYY-ZSJ/svg-live2d/releases) · [七角色验收记录](studio/examples/export-evidence/creator-release7-contours.json)
- [研发进度](studio/研发进度.md) · [研发范围](docs/MASTER_TASK.md) · [第三方许可](toolkit/THIRD_PARTY.md)

<details>
<summary>历史示例与已知限制</summary>

七角色包中的 Julio 发色和 Sobek 花袖在极限姿势下仍有局部偏移。四角色包还保留了网格下改轮廓、发束与墨线共用曲面等实验，可以结合逐工程记录查看适用范围。 [鼠耳初版](examples/mouse-head-studio/README.md) · [四角色验证包](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/studio-creator-1ff7257) · [运行库版本](toolkit/windows-x64.json)

</details>

## 贡献者

- **[YYY-ZSJ](https://github.com/YYY-ZSJ)** — 项目维护者。确定工具方向、角色动作与还原标准，审核画稿和动画版本。
- **[OpenAI Codex](https://openai.com/codex/)** — AI 开发协作者。参与 Studio 和技能实现、SVG 重绘与绑定、动画渲染、回归验证及文档整理。
