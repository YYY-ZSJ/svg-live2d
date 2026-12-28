# 混合图元跟着网格动

在仓库根目录运行，输出使用新文件名。第一条给[灯笼原画](lantern.svg)加一笔弯曲并回位。第二条给[已有滑轨](../ai-ribbon.svgrig.json)加上跟随夹头的布面和局部摆动。第三条用本机 Chrome 对照透明边界。

```powershell
node studio/cli.mjs ai studio/examples/mesh-shapes/lantern.svg do studio/examples/mesh-shapes/bend.json --out lamp.json --brief
node studio/cli.mjs ai studio/examples/ai-ribbon.svgrig.json do studio/examples/mesh-shapes/ribbon.json --out silk.json --brief
node studio/cli.mjs ai lamp.json see --audit --sheet review.png --matte both --report audit.json --brief
```

从 [bend.json](bend.json) 换成自己的稿时，选要一起移动的外层组。六个数字依次是原画中的中心、两个作用半径和位移。笔刷在新建网格时选 `render: "path"`，已有网格保留原设置。有固定夹头时先看 [ribbon.json](ribbon.json) 的 `rig`，让布片跟着已有父骨移动，把笔刷限制在接头外。

## 读绘制诊断

在打包后的编辑页或播放器执行下面一行就能查看第 2 秒。返回值中的 `method` 代表当帧画法。

```js
studio.seek(2).modeling.meshes.lantern.rendering
```

| 当帧结果 | 应该检查的内容 |
| --- | --- |
| `source-affine` | 原件能用一套仿射变换表达，保留原生形状。 |
| `bezier-paths` | `paths` 包括可用曲线绘制的 `shapes` 个基本图元，`converted` 是当帧临时替换为 path 的个数。 |
| 同时有 `nativePaths` | 这些有 ID 的原生路径独立保留描边或渐变。看 `sampledPaths`、`sampledFaces` 和 `reason`，实际采样面按每条笔画分别累加。局部仿射也可能无需切片。 |
| `svg-sampling` | 整体保留原生 SVG 采样。先看 `reason`。如果是标签样式、动画引用、半透明、蒙版或原生描边，保留外观优先。若有翻折，先修权重或缩短动作。 |
| 无此字段 | 普通网格未请求曲线绘制。批渲染另有 `atlas-sampling`，不能用来判断 SVG 播放器的画法。 |

按 [SVG 2 基本图形](https://www.w3.org/TR/SVG2/shapes.html) 处理矩形圆角、直线边与填充闭合。组内实色圆、椭圆和圆角各用每象限四段三次曲线，属于近似。多边形与无描边折线按填充轮廓处理。限静态用户单位或 px。组内图元改变时，显示树暂用相同 ID、类、变换和绘序的 path，导出的变形单帧也可能含 path。静止、回退、撤销和重开均使用原画原件。绑定根自身是基本图元、原画含样式表或坐标受 CSS 控制时保留原件。匿名原生描边要局部采样需先给原件稳定 ID。无需删掉描边、渐变或透明度。

## 复核

```powershell
node --test studio/test_mesh_shape_path.mjs studio/test_mesh_bezier.mjs
python -B -X utf8 studio/test_mesh_shape_path.py .out/shape-review
python -B -X utf8 studio/test_mesh_path_editor.py .out/ink-review
```

[参考记录](result.json) 中两个动作按 24 fps 含终点共查 134 次，130 次曲线重绘，4 次全局仿射。每个图元沿浏览器原始轮廓取 512 点，用真实网格映射到峰值姿态，测到重绘轮廓的距离。折线细分容差 0.0001，实测单向最大距离小于 0.000075 个 SVG 单位。灯笼可点击灯芯、撤销、保存重开。变形 SVG 另开与播放器逐像素一致。

**画面边界**。原位和循环首尾无差，适用曲线重绘时浏览器抗锯齿会变。在四倍图上对比全量采样，按每像素预乘 RGBA 最大通道差计算，灯笼峰值 117、均值 0.111，丝带峰值 60、均值 0.031。CSS 标签选择器、行内几何、半透明、图元描边、引用、动画、百分比和翻折这八种回退则与显式采样逐像素一致。

**试作成本**。两条制作命令各调用一次，无需手动改点。按压紧的 JSON 请求及标准输出实测，不计路径、命令行固定文字、看图和复测。灯笼输入 137 字节、57 个 Token，回执 226 字节、72 个 Token。丝带输入 217 字节、87 个 Token，回执 248 字节、82 个 Token。使用本机 o200k_base 独立计数。首次试作只做笔刷，布面与移动夹头分离，加入父骨后 37 个时刻接点最大偏差为 0.00000082 个 SVG 单位。

**单笔对照**。发纹样例把一支笔改为渐变后仍有 14 支曲线，另外一支在两个极限姿态从原先的 21 和 22 面降至各 17 面，和完整原生采样无差。另测本机 624 条路径、1536 面的试跳工程，623 条保持曲线，唯一宽度 0.133333 的描边在三种尺寸、四个时刻均只用 51 面，原先需 60 或 61 面。单独隔离该原件的 12 次对照预乘 RGBA 峰值均为 0。此原画未随示例分发。可对自己的工程复测一条有稳定 ID 的原生路径，其他顶层绘制组可用 `--hide` 指定。

```powershell
python -B -X utf8 studio/test_native_layer.py 我的工程.json 组ID 笔画ID .out/line-check.json --times 0.5 1.5
```

### 原生笔触较多时

打开已有的曲线重绘工程，继续使用原来的 `render: "path"` 和校样命令。一次只看一个姿态的 `rendering`。`sampledPaths` 是需要原生采样的笔触数，`sampledFaces` 是实际绘片总数，`heaviest` 指明绘片最多的原件，便于用上面的单笔命令复查。共享的裁剪会被多笔引用，裁剪定义数和绘片数分别统计。

同一网格、同一父组、同一材料坐标变换的原生笔触可以共用同一个三角面的裁剪。点选仍返回各自的原件，调换尺寸导致绘片换面时一起更新点选区域。贝塞尔笔触按全部控点的凸包判断，保留尖角、描边和一个设备像素的余量。只有整个轮廓和填色都在同一条边外才排除此面。椭圆弧沿用浏览器边界框。遇到影响笔画选择的样式表或无法界定的描边，继续完整采样。

```powershell
python -B -X utf8 studio/test_shared_native_clips.py
```

[本机脱敏记录](native-clips.json) 含前后的绘片数、节点数、画幅和计时。双重旋转、外遮罩、半透明、带孔填色、圆头、方头、锐角和弧线均与逐笔全三角面采样逐像素核对，切换视口后从 21 面变成 23 面，再回到 21 面。另加横竖镜像、正负直角旋转与斜切，共 20 帧、6,793 次点选均与独立参照一致。若把整组强制改为另一种采样层级，在单独的旋转小样上仍可测到原有的边缘差异，0.08 秒时有 7 个像素预乘通道差超过 2，优化前后峰值均为 9。

试跳原稿在 602 × 960 上抽查 8 帧，绘片数从 60 或 61 减至 51，所有 PNG 与优化前逐字节一致。绯翼单角色独立测试采用 1920 × 1080 输出、2 倍采样，四帧 PNG 同样逐字节一致。第一帧 SVG 元素从 50,368 减至 28,924，裁剪定义从 9,364 减至 1,477。四帧累计从 20.86 秒降至 13.38 秒。各组只跑一轮，机器同时有其他渲染负载。该计时用于定位开销，未计入双人转场、背景、编码后传输或磁盘写入。
