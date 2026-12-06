# 导出姿态与动画

编辑器的「导出画面与动画」可以下载当前姿态或指定时刻的透明 PNG、独立姿态 SVG、带清单的 PNG 帧序列 ZIP 和动画 GIF。选择序列格式后填写秒数范围、帧率、画幅以及是否额外保留终点。导出在独立的工程快照和指定画幅中求值，原窗口的时间指针、选择、撤销记录和 SVG 编辑源可以继续使用。

```powershell
node studio/cli.mjs export-media studio/examples/mouse-head.svgrig.json ./mouse-pose.png --width 276 --view 240 170 552 400 --time 1.02
node studio/cli.mjs export-media studio/examples/mouse-head.svgrig.json ./mouse-pose.svg --width 480 --time 1.02
node studio/cli.mjs export-media studio/examples/export-evidence/sleeve.svgrig.json ./sleeve-frames.zip --width 192 --height 144 --start 0 --end 1 --fps 8 --include-end
node studio/cli.mjs export-media studio/examples/export-evidence/sleeve.svgrig.json ./sleeve.gif --width 192 --height 144 --start 0 --end 1 --fps 8 --loop
node studio/cli.mjs svg studio/examples/export-evidence/sleeve.svgrig.json ./editable-source.svg
```

本地命令依赖 Node、Python、Playwright 与 Chrome，输出写入临时目录后一次发布。目标文件名已存在时会报错。离线 HTML 执行四种导出均使用浏览器内置能力和包内代码。原有的 `node studio/cli.mjs render 工程 影片.mp4 --fps 24` 使用 FFmpeg 编码 H.264。静态画面使用 RGBA；只有源图或显示部件绘制的背景才携带颜色。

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
