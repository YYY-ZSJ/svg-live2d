# 当前画面与默认导出

从 Studio 选择「导出画面与动画」可输出当前停帧、临时姿态或正在预览的改稿。先播放或拖动时间轴，再手动预览姿态时，导出采用当前显示的参数和求值上下文。保存动画停帧后重新打开，本机命令省略 `--time` 时读取保存的时间。序列和视频仍按填写的时间区间采样。

| 入口 | 默认画面来源 | 本轮实测 |
|---|---|---|
| 本机 Studio、命令行 | 按输出分辨率打开独立 SVG，由本机 Chrome 合成透明帧。编辑器、播放器和静态导出都用同一份工程求值 | Chibi Neko、Chibi boy01 各 25 个姿态。默认 PNG 序列与独立舞台截图的预乘 RGBA 最大差均为 0/255 |
| 双击便携 HTML | 浏览器解码姿态 SVG，按桌面软件合成器的分块边界输出。「预览 PNG」显示同一格式、尺寸和姿态下实际生成的图片 | 渐变发束两个画幅共八个姿态和一个五帧序列逐像素一致。完整鞋带角色 0.375 秒吻合。完整围巾角色同一时刻有差异 |

**渐变发束。** 用原来的整画布方式重放时，正极限全幅有 2,837 个像素的预乘通道差超过 2/255，峰值 73/255。517×409 裁片对应 1,150 个像素和 60/255。比较固定相机、幅度、输入轮廓和动作时间。图中从左到右依次是原生舞台、原整画布导出、当前便携导出。框取原输出 64×64 像素，以相同倍率放大。[局部图](edge.png) · [五帧 ZIP](crop.frames.zip)

**Chibi Neko 围巾。** 便携 PNG 在嵌套蒙版和局部绘序生效时仍与舞台相差最多 139/255，有 8,337 个像素超过 8/255。把完全相同的姿态 SVG 在同一浏览器内作为独立文档和图片分别打开，也能复现差异。「本机舞台合成」使用独立文档，便携版可以先看输出预览。图中依次是舞台、便携输出、本机默认输出。[同姿态局部](scarf.png) · [全部像素统计、浏览器版本和工程摘要](checks.json)

**完整角色制作。** 两份角色重跑了从原始 SVG 导入、局部归属确认、骨骼与参数绑定、修改控制点与样式，到保存重开、读出独立姿态 SVG、导出 PNG 序列和 H.264 的流程。保留了旧整画布与旧回放的同条件对照，并增加独立舞台截图作为本机默认导出的参照。两段视频均为两秒、24 帧。素材和人工初始化沿用原来的创作样本。[围巾 MP4](stilg4r.mp4) · [鞋带 MP4](allorge.mp4) · [本次制作结果](creation.json) · [原始工程及作者来源](../../creation-evidence/README.md)

```powershell
python -B -X utf8 studio/test_export_display.py ./舞台导出对照
python -B -X utf8 studio/test_export_media.py ./常用格式对照
python -B -X utf8 studio/test_creation_chain.py ./完整角色制作对照
node studio/cli.mjs serve studio/examples/creation-evidence/stilg4r.svgrig.json 4173
```

像素误差按 8 位预乘 RGBA 计算，涵盖颜色和透明度。导出图像按目标像素生成覆盖区。另测宿主浏览器设备像素比 1 和 2。软件分块尺寸见 Chromium 源码。此处的材质与图像结论限于记录的浏览器、画幅、姿态和素材。[Chromium 软件图块规格](https://chromium.googlesource.com/chromium/src/+/HEAD/cc/layers/tile_size_calculator.cc) · [完整分块范围](https://chromium.googlesource.com/chromium/src/+/HEAD/cc/base/tiling_data.cc)
