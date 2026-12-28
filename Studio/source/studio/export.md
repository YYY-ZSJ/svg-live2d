# 导出姿态与动画

## 从当前工程独立交付

打开顶栏「导出动画」。最上方的四个按钮会直接下载**当前已提交的改动**，无需先将编辑稿写回磁盘，无需安装其他动画编辑器。要保留操作历史与工作区状态，另点「保存工程」留一份 `.svgrig.json`。这些交付副本包含可读取的模型数据和使用的本机资源，分享前请检查素材。

| 按钮 | 下载物 | 适用场合 |
|---|---|---|
| 发布交互页 | `.html` | [播放、换装、叠动作](Web运行库.md#直接发布一个交互网页) |
| 分场剪辑 | `.scene.html` | [从当前模型建立影片](分场剪辑.md)，打开后可加演员、字幕、声音和镜头 |
| 本机直播台 | `.stream.html` | [试播、接本机参数和录动作](直播面捕.md)，设备默认关闭，摄像头识别模型按需从本地选择 |
| Web 运行库 | `.sdk.zip` | [独立 HTML、模型和 JS 模块](Web运行库.md#模块接入)，解压后打开 `index.html`。含两个 Phaser 接入模块，使用这些模块时才需自备引擎 |

下方「文件与采样」初次打开为透明 PNG。需要往 Spine 迁移时再点「逐帧保真」或「可编辑骨架」，核对采样设置后点「导出文件」。返回编辑再打开会保留选择。四个独立下载按钮不使用下方采样设置。

[断网回归](test_workspace_export.py)会先新增绘片，再对照浏览器下载和命令行输出。三份 HTML 与运行库内的每个文件都按完整字节比较，再实际打开、定位、检查设备状态并启用十个 WebGL 实例。可在 `studio` 下执行 `python -B -X utf8 test_workspace_export.py ../.out/workspace-export-check`，请使用新的输出目录。

## 画面与音频

编辑器的「导出画面与动画」可以下载透明 PNG、姿态 SVG、PNG 帧序列、动画 GIF、WAV 和 [Spine 4.2 动画包](#spine)。选择序列格式后填写秒数范围、帧率、画幅以及是否额外保留终点。导出在独立的工程快照和指定画幅中求值，原窗口的时间指针、选择、撤销记录和 SVG 编辑源可以继续使用。

```powershell
node studio/cli.mjs export-media studio/examples/mouse-head.svgrig.json ./mouse-pose.png --width 276 --view 240 170 552 400 --time 1.02
node studio/cli.mjs export-media studio/examples/mouse-head.svgrig.json ./mouse-pose.svg --width 480 --time 1.02
node studio/cli.mjs export-media studio/examples/export-evidence/sleeve.svgrig.json ./sleeve-frames.zip --width 192 --height 144 --start 0 --end 1 --fps 8 --include-end
node studio/cli.mjs export-media studio/examples/export-evidence/sleeve.svgrig.json ./sleeve.gif --width 192 --height 144 --start 0 --end 1 --fps 8 --loop
node studio/cli.mjs svg studio/examples/export-evidence/sleeve.svgrig.json ./editable-source.svg
```

本地命令依赖 Node、Python、Playwright 与 Chrome，输出写入临时目录后一次发布。目标文件名已存在时会报错。离线 HTML 使用浏览器内置能力和包内代码。原有的 `node studio/cli.mjs render 工程 影片.mp4 --fps 24` 使用 FFmpeg 编码 H.264。静态画面使用 RGBA，只有源图或显示部件绘制的背景才携带颜色。

使用 `node studio/cli.mjs serve 工程.svgrig.json 4173` 启动本机 Studio。在浏览器打开终端给出的地址，「导出画面与动画」默认采用**本机舞台合成**。命令行 `export-media` 也默认使用这个方式。每一帧在禁止联网和脚本的独立 SVG 文档中按输出尺寸合成，再送入 PNG、帧序列、GIF 或视频编码器。当前姿态可包含尚在预览的改稿。文件命令省略姿态和时间时读取上次保存的姿态或动画停帧。输入 `--time` 可明确覆盖该时刻。

直接双击便携 HTML 时使用**浏览器分块**，无需本机服务。导出 PNG 前可以点「预览 PNG」查看该尺寸的实际输出。等价命令选项是 `--rasterizer tiled`。老工程的整画布对照可用 `--rasterizer canvas` 重放。桌面软件光栅化的分块尺寸和相邻纹素边界来自 Chromium 的实现。不同浏览器、图形后端和复杂局部蒙版需要分别核对。[Chromium 分块尺寸](https://chromium.googlesource.com/chromium/src/+/HEAD/cc/layers/tile_size_calculator.cc) · [边界与内部绘制范围](https://chromium.googlesource.com/chromium/src/+/HEAD/cc/base/tiling_data.cc)

渐变发束在 1024×1024 全画幅和 517×409 裁片的八个姿态上，便携 PNG 与原生舞台逐像素一致。Chibi Neko 围巾的 576×640 循环，49 帧便携 PNG 与舞台、舞台与两种原画绘序按选区合成的参照，最大预乘通道差均为 2/255。0.375 秒的本机 Studio 与 CLI 停帧逐像素相同。编辑 SVG 和工程保留真实路径。为使相邻绘片的局部交换在同一输出坐标中合成，激活时的姿态 SVG 可包含两份派生 SVG 图像资源。[同条件回放与使用边界](examples/export-evidence/scarf-orders/README.md)

```javascript
const png = await studio.exportMedia({format:'png', width:480, time:1.02});
const svg = await studio.exportMedia({format:'svg', width:480, pose:{yaw:8,pitch:2,blink:.5}});
const clip = await studio.exportMedia({format:'gif', width:256,start:0,end:1,fps:24,loop:true});
```

`width` 或 `height` 只指定其中一个时，另一边按 `view` 的比例计算。`view:[x,y,w,h]` 或 `--view x y w h` 以原 SVG 用户坐标指定取景框。显式取景时，原生停帧和动画按 `xMidYMid meet` 等比居中，与同尺寸原生校样一致。画幅比例不同时，取景框外的原画不会进入留白。边界向内取到最终画幅的完整像素，超采样沿用同一边界。PNG 和停帧 SVG 留白透明，MP4 留白使用影片底色。取景框内没有完整像素时，请提高输出尺寸或调整取景框。省略 `view` 保留原全幅显示。`studio.replay`、`studio.auditMotion` 首个视窗的可见性检查和原生 AI 校样也区分省略取景和显式取景。根节点已有变换、遮罩或[原稿裁切路径](https://www.w3.org/TR/css-masking-1/#ClippingPaths)时，显式取景可能会把被摄画面作为一份独立的矢量 SVG 嵌入 `image`。这样可以保留原来的根坐标、样式选择器和超采样前的 CSS 尺寸。此类停帧文件的绘片 ID 位于内层文档，要继续编辑请保留工程。`--stage` 的构图由专用页决定，`spine-rig` 的骨骼贴图也不套用这层裁切。

动画时间会通过同一运行时计算参数、骨骼、遮挡与惯性，`pose` 用于显式给定手动姿态。返回的数据为浏览器 Blob。输出的 SVG 保留停帧中的矢量、渐变、mask、片段引用与已绑定的外观，矢量编辑源与完整绑定另存于原工程。`source.svg` 或工具栏「导出 SVG」用于继续编辑原 SVG。工程内已登记的图片和字体嵌入派生成品。依赖本机安装字体的文本在其他机器上的字形可能不同。外置 use、外链样式表、独立运行的 SVG 动画须先在源中处理，导出会提示具体问题。

PNG 序列默认按 `[start,end)` 采样。第一张叫 `frame-000001.png`；`frames.json` 保留每帧精确秒数、显示时长、画幅、工程版本和采样设置。开启「额外保留区间终点帧」会增加一张终点静帧，并给它一帧的显示时长。连续循环播放宜使用默认半开区间。

在成片里发现动作穿帮时，优先用零起帧号取片段。`--frames 11 12` 只取第 11 帧。`--frames 12 20` 紧接其后，止于第 19 帧。两段都要沿用成片帧率，支持 `--fps 60` 和 `--fps 30000/1001`。例如在仓库根目录执行

```powershell
node studio/cli.mjs export-media studio/examples/export-evidence/sleeve.svgrig.json f11.mp4 --fps 30000/1001 --frames 11 12 --frame-cache .out/sleeve-png
node studio/cli.mjs export-media studio/examples/export-evidence/sleeve.svgrig.json f12-19.wav --fps 30000/1001 --frames 12 20
```

这个区间可用于 MP4、WAV、PNG 序列、GIF 和 Spine 逐帧包。浏览器接口使用 `frameRange:[11,12],fps:30000/1001`，MP4 仍由本机命令编码。选区只接受整帧，末帧按工程时长截短。超出工程或混用秒数、姿态、额外终点会报错。画面的采样时刻来自整片帧号，MP4 视频包和 WAV 混音均沿用 48 kHz 原始边界。相邻 WAV 去掉各自文件头后，PCM 可逐样本衔接。独立编码的 AAC 可能带编码延迟，交付长片时可借助同一缓存整片编码一次。GIF 仍受百分之一秒的延时精度限制。[采样时钟](test_export_movie_clock.mjs) · [实际文件验证](test_export_movie_stream.py) · [FFmpeg 时间戳设置](https://ffmpeg.org/ffmpeg-bitstream-filters.html#setts)

用秒数分段时让前段的 `end` 与下一段的 `start` 完全相同。**PowerShell 中给长小数加引号**，例如 `--start "0.49" --end "0.5066666666666667" --fps 60` 只取一帧。不加引号时，终点可能在程序收到前被舍入成 `0.506666666666667`，多出极短的尾段。PNG 会保留实际落在终点前的采样。MP4 以 48 kHz 为时钟，末帧无法分到一个采样间隔时会报错。先核对传入的数字，再决定要不要延长片段。

GIF 使用逐帧调色板与二值透明度，alpha 达到 128/255 时写入颜色。每帧提供最多 255 个不透明颜色并为透明留出一个索引。将累计帧时刻舍入到百分之一秒以分配各帧间隔；能稳定播放的单帧最短间隔为 0.02 秒。用半透明材质做局部复合时可使用 PNG 序列保留完整 alpha。GIF 的循环设置默认取工程值，也可用 `--no-loop` 单次播放。四种图形输出均不包含音轨。[GIF89a 格式说明](https://www.loc.gov/preservation/digital/formats/fdd/fdd000133.shtml)

## 中断后继续出片与局部改稿

原生 SVG 单角色 MP4 可显式给出 `--frame-cache`。例如在仓库根目录导出织金袖，原工程保持不变。中断后再次执行，沿用同一个缓存目录，选择一个尚未存在的输出名和进度文件名。

```powershell
node studio/cli.mjs export-media studio/examples/export-evidence/sleeve.svgrig.json sleeve.mp4 --width 640 --fps 60 --supersample 2 --frame-cache ./local-frames --progress sleeve-job.json
node studio/cli.mjs export-media studio/examples/export-evidence/sleeve.svgrig.json sleeve-dark.mp4 --width 640 --fps 60 --supersample 2 --frame-cache ./local-frames --background 122238
```

每个时刻仍按原顺序计算参数、物理和遮挡。已经拿到同一张 SVG 时，复用校验过的无损 PNG。改变键、裁片或纹理后，以每帧实际生成的 SVG 为准。相邻重复帧会直接使用上一张，省去一次磁盘查询。FFmpeg 每次重新混音、合底色并编码整个片段。已有的半截 MP4 不能作为缓存使用。

[实测改稿与续跑](roadmap-evidence/movie-reuse.json)从接星的 2.4 秒出到 2.9 秒。第 11 张后中断，人为截断一份。重跑复用 10 张。抬臂只改一个键，再出片时重画 17 张，其余 13 张复用。原版与改稿分别同从零导出的文件逐字节一致。

- 成功回执的 `frameCache` 给出从磁盘复用的 `hits`、新写的 `written`、校验失败的 `invalid` 和新写字节数 `bytesWritten`。坏记录会重画。文件用同目录临时文件写完替换，缓存不写入工程或发行包。
- 缓存默认关闭。仅用于本机，使用者需预留无损帧的磁盘空间。换电脑、安装了不同的字体或切换系统显示配置时改用新目录。软件版本、浏览器版本、光栅方式和采样倍率有相应的独立标识。缓存里有可见原画，像原稿一样保管，出片复核后可单独清理。
- 外接 `--stage`、动态图片或无法确认静止的图片不支持这项复用。分场片使用[分场长片的续渲流程](分场剪辑.md#长片断点续渲)。

## 复查独立页面的第一段动作

默认自动播放时，页面先显示初始姿态，再启动播放时钟和已启用的声音。此时仍能暂停或拖动。用 `?time=0` 或 `?time=0.125` 可直接停在指定时刻，独立发布页追加 `&autoplay=1` 可从该位置播放。缺少首屏绘制计时接口的浏览器从下一次刷新起步。若浏览器支持计时却迟迟没有回执，等待上限为 2.5 秒。

在仓库根目录或解压包的 `source` 目录用 [重建脚本](verify_portable_opening.py) 检查公开琥珀的首次转眼、恢复播放和导出时钟。需要 Node.js、Python 3.11 及以上、Playwright 和 Chrome。

```powershell
python -B -X utf8 studio/verify_portable_opening.py ./opening.json
```

脚本会在临时目录按配方生成工程和参数动作，核对摘要，并为每个入口重新启动离线浏览器。记录里的 `maxStep` 依次是最大进度步长、起点和终点，`lookSamples` 是转眼区间内的刷新回调次数。它们会随机器负载变化。要核对同版本的六份交接文件，可追加 `--delivery 交接目录`，需要 ffprobe。另加 `--compare` 会比较 `d880311` 和 `df84f55`，仅适用于含这两个提交的完整仓库或从相应项目 Git bundle 恢复的仓库。普通解压版用上面的默认命令即可。

[同一配方的两版实测](roadmap-evidence/opening-clock.json) 中，普通预览首次从 0.227 秒跳到 0.634 秒，错过了转眼。修订后这次观测的最大步长为 0.012 秒。检查交接目录时，工程、参数动作和三个页面与重建结果按字节核对，影片另记文件摘要和解码帧数。测试不会重编码影片。

## 配套本机画面页

如果工程保存参数和节拍，外观由另一个本机页面绘制，可先用同一页出图，再导出视频。打开[观星仪](examples/observatory-stage.html)，移动指针转向、按下闭合。在仓库根目录用 PowerShell 执行以下命令，借用[水晶精灵](examples/crystal.svgrig.json)的四条参数轨。第二条命令把 1.01 秒吸附到已有的 1 秒转向键，保存独立副本。只想试算时去掉 `--out adjusted.json`，查看 `compare.png` 后再决定是否写入。请为每次运行选择新的文件名。

```powershell
$s = 'studio/examples/observatory-stage.html'
$m = 'studio/examples/crystal.svgrig.json'
'{"times":[0,0.5,1,1.5,2.5,3.1]}' | node studio/cli.mjs ai $m see - --stage $s --sheet look.png --matte both --brief
'{"keys":{"snap":0.02,"params":{"yaw":[[1.01,9]]}},"expect":[{"at":1,"values":{"yaw":9}}],"times":[0.5,1,1.5]}' | node studio/cli.mjs ai $m do - --stage $s --sheet compare.png --out adjusted.json --brief
node studio/cli.mjs export-media adjusted.json dial.mp4 --width 512 --fps 30 --supersample 2 --progress render.json --stage $s --background 11253E
```

- `--stage` 只接受操作者明确指定、自己信任、资源全部内嵌的本机 HTML。Studio 会离线运行该页脚本，导出时使用与播放器隔开的沙箱。工程文件无法指定要执行的页面。成功回执含源工程、画面页和实际输出的 SHA-256，画面页保持独立。
- [接口约定](AI制作.md#用本机角色页出校样)中的 `window.studioProof(frame)` 返回指定尺寸的 HTML 画布，可用异步函数。Studio 求出每帧的姿态和时间，传入的 `width`、`height` 已计入超采样，按 `region` 裁切绘制。导出首帧及单帧的 `stepSeconds` 为 0，后续帧给出相邻采样时刻的秒差。独立校样不传该字段。依赖惯性的画面要在首帧按起始时刻初始化，跳转检查与连续播放可能不同。
- 适用于 PNG、PNG 序列、GIF、MP4 与 `spine-frames`。请勿同时给 `--rasterizer`。要保留可编辑骨骼或矢量结构，请从原生绑定导出。已经合成的影片转逐帧包时保留原画面，去掉 `--stage`。
- MP4 需要本机 FFmpeg。音轨使用工程同一时间段的立体声混音，无声音的区间输出静音。H.264 无透明通道，默认将透明区合到白底，`--background 11253E` 可指定六位 RGB 颜色，含 `#` 时用引号包住。此选项也适用于原生 SVG 的 MP4。PNG 仍保留透明通道。

[复核记录](roadmap-evidence/visual-export.json)包含观星仪的取样、专属角色页的前后误差、编码底色和实测范围。待处理页面应只含可信脚本。命令执行前请保留原件。

## 细线与半透明边缘

在「导出动画」选择「超采样」。默认原尺寸。2× 和 4× 在每边分别增加一倍和三倍采样，按每个输出像素 4 或 16 个样本合并，交付宽高和采样时刻保持不变。适用于 PNG、PNG 序列、GIF、逐帧动画包和命令行 MP4。图集倍率仍用图集设置。SVG、可编辑骨架和纯音频不使用这一档。GIF 最后仍采用二值透明度。

```powershell
node studio/cli.mjs export-media studio/examples/export-evidence/sleeve.svgrig.json ./sleeve-fine.png --width 960 --time 0.4 --supersample 2
```

脚本调用 `studio.exportMedia({format:'png',width:960,time:0.4,supersample:2})`。使用高精度时，带宽高的内部画幅同样受单边 16384 和总面积 64 Mi 像素的限制。1920 × 1080 可以用 4×，3840 × 2160 可用 2×。画面越大、采样越多，时间与显存或内存开销越高。可以先预览一个细线最多的关键帧。

在大画幅上重新求绘片、遮罩和网格归属，再分带做[面积平均](https://www.pbr-book.org/4ed/Sampling_and_Reconstruction/Image_Reconstruction)。颜色先乘以透明度，在 Canvas 的 sRGB 通道内求和，最后按总 alpha 恢复可见颜色。参照 [W3C 预乘颜色合成](https://www.w3.org/TR/compositing-1/#simplealphacompositing)。源图中按屏幕像素固定的描边和视窗样式可能因采样画幅变大而改变，需要对照检查。超采样不能恢复缺失的图层或保证每条亚像素细线都能穿过指定透明度。

`python -B -X utf8 -m unittest test_supersample` 用独立放大 PNG 与 NumPy 预乘积分核对浏览器分块、整画布、本机舞台、帧序列和界面导出。五组实测 alpha 最大差 0.5/255，预乘通道最大差 1.35/255。另测导出取消、重试、倍率越界、GIF 和逐帧包。分场的[镜头和透明视频](分场剪辑.md#缩放预览与旋转网格)也使用相同的像素合并。

## 验收

编辑器还可以输出项目主轴的 48 kHz 立体声混音 WAV。文件命令支持原声与同一画面运行时合成的 H.264/AAC 视频，测试覆盖含部分末帧的指定区间、反向声音层与多层叠加。[有声输出与复现命令](performance.md)

```powershell
python -X utf8 studio/test_export_media.py ./导出验收
python -B -X utf8 studio/test_export_display.py ./舞台导出对照
python -X utf8 studio/test_export_codec.py
```

在 192×144 的四三角片曲面上，测试了现有路径、带变换的姿态、渐变、73% 不透明度、裁剪、遮罩和已登记的位图。独立打开姿态 SVG 后，输出和运行时的可见预乘 RGBA 逐像素相同。包含终点的 9 张 PNG 也逐像素相同。GIF 在 Pillow 独立解码为 8 帧，合计 1 秒，所有像素的二值 alpha 正确；不透明色的平均通道误差峰值约为 0.91/255。另用两张 256×160 的多色帧迫使 LZW 多次重置字典，在可精确表示的调色板内的解码结果与原 RGBA 完全相同。[可编辑衣料工程](examples/export-evidence/sleeve.svgrig.json) · [静态 SVG](examples/export-evidence/pose.svg) · [透明 PNG](examples/export-evidence/pose.png) · [帧序列](examples/export-evidence/frames.zip) · [GIF](examples/export-evidence/take.gif) · [数值记录](examples/export-evidence/media.json)

<a id="spine"></a>
## 把成品带进 Spine 4.2

在 Studio 选择「打开 SVG 或工程」，打开 `.svgrig.json`，点击顶栏「导出动画」。选择下方任一模式，核对画幅、时长和预计帧数，再点「导出文件」。按 Esc 或点击「返回编辑」可回到原来的工具位置。也可从右侧「导出画面与动画」进入。做循环通常不用勾选终点帧，勾选后会把终点姿态额外保留一帧。

已有视频、GIF 或 Studio PNG 序列时，先在 v0.2.0 Windows x64 套件根目录运行 `setup-windows.cmd`，再双击 `Studio/成片转Spine.cmd` 选择文件。也可以把文件拖到该入口，在源文件旁生成 `.spine-frames.zip`，保留已有文件。网页版不含这个命令。

开发者用 `studio/release.py` 单独构建的内核包将 `成片转Spine.cmd` 放在根目录。运行该包的转换器需要 Python 3.11+、Pillow、Node.js 22+，文件选择窗口需要 Tk，视频和 GIF 还需要 FFmpeg 和 ffprobe。

| 输出 | 适合的用途 | 需要留意 |
| --- | --- | --- |
| 逐帧保真 `spine-frames` | 按时间切换完整 PNG，保留选定采样画面的颜色与透明度，包括遮挡、眼睑和材质结果 | 整幅画面共用一个插槽。每帧一张图，长动画和高分辨率会占用较多显存 |
| 可编辑骨架 `spine-rig` | 独立部件 PNG、骨骼层级、插槽、变换、透明度和双色键。可映射的网格还会保留顶点权重与变形键 | 需要分层或绑定工程。约束和物理按采样结果写入，动态遮挡、裁剪、滤镜、材质、眼睑路径和换装控制可能有差异。查看清单的 `layers` 和 `warnings`，保留原工程 |

要保留原有动作分组、事件、皮肤及可编辑的轨道，先看[外部格式交换](interop.md#spine-42-骨架与时间轴)的映射与损失清单。骨架 ZIP 采样所选时段的最终动作，适合拿到部件后继续调整。

选择可编辑骨架，导出后点击「核对本次导出」。左栏是原画，中栏是由成品骨骼、槽位、绘序、变形键和分件贴图重画的结果，右栏显示放大四倍的最大通道差。可在弹窗里改选逐帧保真。ZIP 中 `rig-check.png` 和 `manifest.json → motionCheck.proof` 保留同一组图片和各行数据。时间相对导出起点，选取首末帧、四等分位置与位移、透明度、变色部件数和顺序变化数的峰值，重复帧合并。图像缩到长边最多 320 像素，按预乘 RGBA 计算平均绝对差和超过 16 个色阶的像素数。细节需在目标环境复查。

双色保留明暗两端。线性光校色与 sRGB 两端着色的响应曲线不同。导出器按可见纹素与透明度拟合，列出部件、最差采样色阶误差和时刻。嵌套网格先在内层补点，再通过所有父层求最终位置，最多加密三轮。局部变形丢失、世界坐标、绘序或颜色键不符会拦截，眼睑、动态遮挡及组合混合等需要复核的情况会列出名称。若只有颜色在动，仍保留为可编辑的颜色轨道。参见 [Spine 插槽颜色与双色](https://esotericsoftware.com/spine-slots)及 [JSON 格式](https://esotericsoftware.com/spine-json-format)。

分别解压到不同目录。在 Spine 4.2 主菜单选择「导入数据」，选 `skeleton.json`，保持缩放比例为 1。图像目录指向同级 `images/`，播放 `animation`。要继续编辑，可在 Spine 里保存为 `.spine` 工程。运行库加载同目录的 `skeleton.json` 和 `skeleton.atlas`，保留原目录结构。循环由播放器设置。包中不含音轨，需要时从 Studio 单独导出 WAV。

### 命令行批量转换

在仓库根目录运行以下命令。也可以将前两条的输入改为 Studio 打包的单文件 HTML，转换器只读取其中的工程快照。

```powershell
node studio/cli.mjs export-media studio/examples/creation-evidence/stilg4r.svgrig.json neko.frames.zip --format spine-frames --width 576 --height 640 --fps 12
node studio/cli.mjs export-media studio/examples/creation-evidence/stilg4r.svgrig.json neko.rig.zip --format spine-rig --width 576 --height 640 --fps 12
node studio/cli.mjs export-media studio/examples/creation-evidence/stilg4r.mp4 movie.frames.zip --format spine-frames
node studio/cli.mjs export-media studio/examples/export-evidence/frames.zip sleeve.frames.zip --format spine-frames
```

已有 MP4、WebM、GIF 或 Studio PNG 序列 ZIP 时，只使用 `--format spine-frames`。已有成片使用其原始尺寸和逐帧时间，不接受另设帧率、区间或尺寸。PNG 序列需含原始 `frames.json`，贴图字节原样复制。视频与 GIF 需要 FFmpeg 和 ffprobe，透明 VP8/VP9 还需 libvpx。视频保留解码后的 8 位 RGBA，无法找回压缩前或 HDR 的原始信息，也无法从合成画面恢复被遮挡的部件与原始骨骼。

### 自检

```powershell
python -B -X utf8 -m unittest discover -s studio -p "test_spine*.py"
python -B -X utf8 studio/test_spine_package_official.py --online neko.frames.zip movie.frames.zip
python -B -X utf8 studio/test_spine_package_official.py --online --project studio/examples/creation-evidence/stilg4r.svgrig.json neko.rig.zip
```

`--online` 下载并核对固定版本 Spine Core 4.2.22 的 SHA-512，验收时从临时目录读取。离线可改用 `--assets 目录` 提供相同的 `spine-core.tgz`。测试覆盖图集、附件、时间、几何、槽位颜色和透明度，未在商业编辑器中验收。不同渲染器、过滤及色彩管理会影响最终显示。

参考 [Spine 导入数据](https://zh.esotericsoftware.com/spine-import) · [JSON 格式](https://zh.esotericsoftware.com/spine-json-format) · [图集格式](https://esotericsoftware.com/spine-atlas-format)
