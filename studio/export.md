# 导出姿态与动画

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

`width` 或 `height` 只指定其中一个时，另一边按 `view` 的比例计算。`view:[x,y,w,h]` 以原 SVG 用户坐标指定裁切和相机区域。动画时间会通过同一运行时计算参数、骨骼、遮挡与惯性；`pose` 用于显式给定手动姿态。返回的数据为浏览器 Blob。输出的 SVG 保留停帧中的矢量、渐变、mask、片段引用与已绑定的外观，矢量编辑源与完整绑定另存于原工程。`source.svg` 或工具栏「导出 SVG」用于继续编辑原 SVG。工程内已登记的图片和字体嵌入派生成品；依赖本机安装字体的文本在其他机器上的字形可能不同。外置 use、外链样式表、独立运行的 SVG 动画须先在源中处理，导出会提示具体问题。

PNG 序列默认按 `[start,end)` 采样。第一张叫 `frame-000001.png`；`frames.json` 保留每帧精确秒数、显示时长、画幅、工程版本和采样设置。开启「额外保留区间终点帧」会增加一张终点静帧，并给它一帧的显示时长。连续循环播放宜使用默认半开区间。

GIF 使用逐帧调色板与二值透明度，alpha 达到 128/255 时写入颜色。每帧提供最多 255 个不透明颜色并为透明留出一个索引。将累计帧时刻舍入到百分之一秒以分配各帧间隔；能稳定播放的单帧最短间隔为 0.02 秒。用半透明材质做局部复合时可使用 PNG 序列保留完整 alpha。GIF 的循环设置默认取工程值，也可用 `--no-loop` 单次播放。四种图形输出均不包含音轨。[GIF89a 格式说明](https://www.loc.gov/preservation/digital/formats/fdd/fdd000133.shtml)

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

已有视频、GIF 或 Studio PNG 序列时，在 Windows 双击完整 Studio 发行包根目录的 `成片转Spine.cmd` 选择文件，也可以把文件拖到该入口。拖入时会在源文件旁生成 `.spine-frames.zip`，保留已有文件。转换器需要 Python 3.11+、Pillow、Node.js 22+，文件选择窗口需要 Tk，视频和 GIF 还需要 FFmpeg 和 ffprobe。

| 输出 | 适合的用途 | 需要留意 |
| --- | --- | --- |
| 逐帧保真 `spine-frames` | 按时间切换完整 PNG，保留选定采样画面的颜色与透明度，包括遮挡、眼睑和材质结果 | 整幅画面共用一个插槽。每帧一张图，长动画和高分辨率会占用较多显存 |
| 可编辑骨架 `spine-rig` | 独立部件 PNG、骨骼层级、插槽、变换和透明度关键帧。可映射的网格还会保留顶点权重与变形键 | 需要分层或绑定工程。约束和物理按采样结果写入，动态遮挡、裁剪、滤镜、材质、眼睑路径和换装控制可能有差异。查看清单的 `layers` 和 `warnings`，保留原工程 |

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

`--online` 下载并核对固定版本 Spine Core 4.2.22 的 SHA-512，验收时从临时目录读取。离线可改用 `--assets 目录` 提供相同的 `spine-core.tgz`。测试覆盖图集、附件、时间和几何数据，未在商业编辑器中验收。不同渲染器、过滤及色彩管理会影响最终显示。

参考 [Spine 导入数据](https://zh.esotericsoftware.com/spine-import) · [JSON 格式](https://zh.esotericsoftware.com/spine-json-format) · [图集格式](https://esotericsoftware.com/spine-atlas-format)
