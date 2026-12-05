# 鼠耳头部创作实例 · v1 历史记录

以下内容记录首次头部演示对应的能力与限制。当前软件和多角色工程从 [Studio 入口](README.md) 打开。

本地 SVG 头部创作实例。示例“鼠耳少女”包含完整的可编辑矢量源和头部绑定。编辑器、播放器和命令行读取同一种版本为 1 的 .svgrig.json 工程。离线 HTML 可直接用浏览器打开。多人或多程序同时操作同一文件时，使用本机会话。

直接试用可下载离线包，解压后打开 `编辑器.html`。包内附原始工程和保留了两步修改历史的内耳改稿。[下载离线包](https://github.com/YYY-ZSJ/svg-live2d/raw/refs/heads/main/examples/mouse-head-studio/mouse-head-studio.zip) · [回放与验证记录](../examples/mouse-head-studio/README.md)

## 打开和编辑

从仓库根目录执行，使用 Node.js 22 或更新版本。编辑和播放无需安装 npm 包。联动模式默认将每次已提交操作写回指定工程，建议对示例的副本操作。

~~~powershell
Copy-Item studio/examples/mouse-head.svgrig.json ./我的角色.svgrig.json
node studio/cli.mjs serve ./我的角色.svgrig.json 4173
~~~

浏览器打开 [编辑器](http://127.0.0.1:4173/) 或 [播放器](http://127.0.0.1:4173/player)。服务同时开放两个视图。停止服务后，工程保留在磁盘。也可生成两个可随身携带的独立页面。

~~~powershell
node studio/cli.mjs pack ./我的角色.svgrig.json 编辑器.html editor
node studio/cli.mjs pack ./我的角色.svgrig.json 播放器.html player
~~~

在编辑器中点选可见路径，或搜索路径 ID。“显示控制点”可在当前姿态下拖动选定点，也可输入源局部坐标后点击“应用坐标”。填充值接受颜色或已有的本地渐变引用。时间滑杆观察动画，姿态滑杆调整工程姿态，表面深度面板调整投影。离线页的“保存工程”下载包含历史和当前查看位置的工程，“打开工程”可重开。导出 SVG 保存完整可编辑静态源。打包的 HTML 内含生成时的文档快照。

## Codex 命令

~~~powershell
node studio/cli.mjs info ./我的角色.svgrig.json
node studio/cli.mjs points ./我的角色.svgrig.json native-path-626
node studio/cli.mjs live http://127.0.0.1:4173 studio/examples/ear-edit.json
'{"op":"undo"}' | node studio/cli.mjs live http://127.0.0.1:4173 -
'{"op":"redo"}' | node studio/cli.mjs live http://127.0.0.1:4173 -
'{"op":"pose","values":{"yaw":12,"pitch":-4,"blink":0.6}}' | node studio/cli.mjs live http://127.0.0.1:4173 -
'{"op":"transport","mode":"animation","time":1.02,"playing":false}' | node studio/cli.mjs live http://127.0.0.1:4173 -
~~~

也可以直接在文件上使用 apply、undo、redo。命令处理器与界面共用。批量命令失败时回滚整批，撤销后新建修改会截断重做分支。实时接口接受期望版本号，过期提交返回 HTTP 409。GET /api/project 读取可编辑工程，GET /api/state 读取版本和播放时钟，GET /api/events 通知已经连接的视图。编辑历史记录文档操作，播放和定位使用会话时钟。

~~~powershell
node studio/cli.mjs apply ./我的角色.svgrig.json studio/examples/ear-edit.json
'{"op":"surface-depth","id":"nose","value":60}' | node studio/cli.mjs apply ./我的角色.svgrig.json -
'{"op":"track","name":"roll","keys":[[0,0],[2,2],[5,0]]}' | node studio/cli.mjs apply ./我的角色.svgrig.json -
node studio/cli.mjs sample ./我的角色.svgrig.json 1.02
node studio/cli.mjs svg ./我的角色.svgrig.json 改稿.svg
node studio/cli.mjs observe ./我的角色.svgrig.json 局部.png --time 1.02
node studio/cli.mjs render ./我的角色.svgrig.json 动画.mp4 --fps 24
~~~

observe 与 render 会从此刻的源码和工程重新打包独立播放器。它们需要 Python、Playwright、Chrome，视频导出还使用 FFmpeg。CHROME 可指定 Chromium 路径，PYTHON 可指定 Python 路径。PNG 使用固定项目视口，H.264 在奇数边长处补齐一个像素。导出视频同时记录帧数、模型和播放器指纹及首尾比较。

## 导入、工程字段与求值

~~~powershell
python -X utf8 studio/import_svg.py 角色.svg 新角色.svgrig.json
node studio/cli.mjs pack 新角色.svgrig.json 新角色.html editor
~~~

通用导入读取被动 SVG，保留元素、属性、样式资源和子节点顺序，为匿名可编辑图形分配文档 ID。原有路径数据、内联图像、填充、描边、渐变、图案、裁剪与蒙版按 SVG 表达。建议使用所有资源均内联的文件。外链资源打包、依赖外部布局的尺寸和活动脚本超出当前导入范围。新角色初次导入处于静态可编辑状态。鼠耳实例另用已核对的配置绑定。

| 工程字段 | 保存内容与运行用途 |
| --- | --- |
| source.svg、source.sha256、view | 可编辑 XML 元素树、输入文件指纹和观察窗口。形状、属性与原始图层树由此恢复。修改后指纹仍指向导入母版。 |
| rig.bone、rig.surfaces | 独立于绘制顺序的头部刚性控制和局部平面。一个挂接部件的头部影响为 1。表面的 parent 用于消掉已经施加的父变换。 |
| rig.parameters、rig.eyes | 参数名、单位和上下限。眼眶中记录原上眼睑曲线、闭合关键点、眼白与睫毛等对象 ID。 |
| rig.strands | 原发束 ID、所属绘制层、静止根梢和角度响应。完整原中线仍在 SVG 的 data-spine。 |
| rig.occlusion、rig.drawIslands | 给定角度范围内远眼、前景刘海及局部裁区。已确认分离的眼区可各自整体合成；有独立样式的源容器保留原绘制方式。 |
| animation、pose、rig.physics | 秒为单位的参数关键帧、工程姿态及物理设置。本例物理列表为空，随动由姿态解析计算。 |
| provenance、revision、history、workspace | 结构来源、文档版本、可逆增量、可选的查看位置。保存不依赖浏览器缓存。 |

SVG 静止坐标以左上为原点，x 向右，y 向下。代理深度正向朝观察者。时间采样先在参数空间插值，闭眼形态和发束剪切在各自局部计算。每片的深度平面经过弱透视投影，再施加绕颈部支点的刚性头部变换。鼻部嵌在脸层时只写入相对脸的变换。遮挡器把动态刘海映射到远眼局部，最末交给浏览器按原 SVG 呈现。直接跳到某一时刻和连续播放使用同一无状态函数。物理求解、跨肢体约束和多骨权重留待扩展。

本例的平面仿射映射精确作用于整个 SVG 子树，包括渐变和裁剪。眼睛的非线性开口由眼白边缘和关键形状生成多边形裁窗，睫毛外观随局部仿射变换。发束采用原中线端点定义的根部附着方向，在头转的有限范围内对整束做剪切。已有模板继续提供弧长中线和 MLS 路径，适用于需要发身弯曲的案例。[既有木偶执行器](../svg-live2d/template/puppet.js)

## 参考源码与集成范围

本轮检视 Zipzi 提交 07ca2a4c1a3b3de2342e712f9d7cc1b38797c497。其编辑器协调层有选择、属性、时间轴及预览。Mesh 同时记录纹理资源、组织部件、变形父级、绘制优先级和遮罩。本轮选择在 svg-live2d 上建立 SVG 编辑后端。直接把该实例交给现成 Mesh 存储会丢失控制点、渐变和剪裁对象的编辑语义。Zipzi 的编辑器组件和 SDK 具有各自的许可证，本轮仅参考接口设计。[编辑器协调层](https://github.com/getzipzi/zipzi-2d/blob/07ca2a4c1a3b3de2342e712f9d7cc1b38797c497/crates/zipzi-editor-core/src/lib.rs) · [绘制对象](https://github.com/getzipzi/zipzi-2d/blob/07ca2a4c1a3b3de2342e712f9d7cc1b38797c497/crates/zipzi-contract/src/model/scene_keyforms_meshes.rs) · [分组件许可证](https://github.com/getzipzi/zipzi-2d/blob/07ca2a4c1a3b3de2342e712f9d7cc1b38797c497/LICENSING.md)

| 能力 | 本工程状态 | 对应参考与差距 |
| --- | --- | --- |
| SVG 导入、路径控制点和填充编辑、重开 | 已接入并验证 | 浏览器原生 SVG 与本项目文档模型；本例验证输入母版形状与样式。 |
| 版本、历史、实时命令、姿态观察 | 已实现并验证 | 借鉴 Zipzi 的版本与提交边界，本轮运行自有实现。Zipzi 另有独立 Draft、预览、发布与撤销接口。[Session](https://github.com/getzipzi/zipzi-2d/blob/07ca2a4c1a3b3de2342e712f9d7cc1b38797c497/crates/zipzi-sdk/src/authoring/session.rs) · [SDK 采样与观察接口](https://github.com/getzipzi/zipzi-2d/blob/07ca2a4c1a3b3de2342e712f9d7cc1b38797c497/crates/zipzi-python/README.md) |
| 局部代理、眼睑关键形状、发束随动、姿态遮挡 | 已实现并验证 | 当前头部使用一根刚性控制、十个投影表面和两组眼睑关键形状。 |
| 多骨蒙皮、IK、附件、完整时间轴、物理 | 待接入或扩展 | Zipzi 可把指定网格绑定到已有骨骼。其确定性网格生成读取已有 alpha。待评估 SVG 派生网格与编辑映射。[绑定实现](https://github.com/getzipzi/zipzi-2d/blob/07ca2a4c1a3b3de2342e712f9d7cc1b38797c497/crates/zipzi-sdk/src/authoring/commands/mesh_weights.rs) · [alpha 网格生成](https://github.com/getzipzi/zipzi-2d/blob/07ca2a4c1a3b3de2342e712f9d7cc1b38797c497/crates/zipzi-sdk/src/adaptive_mesh/mod.rs) |
| 渐变色标与裁剪编辑器、宽视角增补面、跨面非线性材质、多参数关键形状网格 | 需要新增 | 当前保留源对象，UI 可编辑路径坐标与填充、调整各表面深度，命令也能修改参数轨道。 |
| 从单张原画生成可靠的完整头部绑定 | 待接入既有识别研究，仍需改进 | 本例人工指定关联和代理。由已知中线与眼白派生出的控制不构成跨角色识别测评。 |
| Cubism / Spine 文件互换 | 待适配 | 当前只读写自有可编辑工程和静态 SVG。后续转换需要逐项映射关键形状、骨重、裁剪与材质。[Cubism 参数语义](https://docs.live2d.com/en/cubism-editor-manual/parameter/) · [Spine 权重语义](https://esotericsoftware.com/spine-weights) |

## 验证

独立执行模型测试和实时会话测试。验收目录可以选一个新目录。

~~~powershell
node --test studio/test-model.mjs
python -X utf8 studio/test_import.py
python -X utf8 studio/test_live.py studio/examples/mouse-head.svgrig.json 实时联动验证.json
python -X utf8 studio/verify_projection.py studio/examples/mouse-head.svgrig.json 投影与显露.json
~~~

以下命令使用仓库内随附的原始母版与立绘。verify_head 会构建编辑器、播放器、同姿态局部对照，实际操作表单、下载工程、关闭浏览器、重开并测试撤销和重做。像素比较和合成图另外使用 NumPy、Pillow。

~~~powershell
$sample = 'studio/examples/mouse-head.svgrig.json'
$source = 'studio/examples/mouse-head-source/character.svg'
$raster = 'studio/examples/mouse-head-source/original.png'
$out = './头部复现'
python -X utf8 studio/examples/mouse_head.py $source './重新导入.svgrig.json'
python -X utf8 studio/verify_head.py $sample $source $raster $out
node studio/cli.mjs render $sample "$out/转头俯仰眨眼.mp4"
node studio/cli.mjs render "$out/改稿.svgrig.json" "$out/改稿后回放.mp4"
~~~

本例支持相对母版的水平转头 ±16°、俯仰 ±10°、侧倾 ±5° 和闭眼 0–1。它处在开发样本集。控制点面板可编辑绝对路径段中显式成对的坐标，H/V、隐式光滑控制点、相对段和弧半径目前仅保留渲染。在普通图片输入上，识别、补绘与矢量重建仍是单独环节。工程文件保留了身体全部原始图形，本例绑定的活动范围位于头部。
