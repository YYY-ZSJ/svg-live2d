# svg-live2d

## 薄荷发背包少女 · 六秒循环

[<img src="examples/previews/mint-backpack-v13.gif" width="320" alt="薄荷发背包少女眨眼、轻轻侧摆，发束错时飘动，身后的双翼随之轻摆">](https://raw.githubusercontent.com/YYY-ZSJ/svg-live2d/main/examples/mint-backpack-v13.gif)

角色用分层 SVG 重绘，在 SVG Live2D Studio 中制作动画。留意刘海上的发夹如何跟着各自的发束摆动，以及身体轻轻前倾时，腰侧的白边如何贴着衣摆移动。

[观看高清 MP4（1038 × 1516，24 帧/秒）](https://raw.githubusercontent.com/YYY-ZSJ/svg-live2d/main/examples/mint-backpack-v13.mp4) · [打开完整循环 GIF（640 × 934）](https://raw.githubusercontent.com/YYY-ZSJ/svg-live2d/main/examples/mint-backpack-v13.gif)

## 工具与下载

持续研发从[总任务、冻结版本和接续入口](docs/MASTER_TASK.md)开始。

svg-live2d 提供 SVG 原生的 2.5D 角色编辑器、播放器和立绘动画工具集。Studio 可以修改原生路径、渐变与裁剪，组合参数形状、骨骼、曲线、局部投影、惯性和遮挡，并保存为可继续编辑的工程。[启动 Studio](studio/README.md) · [功能与验收范围](studio/功能矩阵.md)

当前源码的 Studio 在打开角色 SVG 时检查纯矢量母版。已有工程可在「工程与画幅」点「检查纯矢量母版」，或运行 `node studio/cli.mjs diagnostics 角色.svgrig.json --pure-vector`。分层审核与模板渲染使用同一规则。历史离线包按各自发布版本提供功能。[纯矢量重绘与验收](svg-live2d/SKILL.md#纯矢量重绘)

**多角色 Studio** 附鼠耳、粉发、水晶精灵、自动生成裙摆绑定的 Animegirl，以及发束分叉教学工程。解压后打开 `index.html` 选择编辑器或播放器。[离线包与回放](examples/studio-2d5/README.md) · [Codex 命令与接口](studio/README.md) · [研究记录](studio/研发进度.md)

**七角色工作室试用包**可在断网浏览器编辑和播放。解压打开 `index.html`，可选围巾、和服、马尾、服饰归属、透明立绘、复合发色或花袖接触。七个工程都实际改过一条原 SVG 路径的填充或描边，三个时刻的改色、撤销重做、保存重开和独立播放均已核对。Julio 可单独改绘并回放第 12 号发色轮廓，包内附两秒 MP4。Julio 发色与 Sobek 花袖仍保留极限姿态的失败案例。[下载七角色 ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/studio-creator-3f04c9e/svg-live2d-studio-creator-3f04c9e.zip) · [822 个文件及逐工程验收](studio/examples/export-evidence/creator-release7-contours.json)

**四角色创作流程验证版**包含双层网格下可实拖节点的 Chibi Neko、带串珠遮挡的和服角色、墨线与填色共用曲面的马尾，以及从透明 PNG 重建的 Tux。解压后打开 `index.html` 即可编辑和播放。四个工程均已验证断网重开，可在各样例中核对保留的轮廓误差。[下载 ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/studio-creator-1ff7257/svg-live2d-studio-creator-1ff7257.zip) · [版本与范围](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/studio-creator-1ff7257) · [701 个文件及编辑器、播放器核验](studio/examples/export-evidence/creator-release.json)

历史鼠耳头部演示保留了首次改稿、转头和眨眼的对照。[鼠耳首版离线包](https://github.com/YYY-ZSJ/svg-live2d/raw/refs/heads/main/examples/mouse-head-studio/mouse-head-studio.zip) · [首版验收](examples/mouse-head-studio/README.md)

既有 Windows x64 便携包可独立制作拆分图、审核 SVG、校色并导出 MP4 或 GIF。使用 Codex 技能时，先审六张拆分图，再选择是否辅助补画、审核 SVG 和确定动作。

**Windows 用户**可下载便携包，完整解压后双击 `svg-live2d.cmd`。Node.js、Chromium、FFmpeg、Python、Playwright 和绘图依赖均已内置。[下载 Windows x64 便携工具集](https://github.com/YYY-ZSJ/svg-live2d/releases/latest/download/svg-live2d-toolkit-windows-x64.zip) · [工具集使用说明](工具集使用说明.md)

## 动画示例

点击任一预览可查看原尺寸 GIF。

| 真红眼超越黑龙 | 娜兹玲 | 亚美子 |
| :---: | :---: | :---: |
| [<img src="examples/previews/steel-dragon.gif" width="235" alt="真红眼超越黑龙的循环动画">](examples/steel-dragon.gif) | [<img src="examples/previews/mouse-eared-girl.gif" width="235" alt="娜兹玲的循环动画">](examples/mouse-eared-girl.gif) | [<img src="examples/previews/pink-ribbon-girl.gif" width="235" alt="亚美子的循环动画">](examples/pink-ribbon-girl.gif) |

### 牧濑红莉栖与电视墙

| 六秒全幅循环 | 两次慢眨眼的特写 |
| :---: | :---: |
| [<img src="examples/previews/kurisu-tv-wall.gif" width="248" alt="红莉栖的发梢和领带摆动，身后的电视跳号并切换信号">](examples/kurisu-tv-wall.gif?raw=true) | [<img src="examples/previews/kurisu-blink.gif" width="280" alt="头向两侧摆动时，原画的整排上睫毛随眼睑缓缓合拢">](examples/kurisu-blink.gif?raw=true) |

长发的细支随主束一起摆动，领带尖相对衣襟回摆。电视上的数字错时闪烁、跳变，两台屏幕先后切到黑屏、雪花和无信号画面。看特写的 1.63 秒和 4.53 秒，头部朝向不同，闭合的睫毛根部都与眉线平行，外眼角的长睫仍清晰可见。

[高清 MP4（1060 × 1486，30 fps）](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-05.1/kurisu-tv-wall-v7.mp4) · [可编辑 SVG 动画工程](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-05.1/kurisu-tv-wall-project-v7.zip) · [手绘睫毛与原画睫毛的同帧对照](svg-live2d/references/闭眼睫毛同帧对照.png)

角色出自《命运石之门》。原插画标注 ©2009–2012 5pb. / Nitroplus。

### 沉默的双子 黑魔术师-甘多拉

| 八秒循环成片 | 六张拆分审核图 |
| :---: | :---: |
| [<img src="svg-live2d/references/甘多拉/晶光_V6_预览.gif" width="264" alt="甘多拉挥翼、法阵旋转的 V6 循环动画">](examples/gandora.gif) | [<img src="svg-live2d/references/甘多拉/六图总览.jpg" width="450" alt="甘多拉从原图到发缕分层的六张拆分图">](svg-live2d/references/甘多拉图例.md#六张拆分图) |

打开图例可以对照同一处龙爪下的生成参考和 SVG 补画，还可以查看移开武器后的粉色法阵、循环接点前后的翼缘高光。[查看完整制作图例](svg-live2d/references/甘多拉图例.md)

## 按原画还原材质

宝石、金属和发丝可以按部件校色。工具先从可见区域取色拟合渐变，再用矢量路径补回镶边、墨线和细高光。下图从左至右是矢量底稿、加入渐变、补回细节和参考原图。[校色步骤与命令](svg-live2d/references/05_按原画还原材质.md)

![沉默的双子 黑魔术师-甘多拉左翼红宝石的四阶段校色对照](svg-live2d/references/翼甲校色对照.png)

## 安装 Codex 技能

[下载技能 ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/latest/download/svg-live2d.zip)，解压后将整个 `svg-live2d` 文件夹放到项目的 `.agents/skills/` 下。安装后的入口是 `.agents/skills/svg-live2d/SKILL.md`。如需跨项目使用，可将该文件夹放到用户目录下的 `~/.codex/skills/`。

## 使用

在 Codex 中附上一张角色图，例如这样请求。

> 用 $svg-live2d 把这张图做成循环动画。

1. **看六张拆分图。** 依次是原图、线稿、分区色块图、遮挡关系图、被遮挡区域和发缕分层图。确认衣料、道具各属于谁，以及移开后应该露出什么。
2. **选补画方式。** 你可以选「用生图作参考」或「按原图手工补画」。例如移开前爪后，先用局部参考推断被挡住的躯甲，再沿原画可见的边缘将它补成 SVG 路径。[局部补画示例](svg-live2d/references/02_绘制分层SVG.md)
3. **审 SVG，选动作。** 查看可编辑 SVG、原画对照、独立图层和移开前景后的补画。默认让角色已有的头发、裙摆、袖口、眼皮、瞳孔和手臂动起来。可以回复「通过，按默认」，也可以指定「龙眼常睁，周期性发光」。
4. **制作动画。** 按确认的动作出首版，在交付尺寸下看发梢、衣摆或领带相对身体的飘动。循环成片默认配同版全画幅 GIF，打开实际导出的文件原速连播三圈。返修时用同一时刻的画面对照。[动画检查与回放](svg-live2d/references/04_动画.md#检查)

使用便携版时，解压即可运行两个审核阶段和渲染工具。独立安装轻量技能或从源码运行时，准备 Node.js 20+、Chrome 或 Edge、FFmpeg 和 Python，在 `template/` 运行 `npm install`，并安装 NumPy、OpenCV、Pillow、contourpy。[动画参数说明](svg-live2d/references/04_动画.md)

维护者可在 Windows x64 上用 Python 3.13+ 运行 `python toolkit/build_windows.py --output svg-live2d-toolkit-windows-x64.zip` 重建发行包。构建时下载并校验固定版本，成品可在离线机器上运行。[运行库清单](toolkit/windows-x64.json) · [第三方许可及对应源码](toolkit/THIRD_PARTY.md)
