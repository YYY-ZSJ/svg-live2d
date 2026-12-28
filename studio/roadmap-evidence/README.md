# Studio 分阶段验收记录

- [2026-12-28 · 陌生画稿、选择性改键和实际成片复核](2026-12-28-workflow.md)列出制作时的首次失败、局部复查、可重放操作、低成本查询与验收边界。

以下命令均在源码仓库的 studio 目录执行。离线体验包只包含结果、模型和可运行模块。回归依赖与原工程一致，使用 Node.js、Chrome 和 Python Playwright。Windows 中文环境使用 Python UTF-8 模式读取工程。输入清单为桌面任务表中的 36 个编号，源码对照基线为 fb0042b。

## 如何复核当前版本

[逐项对照](../对照清单.md)记录当前适用范围。下列实测按版本保留。原生编辑、SDK、视频、直播与外部格式分别验收。早期软件渲染、硬件长测与同版本复测的机器负载和代码版本不同，应分开读。完整结果以各表的实测值为准。

## 2026-12-23 初轮功能摘要

- Node.js 全量脚本执行 190 项，均通过。包含 32 项 test_studio 用例。
- 浏览器、Spine 导出和交换界面三个 unittest 模块共 11 项通过。页面测试包含源稿更新、跨轨、修形、透明轮廓、部件透明度、跨槽剪裁、离线资源与回收。接口检查得到离线 170 项操作、HTTP 188 项。
- 独立的属性、曲线、换装、附件、共享边和变形器界面复核通过。附件旧脚本在 Windows 默认 GBK 下读取 UTF-8 样本失败，用下列 UTF-8 模式复跑通过。
- 断网打开入口、两个试演页、各自的编辑器、播放器和 SDK 页面。检查拖动、口形、眨眼、键盘、命中、披风骨启停和剑尖坐标。测试覆盖触发语音和口形参数，没有人工听辨质量评分。
- 以上功能测试不包含帧率准入。30 实例的三轮实测均超预算，见下文。

## 本地复跑

```powershell
node --test --test-reporter=spec "test_*.mjs"
python -X utf8 -m unittest test_studio_browser test_spine_export test_interop_ui
python -X utf8 test_capability_surfaces.py
python -X utf8 test_property_browser.py ../.out/property-check
python -X utf8 test_motion_graph.py ../.out/curve-check
python -X utf8 test_modeling_outfits.py ../.out/outfit-check
python -X utf8 test_modeling_attachments.py ../.out/attachment-check
python -X utf8 test_modeling_seam_editor.py ../.out/seam-check
python -X utf8 test_modeling_deformers_editor.py ../.out/warp-check
python -X utf8 verify_studio_spine.py ../.out/spine-check
python -X utf8 benchmark_instances.py ../.out/benchmark.json
```

verify_studio_spine.py 默认在线获取经仓库固定摘要验证的 Spine Core 4.2.22，也可传入 `--assets 资源目录` 复用本地 spine-core.tgz。需为复核指定新目录。没有把外部读取器集成到交付运行库。

## 交付骨架

[完整读回数据](spine-core.json)来自 examples/creator-release.json 的七个项目，长边 640，12 fps，canvas。位移为各附件顶点相对首帧的世界坐标分量最大变化，单位为像素。网格误差为读回后和原生采样间的最大坐标差。缺少该字段表示没有网格对照项。

| 输入 | 样本 | 最大位移 | 网格数 |
| --- | ---: | ---: | ---: |
| Neko | 24 | 55.798536 | 2 |
| Kimono | 24 | 8.842308 | 0 |
| Ponytail | 24 | 11.071710 | 3 |
| Wuhon | 24 | 6.124172 | 0 |
| Tux | 48 | 0 | 0 |
| Julio | 24 | 60.150877 | 4 |
| Sobek | 24 | 20.354946 | 0 |

Neko 和 Julio 的最大网格误差分别为 0.000030 与 0.000039 像素以内。验证目标是避免整体动作消失，未把几何误差解释为完全等像素渲染。动态穿插、局部混色和复杂遮挡需核对 warnings，必要时使用逐帧保真版。

## 贴图与 UV

```powershell
python -X utf8 export_media.py examples/export-evidence/sleeve.svgrig.json small.zip --format spine-rig --rasterizer canvas --width 320 --fps 12 --atlas-size 1024 --pma
python -X utf8 export_media.py examples/export-evidence/sleeve.svgrig.json large.zip --format spine-rig --rasterizer canvas --width 640 --fps 12 --atlas-size 2048 --pma
python -X utf8 test_spine_package_official.py --online --project examples/export-evidence/sleeve.svgrig.json small.zip large.zip
```

解压后打开 uv-preview.html 显示三角形与区域框。两档均为两件一页，12 个样本。原始 RGBA 估算 346480 / 1359072 字节，未计驱动、对齐和多级纹理。最大坐标误差分别为 0.000006 / 0.000012 像素以内。640 档在同机重新构建所得两个 ZIP 的 SHA-256 均为 `ef68914a796158ec727e50f73f719658c6fcaaa8b760fa2556b8388a2c7af9f9`。

## 包体和多实例

brooch.svgrig.json 紧凑 JSON 为 6152 字节，编辑历史 14 项。候选版未压缩 HTML 的静态大小如下。编辑器 2114905 字节，兼容播放器 1450928 字节，独立 SDK 演示页 494841 字节。兼容播放器移除编辑记录，导入映射不含以 -panel.mjs 结尾的模块。SDK 的模型没有 history 字段。

固定输入为 test_modeling_fixture.mjs。报告含模型及 HTML 的 SHA-256。系统为 Windows 11，Chrome 159.0.8154.113，关闭 GPU，1280 × 720，设备倍率 1，实例组分别连续运行 300 秒。考核 P95 实际帧间隔是否在 1000/30 毫秒内。每 30 次更新对比首末实例骨矩阵，卸载后检查舞台子节点数。

| 记录 | 实例 | 平均 fps | P95 帧间隔 ms | P95 更新与布局 ms |
| --- | ---: | ---: | ---: | ---: |
| [首轮](instances.json) | 1 | 58.76 | 18.3 | 1.2 |
| 首轮 | 10 | 50.36 | 32.7 | 6.7 |
| 首轮 | 30 | 38.51 | 34.1 | 13.9 |
| [复测](instances-v2.json) | 1 | 59.83 | 17.7 | 0.9 |
| 复测 | 10 | 58.89 | 19.2 | 4.9 |
| 复测 | 30 | 33.55 | 40.7 | 15.4 |
| [候选版单独复测](instances-final30.json) | 30 | 31.28 | 46.7 | 17.8 |

候选版复测 300.008 秒，共 9385 帧，抽样最高 JS 堆为 39379836 字节，首次绘制 138.3 毫秒，重新加载 36.6 毫秒，卸载后舞台子节点为零，抽查矩阵差为零。三次测试都没有达到 30 实例的帧间隔目标。请以多次复测区间评估稳定性。

首轮内存读数被 Chrome 分桶，不能作为峰值证据。复测启用更细粒度读数，抽样的最高 JS 堆占用约为 11.8、33.6、38.4 MB。此值不含 GPU、浏览器原生对象和全部进程内存。三个版本使用同一模型和尺寸，运行期间系统存在其他负载。30 实例需处理 3210 个 SVG 元素，逐三角形遮罩与合成是需要单独剖析的部分。帧间隔还包含浏览器调度，单靠 JS 更新时间无法归因。以上结果不能外推为移动设备或受控实验室的帧率。

### 发行页和实例回收

`python -X utf8 -m unittest test_release_browser test_sdk_screen` 验证断网下载、命令行与网页字节一致、七刻主轴白底逐像素对照、透明通道、全屏以外的播放控件、声音、换装、镜像和 WebGL 降级。挂点参考在同一阴影树中用独立 HTML 标记测量，六次组合变换均命中头盔，最大位置偏差 0.027 CSS 像素，反变换偏差 0.037 个源单位，方向偏差 0.011°。这是在桌面浏览器改变视口后的实测。

`python -X utf8 test_sdk_lifecycle.py sdk-lifecycle.json --groups 100` 使用 Chrome 运行公开金羽试件，SVG 与 WebGL 2 分开测。每组连续五轮，每轮创建十名角色，只有一名换装、播放动作、发出命中并受击。每轮销毁全部角色，每组再销毁容器和共享画布，浏览器执行两次回收并[记录数据](sdk-lifecycle.json)。合计一万名角色，20400 个弱引用在检查点皆已回收，监听器稳定在 35。后五十组 SVG 堆用量 3729292 至 3739784 字节，WebGL 2 为 4088972 至 4126408 字节。两后端的缓冲区计数各自稳定，属于这一组样本的寿命检查，未测驱动常驻内存或长时间未执行回收的应用。

## R05 · 《回声》滤镜与曲线的原生对照

[26 帧和差异位置](portrait-blur.json)使用[精修稿](../examples/portrait-echo/README.md)，角色材质指定 `render:"path"`。14 个实色路径按曲线变形，两条高光保留原生滤镜。以 1600 方幅、2 倍超采样对照运行库 `dcb5935` 的整组原生绘制，26 帧的预乘 RGBA 平均绝对差约 0.052/255，最大 52，12 个像素超过 48。旧片仍用原无损帧。两种方法的曲线边缘有差异。分别只显示高光时，三档尺寸、八个姿态、两条原件的 48 组颜色与透明度均无差异。

```powershell
node examples/portrait-echo/prepare.mjs echo-run
node --test test_mesh_blur_region.mjs
python -B -X utf8 -m unittest test_mesh_blur
$times = 20,88,111,168,214,288,350,411 | ForEach-Object { ($_ / 60).ToString('R',[CultureInfo]::InvariantCulture) }
$hide = 'layer14','lidGate1','lidGate2','lidGate3','lidGate4','lidGate5','lidGate6','lidGate7','lidGate8','lidGate9','mouthGate','flushGate'
python -B -X utf8 test_native_layer.py echo-run/echo.svgrig.json portrait path3633 glow-a.json --times $times --hide $hide path16504
python -B -X utf8 test_native_layer.py echo-run/echo.svgrig.json portrait path16504 glow-b.json --times $times --hide $hide path3633
```

只在原件单独引用一个可定界的本地高斯滤镜时使用分层绘制。先按 [SVG 滤镜区域](https://www.w3.org/TR/filter-effects-1/#FilterRegion)保留总范围。多个不含圆弧的无描边子路径，只有在使用本地长度标准差、透明边缘等条件满足时，才能继续跳过远离所有轮廓的面。各方向外扩八倍[标准差](https://www.w3.org/TR/filter-effects-1/#feGaussianBlurElement)并留出三个设备像素。此项依据 8 位光栅精度，浏览器高斯实现允许近似。含描边或无法确定轮廓范围时保留整个滤镜区。复合滤镜或无法确定总范围时保留整组原生采样。

## R05 · 独立批绘与硬件长测

在提交 `0de5fb3` 的干净快照运行。Windows 11，Chrome 159，1280 × 720 全视口，4 倍多重采样，错开动画相位。每组持续至少 300 秒，每组新建浏览器进程，按实际帧间隔 P95 不高于 33.33 ms 验收。软件组关闭 GPU 并使用 SwiftShader，其余使用 AMD Radeon Graphics、ANGLE D3D11。以前几轮直接挂载独立 SVG 实例的超时记录仍在上文。

| 输入 | 30 个实例 P95 ms | 10 个 | 1 个 | 30 个平均 fps |
| --- | ---: | ---: | ---: | ---: |
| [软件 · 三片袖口](batch-software-v4.json) | 25.4 | 18.7 | 22.2 | 44.89 |
| [硬件 · 三片袖口](batch-sleeve-v4.json) | 11.5 | 9.0 | 17.3 | 119.85 |
| [硬件 · 三轴头稿](batch-portrait-v4.json) | 23.2 | 15.0 | 12.8 | 66.61 |
| [硬件 · 琥珀](batch-avatar-v4.json) | 12.0 | — | — | 118.31 |
| [硬件 · 金羽](batch-game-v4.json) | 24.1 | — | — | 84.05 |

全部 11 组达到目标。30 个三轴头稿实例共用一次绘制，纹理分配 22,681,400 字节，缓冲区 1,209,600 字节。这些是 WebGL 资源分配量，不代表驱动实际峰值显存。真实头稿只在本机使用，公开记录仅含摘要、渲染计数与哈希。静态和动态视觉对照见[样本](visual-amd-v4.json)与[头稿](visual-portrait-v4.json)。结果不外推到不支持批绘的任意工程、手机或其他显卡。

```powershell
python -X utf8 benchmark_batch.py 软件.json --software --counts 30 10 1
python -X utf8 benchmark_batch.py 袖口.json --counts 30 10 1
python -X utf8 benchmark_batch.py 头稿.json --project 本机头稿.svgrig.json --counts 30 10 1
python -X utf8 benchmark_batch.py 琥珀.json --fixture avatar --counts 30
python -X utf8 benchmark_batch.py 金羽.json --fixture game --counts 30
```

### 压力复测 v6

冻结 `7fa3d47` 的运行库，19 组各测至少 300 秒，累计 5702.16 秒。机器上有其他运行负载，袖口硬件组在部分时段调低了本测试进程的调度优先级。新三轴头稿 SHA-256 前八位 `00a5a5a2`，包含 42 个网格和 73 个修形。上一轮 v4 的头稿前缀为 `5614a285`，两者不是同一份测例。下方只提供脱敏计数和哈希。

| 输入 | 30 人 P95 ms | 10 人 | 1 人 | 30 人更新耗时 P95 ms | 30 人平均 fps |
| --- | ---: | ---: | ---: | ---: | ---: |
| [发束隔离 veil](batch-veil-v6.json) | 6.3 | 6.3 | 6.4 | 2.2 | 164.76 |
| [动态裁剪 cut](batch-cut-v6.json) | 12.9 | — | — | 3.6 | 117.59 |
| [袖口 sleeve](batch-sleeve-v6.json) | 20.9 | 13.4 | 13.8 | 8.9 | 77.30 |
| [本机新版头稿](batch-portrait-v6.json) | **49.6** | 22.4 | 12.8 | 46.0 | 35.24 |
| [回锋 strike](batch-strike-v6.json) | 11.6 | — | — | 6.3 | 132.91 |
| [披风 cape](batch-cape-v6.json) | 14.0 | — | — | 9.0 | 116.61 |
| [游尾 river](batch-river-v6.json) | 24.4 | — | — | 20.1 | 73.99 |
| [琥珀 avatar](batch-avatar-v6.json) | **47.6** | — | — | 5.8 | 79.09 |
| [金羽 game](batch-game-v6.json) | **37.5** | — | — | 2.8 | 97.57 |
| [六帧刀光 slash](batch-slash-v6.json) | 11.8 | — | — | 3.7 | 128.57 |
| [袖口 SwiftShader](batch-software-v6.json) | 33.1 | 26.8 | **36.8** | 3.5 | 39.60 |

15 组达到 30 fps 帧间隔预算，粗体四组超过 33.33 ms。全部组绘制错误为零，清理后宿主残留为零，9474 个抽查时刻的骨矩阵、参数与同输入重放一致。回锋 30 人累计触发 18030 次事件，抽查第 1、16、30 个实例的 1804 个事件，时刻和顺序全部相同。帧间隔含浏览器调度、提交和等待。高平均帧率仍可能伴随卡顿，表中以帧间隔而非均值判定。用前述命令的 `--fixture` 替换为表中的名称即可复跑相应公开试件。

## 部件混合、动态裁剪和双色

颜色计算参考 [W3C 混合规范](https://www.w3.org/TR/compositing-1/)，覆盖率与部件用途参考 [Cubism 混合模式](https://docs.live2d.com/en/cubism-editor-manual/blend-mode/)。插槽色与裁剪范围参考 [Spine 插槽](https://en.esotericsoftware.com/spine-slots/)及[裁剪附件](https://eu.esotericsoftware.com/spine-clipping)。实现和测试场景独立。没有用官方软件截图作为真值。

```powershell
python -X utf8 test_parts_browser.py 本机硬件.json
python -X utf8 test_parts_browser.py 本机软件.json --software
python -X utf8 -m unittest test_parts_browser test_clip_browser test_tint_browser
python -X utf8 test_batch_browser.py 画面对照.json --capture
```

两档覆盖率 × 17 种颜色 × 5 种 Alpha。在每个 240 × 160 画面里取单撮、交叠、空底、开孔等 6 个位置，跟独立计算的预乘 RGBA 对比。共 1020 个位置。[硬件](parts-amd.json)和[软件](parts-software.json)最大取样通道误差均低于 3.89/255。全帧逐像素取最大通道误差后平均，最差画面低于 0.739/255。单个像素可因抗锯齿偏离更多。

[角色与袖口](visual-parts.json)另含两层发束、逆向星形孔、双槽剑气和七时刻换刃。10 个带合成的角色最差单帧 RGBA 平均误差 0.731/255，4 个带裁剪的角色低于 0.075/255。换装重建时检查隐藏容器的选中附件仍继承隐藏状态。合成与普通合批的绘制调用和纹理预算不能混用。

## A07 · Studio 原生图集与三种采样

用同一倍率、页上限、时间和输入，比较现场栅格化与预制包的 WebGL RGBA 读回。以参考画面透明度在 1 至 254 之间的像素单独计算边缘平均误差。浏览器为 Chrome 159.0.8154.113。每例两档、两种 Alpha 存储、三种采样，每组四个视口，含缩小和放大。纹理和缓冲按已上传格式估计，未含驱动层开销。

```powershell
python -X utf8 test_atlas_browser.py results/atlas.json --summary results/atlas-amd.json
python -X utf8 test_atlas_browser.py results/atlas-sw.json --software --summary results/atlas-software.json
node --test test_studio_atlas.mjs
```

[AMD D3D11](atlas-amd.json) 240 组，最大单通道误差 2/255，最差边缘平均 0.03572/255。[SwiftShader](atlas-software.json) 192 组，逐字节一致。AMD 额外传入 `--project` 做本机三轴工程的半倍及原大测试，只保留数值。下表为多级纹理模式，取四个视口中最大纹理开销。袖口故意将页边长限制为 424，确认多页时的绘制顺序。直通和预乘两种 PNG 逐像素预乘关系完全一致。同环境重复生成的预乘 ZIP 逐字节相等，跨浏览器版本及跨显卡未承诺相同字节。

| 样例 | 倍率 | 页数 | 绘制次数 | 纹理字节 |
|---|---|---|---|---|
| 袖口 | 1 / 2 | 1 / 2 | 1 / 4 | 416160 / 1006060 |
| 刀光 | 1 / 2 | 1 / 1 | 1 / 1 | 1305600 / 3873280 |
| 发束合成 | 1 / 2 | 1 / 1 | 8 / 8 | 23521680 / 31919000 |
| 琥珀 | 1 / 2 | 1 / 1 | 1 / 1 | 3036540 / 10214960 |
| 本机三轴头稿 | 0.5 / 1 | 1 / 1 | 1 / 1 | 4516560 / 13478960 |

上文旧版 Spine 图集哈希保留作历史对照。新版本直接编码 RGBA，保留透明像素的边缘颜色，避免预乘后再经过一次 Canvas 量化。沿用上面的 320 和 640 命令复测，后者重复两次 SHA-256 均为 `518b87d48e9768e41aac1cfde0d83d7e2f84c92aa62ad1e12784af17aca8050`。额外测试 640 直通透明度包。三包均用 4.2.22 采样 12 个时刻，最大网格误差小于 0.000012。

## R04 · Phaser 场景插件

[硬件测量](phaser-390.json) 使用 Phaser 3.90.0 的 WebGL 和 Canvas 场景，角色池内部为 WebGL 2。用试场内嵌的 ZIP 经过 Phaser binary 加载、三人共享纹理。逐帧核对命中前后打断、穿脱披风、换刃、刀光、闪色、跑步双腿相位、停用实例、重复回收 20 次、场景关闭后纹理清理。检查钢盔的两处渐变采样点、裁剪内外和场景前景覆盖。镜像、改原点、滚动、变焦、旋转、父容器非均匀缩放共四个状态，实际截图标记中心与挂点投影相差最多 0.393 个 CSS 像素，双向坐标还原误差低于 0.00001。

```powershell
python -X utf8 test_phaser_plugin.py 体验目录/game/demo.html results/phaser
python -X utf8 benchmark_phaser.py 体验目录/game/demo.html results/phaser-5min.json
```

测试要求使用带 game.atlas.zip 的体验包。制作方法见 [Web 运行库](../Web运行库.md)。

[三人五分钟](phaser-5min.json) 于 Windows Chrome 159.0.8154.113、AMD Radeon D3D11、1280 × 800 视口运行。每轮穿脱披风、换刃和挥剑，隔轮在命中前受击。300.4195 秒、49410 次动画帧回调，P50 / P95 / P99 为 6.1 / 6.6 / 6.9 毫秒，最慢 139.6 毫秒，7 帧超过 33.33 毫秒。165 次打断和 165 次完整播放共计 165 次命中。角色池单次场景合批，未计 Phaser 自身的背景、图像和纹理传输。没有 GL 或页面报错。

### 守望试场的联调

[金羽 · 守望](watch-control.json) 将主轴的奔跑和呼吸、指针注视、外部转头和嘴形、攻击受击、披风和表情放在同一个模型上。运行 `python -X utf8 test_watch_browser.py 体验目录/game/demo.html results/watch`。三种入口在本机 Chrome 断网测试，分别持续输入 30 秒，撤去输入后再运行两秒。WebGL、Canvas 与 SVG 分别记录 5273、5273、5270 帧。每种入口打断和换装 15 轮，8 次提前取消、7 次过命中点、共触发 7 次命中，全部帧双腿矩阵与空载参考一致。零停时和回跳，收剑后剑尖消失，头转、口形和视线回中。包含 0.8 倍显示、镜像后点击头盔和模拟口形切换。未调用摄像头、麦克风。

[相机、容器和渐变遮罩](phaser-watch.json) 使用两种 Phaser 渲染方式，位置参考由独立的色点成像获得，最大偏差不超过 0.356 像素。另将[一人](watch-one.json)和[三十人](watch-thirty.json)逐一卸剑、换刃、微笑、挥剑、受击，比较两种渲染的八个时刻。最差平均通道差分别为 0.168 和 0.851 阶，按 255 阶计。专项回归用 `node --test test_watch.mjs`，一次持续 1920 步。

## 4.2 几何附件和世界姿态

[4.2.22 读取结果](spine-geometry-4222.json) 可用 `python -X utf8 test_interop_official.py --online` 在 studio 目录复测。已缓存的三个校验文件也可用 `--assets 目录`。运行时、参考模型和纹理不随库分发。读取器只供独立测试。coin 检查两个方向各 732 刻的世界骨、颜色、混合、附件、绘序和动态裁剪。另测带剪切的骨和两骨权重不等的边界，按相同操作修改实际工程与期望文件，核对挂点方向及逐点位移。矩形代替原始图集，不据此推断像素一致。

## 会移动的父组和透明窗

[硬件](mask-window-amd.json) 和 [软件](mask-window-software.json) 记录镜像滑窗七个时刻，对照 SVG 和 WebGL 2 各一人、三十人。运行 `python -X utf8 test_batch_browser.py results/batch.json`，软件模式追加 `--software`。单人窗口按画稿坐标独立计算每个像素的期望值。interior 统计离边界超过一个画稿单位的预乘通道最大误差，coverage 统计含轮廓在内最差单区总覆盖量相对误差。空窗所有像素必须为零。合批、相交、移除、上下文恢复另用 `python -X utf8 test_batch_parts.py results/parts.json`。预制图集对照用 `python -X utf8 test_atlas_browser.py results/atlas.json --fixtures window`。

[资源附件硬件回归](clip-asset-amd.json) 与 [软件回归](clip-asset-software.json) 在 960 × 540 单人、480 × 720 单人、960 × 540 三十人下切换整幅、随骨、对象局部、按包围框和亮度遮罩，每种测试正向与反向。第十一帧回到首个组合。复测沿用 test_batch_browser.py 的 resource 项。ratio 另查父子反向旋转，透明和隐藏切换对 objectBoundingBox 的影响。用 `python -X utf8 test_atlas_browser.py results/atlas.json --fixtures resource ratio` 核对正向反向共用的纹理与首帧预制的一致性。

## 编辑器与播放器的接缝

[六档编辑窗口与四档净屏结果](inline-tiles.json) 使用 `test_tile_coverage.py` 的 `probe(output, editor, hardware)`，后两个布尔量的四种组合分别运行。每档六帧，包含回到旧姿态的一帧。检测实色和 0.5 透明度蒙皮的平坦内部区域。hardwareEnabled 表示允许浏览器使用硬件加速。离屏遮罩加入后用 `python -X utf8 -m unittest test_tile_coverage test_clip_browser test_stage_mesh_picking test_nested_posed_handles` 比较保留区、选点与保存重开。按 [Blink 的 SVG 根绘制逻辑](https://chromium.googlesource.com/chromium/src/+/main/third_party/blink/renderer/core/paint/svg_root_painter.cc) 区分布局与绘制原点，实测以本机 Chrome 为准。含额外 CSS 旋转或非整数比例变换的外部宿主仍需按目标显示环境复核。

## 39 组冻结长测 v8

取本地版本 `34b0f4d` 的完整 studio 和 svg-live2d/template/vector-art.mjs。Chrome 159，Windows 11，1280 × 720，AMD Radeon 集成显卡，ANGLE D3D11。软件行用 SwiftShader。在本机前台持续记录真实 rAF 间隔，每个实例的时间相位不同，逐帧提交后另行比较 SVG。按 30 fps 的 33.33 毫秒预算衡量。每组不少于 300 秒，合计 11,700 秒，1,742,752 帧，29,022 次抽查的骨矩阵和姿态最大差为零，WebGL 错误和残留宿主节点均为零。38 组满足预算。表中三个帧间隔及更新耗时使用 P95 毫秒。更新覆盖计算与提交，不含等待下一次屏幕刷新。

| 试件 | 30 人 | 10 人 | 1 人 | 30 人平均 fps | 30 人更新 | 30 人最多绘制次数 |
|---|---:|---:|---:|---:|---:|---:|
| [琥珀 avatar](batch-avatar-v8.json) | 6.2 | 6.2 | 6.2 | 164.77 | 1.6 | 1 |
| [金羽 game](batch-game-v8.json) | 6.2 | 6.2 | 6.2 | 164.76 | 1.5 | 1 |
| [本机三轴头稿 portrait](batch-portrait-v8.json) | 15.6 | 7.2 | 33.3 | 99.74 | 14.7 | 1 |
| [袖口 sleeve](batch-sleeve-v8.json) | 6.2 | 6.2 | 6.2 | 164.77 | 1.6 | 1 |
| [袖口 SwiftShader software](batch-software-v8.json) | 18.3 | 17.7 | 17.8 | 59.42 | 1.7 | 1 |
| [发束合成 veil](batch-veil-v8.json) | 6.2 | 6.2 | 6.4 | 164.23 | 2.8 | 8 |
| [跨槽裁剪 cut](batch-cut-v8.json) | 6.6 | 6.2 | 6.2 | 137.26 | 1.6 | 6 |
| [沧鳞 river](batch-river-v8.json) | 6.2 | 6.2 | 6.2 | 164.49 | 5.5 | 1 |
| [织物换视角 projection](batch-projection-v8.json) | 6.2 | 6.2 | 6.2 | 164.74 | 2.3 | 1 |
| [回锋 strike](batch-strike-v8.json) | **41.5** | 6.3 | 8.3 | 111.10 | 5.2 | 1 |
| [六帧刀光 slash](batch-slash-v8.json) | 6.2 | 6.2 | 6.2 | 164.77 | 2.0 | 1 |
| [金羽守望 watch](batch-watch-v8.json) | 6.2 | 6.2 | 6.2 | 164.50 | 2.7 | 1 |
| [骨物理披风 cape](batch-cape-v8.json) | 6.3 | 6.2 | 6.2 | 143.20 | 4.0 | 1 |

回锋 30 人有超过预算的长帧。三轴单人也接近阈值。两者的计算与提交耗时低于总间隔，不能只凭这项指标判断长帧原因。测试同时存在其他桌面负载，与 v6 的差距不可全部归因于代码变化。没有独立显卡或移动设备的验收结论。三轴为本机数据，模型哈希以 00a5a5a2 开头，与 v6 相同，与 v4 不同。仅保留汇总，未发布原稿和音视频。

在冻结版 studio 中将 strike 替换成表中英文试件名可复测其他公开场景。软件行使用 sleeve 加 --software。三轴头稿需提供对应的本机快照。

```powershell
python -X utf8 benchmark_batch.py results/strike.json --fixture strike --counts 30 10 1
python -X utf8 benchmark_batch.py results/portrait.json --project 文件.svgrig.json --counts 30 10 1
```

## 三轴头稿的真实编辑器预览

冻结版 `5922a24`，同一份 00a5a5a2 开头的本机头稿。图集编译单列，开始播放后分别记录 300 秒。显示为本机 AMD 集显，Chrome 159，4 倍多重采样。完整编辑窗口 1600 × 1000 的画板约为 855 × 785，另一组保留面板回调并让画板占满 900 × 827。两组各由独立 SVG 重放抽查 60 刻，姿态和骨矩阵最大差为零。无隐藏帧或 WebGL 错误。pauseMs 计入切回可编辑 SVG 的同步工作，pauseTwoFramesMs 另计直到后两个浏览器帧。

| 原始数据 | 帧数 | 平均 fps | P95 间隔 ms | 最长间隔 ms | 停播同步 ms | 停播至后两帧 ms |
|---|---:|---:|---:|---:|---:|---:|
| [完整编辑器](editor-preview-amd.json) | 49368 | 164.56 | 6.5 | 18.0 | 22.6 | 71.4 |
| [画布占满](editor-preview-stage-amd.json) | 49385 | 164.62 | 6.5 | 24.1 | 14.4 | 53.5 |

```powershell
python -X utf8 benchmark_preview.py 头稿.svgrig.json results/editor.json
python -X utf8 benchmark_preview.py 头稿.svgrig.json results/stage.json --size 900 827 --stage
```

本地工程及识别模型不随仓库分发。可换成本机工程复测不同内容的结果。

## 同版本复测

固定 `34b0f4d`，逐项核对 SDK HTML、工程 SHA-256、浏览器、启动参数、画幅、错相配置与原轮一致。每组 300 秒。保留回锋 30 人第一次 P95 为 41.5 ms 的未达标记录及三轴头稿单人 33.3 ms 的临界记录。三次复测都低于 33.33 ms，说明波动需要结合机器当时的负载复查，无法由这些记录单独确定原因。

| 复测顺序与对象 | 帧数 | 平均 fps | P95 间隔 ms | P95 更新 ms | P99 间隔 ms |
|---|---:|---:|---:|---:|---:|
| [回锋 30 人](batch-strike-repeat-v8.json) | 49429 | 164.76 | 6.2 | 2.7 | 6.2 |
| [三轴头稿 1 人](batch-portrait-repeat-v8.json) | 49427 | 164.75 | 6.2 | 1.1 | 6.3 |
| [回锋 30 人再次复测](batch-strike-repeat2-v8.json) | 49426 | 164.75 | 6.2 | 3.2 | 6.3 |

合计 148282 帧，2469 次独立抽查，姿态和骨矩阵差、WebGL 错误及销毁后剩余节点均为零。

## 骨架 ZIP 的动作、槽位和外观复核

[十二个实测包](spine-rig-proof.json)用可选的 Spine 4.2.22 读取器按原时间检查 356 次，绘序、骨架、附件、网格和透明度已核对。最大网格顶点偏差 0.000116 像素，双色读回分量最大差 0.000000467。Neko 围巾的内层网格补了 140 个共享点，通过实际 SVG 父网格的三角片变换核对。两盏灯分别覆盖画幅外入场与纯双色变化。纯变色和静态 Tux 都没有几何位移，前者读出外观变化，后者没有误报。

Studio 离线导出器按成品数据自行复画 69 个代表帧，共 12461 个附件点。各帧缩图最高平均通道差 0.856/255。该指标没有承诺局部像素一致。例如回锋的剑在 0.4167 秒处，线性光校色转双色的局部色阶误差达 28.34/255。 `warnings` 列出需复核的材质、动态遮挡和原画空层。保持完整画面可用逐帧保真。

```powershell
python -X utf8 verify_studio_spine.py results/rig --assets 校验资源目录
python -X utf8 -m unittest test_spine_export test_nested_posed_handles
node --test test_spine_motion.mjs test_spine_mesh.mjs test_spine_package.mjs
```

首七例使用原项目清单、长边 640、12 fps。其余五例使用 `entryShot()`、`entryShot({stationary:true})`、`strike()`、`slash()` 和 `modelingFixture()`，宽 480、24 fps、1024 图集，均用 canvas。骨架文件读取和 Studio 重画分别验收，官方编辑器内显示尚待实测。

## 三层独立变形与贴花

[游鲤旗测试数据](nested-banner.json)覆盖旗面、带旋转的鱼身、独立鱼鳍和移动高光。Chrome 159 的 AMD 与软件 WebGL2 分别对照单人、30 人各 9 刻，最大预乘 RGBA 平均差 1.422/255，两种规模均为 1 次绘制。两端各对照 48 个预制图集与实时采样组合，硬件最大字节差 1，软件逐字节相同。另跑 16 帧的窄索引、宽索引、拓扑变化、清空和重新出现测试。可选官方 4.2.22 读取器复核本例 72 刻 360 个网格采样，最大点误差 0.000053 像素。

```powershell
node --test test_batch_nested.mjs
python -X utf8 test_batch_uploads.py results/streams.json
python -X utf8 test_atlas_browser.py results/atlas.json --fixtures banner
python -X utf8 benchmark_batch.py results/banner.json --fixture banner --counts 30 10 1
```

## R05 · 多实例切换遮罩

`node --test test_batch_order.mjs test_batch_nested.mjs` 核对 250 组各 50 个随机窗口的遮挡次序、混合算法与容量上限，以及嵌套面片的 UV 和面积。执行 `python -X utf8 test_batch_parts.py mask-pass-amd.json`，再加 `--software` 更换输出路径重跑。每端 7 个夹具共 40 组，覆盖相交窗口、33 个窗口、同页和跨页切换、上下文恢复。与每次只画一个角色的同一后端画布比较，[AMD](mask-pass-amd.json) 最大通道差 1/255，[SwiftShader](mask-pass-soft.json) 为 0。

30 个角色混用十种遮罩时，单页 6 次绘制，强制三页 18 次。resource 夹具的 15 秒对照中，最大绘制次数 66 → 18，平均帧率 164.28 → 163.92，P95 帧间隔均 6.3 ms。这里只能确定绘制调用减少，不能据此声称帧率提升。五分钟稳定性另测。

## X04 · 星岚本机识别与丢脸恢复

同一离线直播页（SHA-256 前缀 `79f8de4492`），Chrome 159，WebGL 2。用 [Xiph Foreman](https://media.xiph.org/video/derf/) 的 120 帧和 300 帧两段文件循环，经浏览器虚拟摄像头、真实本机识别器、虚拟麦克风、九通道映射和动画引擎完整运行。[复现方法](../直播面捕.md#视频输入复核)与本机实体设备短测分开。

| 序列和日志 | 识别人脸 / 已处理摄像头帧 | 双输入 / 动画帧 | 超 33.33 ms | 最长间隔 ms | 丢失 / 恢复 |
| --- | ---: | ---: | ---: | ---: | ---: |
| [连续初测](camera-follow-1.json) | 10108 / 10108 | 98683 / 98686 | 8 | 540.2 | 1 / 1 |
| [连续复测](camera-follow-2.json) | 10190 / 10190 | 98809 / 98809 | 2 | 85.1 | 0 / 0 |
| [移开初测](camera-return-1.json) | 6273 / 10164 | 62722 / 98841 | 0 | 18.2 | 58 / 57 |
| [移开复测](camera-return-2.json) | 6289 / 10148 | 62795 / 98719 | 2 | 78.9 | 58 / 57 |

每一行只计连续 600 秒窗口。人脸跟踪有效期按动画帧检查。两次移开在计时结束时都没有看到人脸。复测另外记录了 `afterWindow` 的 343 帧，其中观察到最后一次恢复。合计 58 次离开、58 次恢复。每一轮模拟断开、回中、重启后再关，两条音轨与两条视频轨均 ended，回中误差均为 0。两轮复测各分钟帧间隔 P95 最高 6.2 ms。长动画帧观察器各记录 1 次事件，均未记录可归因的脚本耗时。保留长帧，不推断原因。动画帧可以多次使用同一识别结果，不能将渲染帧率当作检测帧率。

## 缩小采样与错相转身

[完整数据](sampling-turn.json)按后端记录。直接绘制的三角形在像素中心之外仍可能有覆盖。着色器在覆盖区内插值纹理坐标，另保留中心导数；缩小时在四个旋转网格点取色，在可能影响邻块之前收回偏移。参考 [Microsoft 多重采样规则](https://learn.microsoft.com/en-us/windows/win32/direct3d11/d3d10-graphics-programming-guide-rasterizer-stage-rules)与 [WebGL 纹理过滤](https://developer.mozilla.org/en-US/docs/Web/API/WebGLRenderingContext/texParameter)。

- `python test_batch_sampling.py ../.out/sample.json`，加 `--software` 换目录复测。三种采样器 × 24 档倍率 × 4 种旋转 × 8 个对齐位置，每端 2,304 帧。在周围全部为绿色的红色图块上取样，旧插值首次污染在 48、32、16 倍缩小处，最大 128/255。变更后两端绿色通道均为 0。
- `test_batch_browser.py` 每端 37 组 291 帧。30 人错相转身、960 × 540、22 个时刻，AMD 最差平均通道误差从 1.314 降到 1.233 以内，Alpha 差大于 48 的像素占比从 1.0056% 降至 0.6748%。SwiftShader 最差占比 0.2659%。另用三轴头稿测 5 帧，最差平均误差小于 0.52/255。
- `test_batch_parts.py` 每端 46 组，记录依次为人数、合批绘制次数、逐人绘制合计、同后端最大通道差。30 人转身 50 次对 171 次，差为 0。全部组差至多 1/255。
- `test_atlas_browser.py --fixtures sleeve slash veil avatar banner turn watch`，AMD 另测指定本机头稿。预制和实时图集逐帧比较，AMD 共 384 组最大 2/255，软件共 336 组完全相等。头稿图集包摘要与工程源文件摘要分别保留。
- `turnProbes` 依次为原采样 15 秒、四点采样改动中 15 秒、覆盖区坐标版 30 秒。30 人帧间隔 P95 分别为 6.9、23.8、6.2 ms，并行负载有差异，不能据此推断加速比例。

## 36 组冻结长测 v9

本地版本 `9badde2`，Windows 11、Chrome 159、AMD Radeon 集成显卡、ANGLE D3D11，1280 × 720。每组至少 300 秒，实例分时起播。按 30 fps 的 33.33 ms 帧间隔预算，36 组达标，共 1,758,567 帧。29,283 次骨矩阵和姿态抽查最大差为零，WebGL 错误、残留宿主节点均为零。前三列为帧间隔 P95 毫秒，更新列为求值和提交的 P95 毫秒。十图块这版还使用 66 次绘制。星岚是保存后重开的独立工程。三轴头稿仅收录数值。

| 试件 | 30 人 | 10 人 | 1 人 | 30 人平均 fps | 30 人更新 | 30 人最多绘制次数 |
|---|---:|---:|---:|---:|---:|---:|
| [松扣立领 collar](batch-collar-v9.json) | 6.2 | 6.2 | 6.2 | 164.52 | 3.2 | 1 |
| [潮汐钟楼 dial](batch-dial-v9.json) | 6.2 | 6.2 | 6.2 | 164.76 | 2.3 | 1 |
| [换瞳练习 face](batch-face-v9.json) | 6.2 | 6.2 | 6.2 | 164.77 | 3.0 | 8 |
| [蓄力换刃 grip](batch-grip-v9.json) | 6.2 | 6.2 | 6.2 | 164.76 | 3.1 | 1 |
| [发梢星坠 hair](batch-hair-v9.json) | 6.2 | 6.2 | 6.2 | 164.76 | 1.7 | 1 |
| [星岚 lantern](batch-lantern-v9.json) | 6.2 | 6.3 | 6.3 | 164.60 | 3.0 | 28 |
| [本机三轴头稿 portrait](batch-portrait-v9.json) | 13.9 | 6.3 | 6.2 | 102.70 | 12.6 | 1 |
| [包围框比例裁剪 ratio](batch-ratio-v9.json) | 6.2 | 6.3 | 6.6 | 164.73 | 1.1 | 5 |
| [十图块 resource](batch-resource-v9.json) | 6.6 | 6.5 | 6.4 | 162.52 | 2.4 | 66 |
| [踏板 step](batch-step-v9.json) | 6.2 | 6.2 | 6.2 | 164.56 | 5.1 | 1 |
| [回锋 strike](batch-strike-v9.json) | 6.2 | 6.2 | 6.2 | 164.74 | 3.3 | 1 |
| [镜像移动遮罩 window](batch-window-v9.json) | 6.2 | 6.2 | 6.3 | 164.76 | 1.1 | 10 |

## A02 · 大工程的跨轨编辑

在 `studio` 目录执行 `python -X utf8 benchmark_sheet.py measurements.json`。比较旧版时，给 `--baseline` 指定用同一脚本的 `build_sheet` 在旧源码中生成的编辑器单页。每轮交替新旧顺序，系统同时在跑独立的硬件测试。本项仅测编辑器，时间包括等候浏览器绘制。复核操作用 `python -X utf8 -m unittest test_sheet_density test_timeline_sheet_browser`。

[五轮数据](sheet-density.json)使用同一份 180 轨、43,380 键的十秒工程，固定 1320 × 850。窗口按轴向分别保留余量，展开时生成的交互点从 43,380 个降到 2,410 个。展开、三档缩放、末键点击中位数从 1388.3、761.4、881.4 ms 降到 114.2、49.8、100.9 ms。首个大跳从 48.6 增至 52.7 ms，三种跳转的合计中位数从 43.3 降到 37.1 ms。连续滚动每轮 180 步，每版 900 次定位全部命中，帧间隔 P95 的中位数为 34.3 和 18.8 ms。

## A06 · 固定辅助骨与极限屈肘

用 `node test_elbow_auxiliary.mjs` 复核[逐度结果](elbow-auxiliary.json)。肩部锁一个点，中线沿固定在世界空间的辅助骨刷 80%，原来的两骨仍驱动圆弧。旧版单层放开手腕后有 149 个姿态未达标，余下 430 处翻面。新版两组各 241 姿态、三层、57,840 个三角形。保护和放开腕口两组分别从 2,511 和 3,096 处翻面降至 0，均满足 4% 面积下限（容差 0.000001）。仅放开腕口时有 149 个姿态进入联合求解。锁死三点的反向三角仍须由作者处理。

联合求解按静止面积归一化，使用短历史 L-BFGS 减小所有面低于阈值的损失，保留朝向原姿态的弱约束。细分点的梯度按插值权重回传。相关研究参阅 [LANL 的网格解缠](https://cnls.lanl.gov/~shashkov/papers/untangle.pdf)和 [ETH 的局部可逆映射](https://igl.ethz.ch/projects/slim/)。本例自由腕口最大校正量达到 43.32 个材料单位，转动一度可移动 10.54 个单位。零翻面仍可能伴随尖角和拉伸。

## A06 · 沿主轴试刷

运行 `node --test test_weight_motion.mjs` 和 `python -X utf8 -m unittest test_weight_stroke_browser`。三秒袖子原稿按编辑器设定的 24 帧/秒检查含首尾的 73 个时刻，每刻 3 张网格，各 80 面。实际浏览器在绘图板上沿点 22 到 32 画笔，目标为 80% 的固定辅助骨。强笔迹先在副本上测量，不经过播放时的防翻校正。

| 保留固定边 | 原笔迹翻面次数 | 原笔迹最低面积比 | 限制时刻及面号 | 建议保留的改动 | 复测最低比 | 复测翻面 |
|---|---:|---:|---|---:|---:|---:|
| 是 | 876 | −305.067% | 2 秒，woven 36 | 6.539% | 4.123% | 0 |
| 否 | 1047 | −391.954% | 2 秒，woven 38 | 5.182% | 4.123% | 0 |

放开固定边时 32 号点落笔后的辅助骨为 0.0414564745。另查 1% 轻笔迹原量提交，Esc 不改工程，改姿态会取消旧建议，多片同步改动只需一次撤销。结果描述离散时刻的局部几何，未覆盖所有外轮廓自交。

## 离线创作台 · 双构建断网复验

[页面和工程结果](showcase.json)来自 Chrome 159 断网运行。按[构建说明](../离线创作台.md)生成原生包和带有可选资源的版本，并对两者执行 `verify_showcase.py --gpu`。原生包 51 页 89 次访问，完整包 54 页 92 次访问。首页按 320、390、760、940、1180 像素宽度检查，全部链接目标存在。18 个工程在编辑器下载、从空白页重开、SVG 和 WebGL 2 播放，检查起点、预演时刻、70% 处、终点和回跳。参数、骨矩阵、插槽、翻面记录一致，检查时刻未见翻面。验证主动阻止页面调起设备，直播输入的实际测试请另看 X04。

## L08 / R04 / R05 · 图集与画面坐标

用原生 SVG 的屏幕矩阵核对 `preserveAspectRatio`。缺省、非等比和 9 种锚点各自的等比保留与填充裁切，共 20 种设置，含偏移画幅和横竖屏切换。直接检查剑尖位置角度、头盔顶点和区域命中，逐帧比对预乘颜色和覆盖率。最大坐标偏差小于 0.00003 像素，最大角度差小于 0.000002 度。[AMD](view-fit-amd.json) · [软件](view-fit-software.json)

Phaser 3.90.0 断网使用本地角色池。保留原纹理检查，再以 816 × 600 纹理对 360 × 300 原稿检查 `none`、`xMaxYMin meet` 和 `xMinYMax slice`，镜像、相机和容器变化后逐次截屏找出标记中心。WebGL 与 Canvas 各 16 组中最大偏差 0.416 像素。两者的角色池内部均使用 WebGL 2。[挂点、命中和场景释放](phaser-fit-amd.json)

`python test_atlas_browser.py capture.json --summary report.json --fixtures shade flower garb elbow` 复测已确认的整片发色、局部补绘后的花袖、组合穿戴和三层屈肘。两档倍率、三种采样、预乘或直通透明度、四档缩放，总计 192 次画面对照。发色页边长限制为 352，在高档位拆成 6 页。与现场生成相比，集显实测所有样本单通道差不超过 1/255，边缘平均差最大 0.00424/255。页内颜色、绘制次数和纹理字节数另行核对。[图集复核](atlas-layered-amd.json)

## 42 组冻结长测 v10

本地版本 `f9e5be5`，Windows 11、Chrome 159、AMD Radeon 集成显卡、ANGLE D3D11，1280 × 720。每组至少 300 秒，实例分时起播。按 30 fps 的 33.33 ms 帧间隔预算，39 组达标，共 1,921,660 帧。31,997 次骨矩阵和姿态抽查最大差为零，WebGL 错误、残留宿主节点均为零。前三列为帧间隔 P95 毫秒，更新列为求值和提交的 P95 毫秒。其中硬件为 13 项场景各 3 组，全部达标。硬件共 1,906,075 帧，仍有 18 个单帧超过 33.33 ms。末列为合成和主体的总绘制次数。单列的袖口软件行是 SwiftShader，3 组都超预算，延迟均出现在浏览器回调之间，30 人更新 P95 为 2.0 ms。机器上同期另有开发回归，结果用于记录当次真实负载。新加入的四个画稿和图集跨页合批尚未进入这一版。

| 试件 | 30 人 | 10 人 | 1 人 | 30 人平均 fps | 30 人更新 | 30 人最多绘制次数 |
|---|---:|---:|---:|---:|---:|---:|
| [琥珀 avatar](batch-avatar-v10.json) | 6.2 | 6.2 | 6.2 | 164.77 | 1.6 | 1 |
| [踏浪游鲤旗 banner](batch-banner-v10.json) | 6.2 | 6.2 | 6.2 | 164.76 | 3.1 | 1 |
| [金羽 game](batch-game-v10.json) | 6.2 | 6.2 | 6.2 | 164.77 | 1.4 | 1 |
| [星岚 lantern](batch-lantern-v10.json) | 6.2 | 6.2 | 6.2 | 164.72 | 3.0 | 9 |
| [本机三轴头稿 portrait](batch-portrait-v10.json) | 13.3 | 6.4 | 6.2 | 109.20 | 11.9 | 1 |
| [包围框比例裁剪 ratio](batch-ratio-v10.json) | 6.2 | 6.2 | 6.2 | 164.52 | 1.0 | 5 |
| [十图块 resource](batch-resource-v10.json) | 6.2 | 8.6 | 6.2 | 164.74 | 1.8 | 18 |
| [袖口 sleeve](batch-sleeve-v10.json) | 6.2 | 6.3 | 6.2 | 164.76 | 1.7 | 1 |
| [袖口 SwiftShader software](batch-software-v10.json) | **96.6** | **73.5** | **41.9** | 11.25 | 2.0 | 1 |
| [回锋 strike](batch-strike-v10.json) | 6.2 | 6.2 | 6.2 | 164.73 | 3.5 | 1 |
| [回眸 turn](batch-turn-v10.json) | 6.2 | 6.2 | 6.2 | 164.74 | 3.8 | 50 |
| [发束合成 veil](batch-veil-v10.json) | 6.2 | 6.2 | 6.2 | 164.71 | 2.7 | 8 |
| [金羽守望 watch](batch-watch-v10.json) | 6.2 | 6.2 | 6.2 | 164.75 | 2.5 | 1 |
| [镜像移动遮罩 window](batch-window-v10.json) | 6.2 | 6.2 | 6.2 | 164.77 | 1.0 | 10 |

## L08 / R05 · 原稿混色与缩小采样

在 Windows 11、Chrome 159.0.8154.113 上检查实际像素。硬件为 AMD 集显 D3D11，软件为 SwiftShader。参考 [W3C 合成与隔离](https://www.w3.org/TR/compositing-1/)、[SVG 绘制顺序](https://www.w3.org/TR/SVG/render.html) 及 [GLSL ES 3.00 纹理查询](https://registry.khronos.org/OpenGL/specs/es/3.0/GLSL_ES_Specification_3.00.pdf#page=107)。

- `test_parts_browser.py` 的 [集显](original-blends-amd.json) 和 [软件](original-blends-software.json) 各 246 组，六处取色对独立公式。20 × 5 × 2 组 Studio 规则，加上 46 组行内和样式表、无 ID、隔离或半透明父组等原稿情况。按 255 计，WebGL 峰差分别为 3.713、3.686，SVG 均为 3.886。整图逐像素最大通道差的平均值最差约 0.86。
- `test_batch_parts.py` 的 [集显](blended-pages-amd.json) 和 [软件](blended-pages-software.json) 各 10 场景 58 组。涵盖 30 与 33 个实例、跨页、重叠、上下文丢失后恢复和释放。分开画的对照最大通道差为 0，交叠时为 1。
- [原稿两页合批开关](shade-page-passes.json) 从 ed8516a 分出对照，只在对照关闭跨页的连续绘片合批。30 人、1280 × 720、15 倍纹理、95,957,880 字节纹理、每帧顶点上传 264,960 字节。开、关、关、开各 10 秒，绘制次数 7、123、123、7，P95 帧间隔分别为 9.4、9.7、8.9、8.8 ms。绘制调用下降，短测的时间差很小。
- `test_batch_sampling.py` 的 [集显](solid-sampling-amd.json) 和 [软件](solid-sampling-software.json) 各 2,304 帧查邻块串色，污染均为零。四点共用缩小层级后再单独开关纯色优化，两端各 180 帧逐字节一致。原页和预制位图中，单像素孔洞、一级色差和半透明细线都令该块保留完整采样。
- `test_batch_browser.py --capture` 的 [集显](visual-layered-amd.json) 和 [软件](visual-layered-software.json) 各 45 组 341 帧。与 SVG 对照，各自最差帧 MAE 1.470、1.276，最大通道差超过 48 的像素占比最高 1.314%、0.973%，Alpha 大差最高 0.675%、0.309%。沿用小于 2、2.5%、1% 三条限制。两套命令使用各自的输出路径，软件端追加 `--software`。

## A08 / S06 · 帧间运动、瞬移与换向

[十秒披风的四组数据](bone-bake-subframes.json)使用相同原稿、九骨、同一播放区间及 0.04 的容差。30 fps 下原 301 个输出时刻依然有用。若在 8.01 秒把髋从 207 瞬移至 95，并在 8.01、8.02 秒复位三组披风物理，单按整帧记录会在 8.00 到 8.0333 秒之间引入大幅滑动。参考 [Autodesk 的子帧烘焙与容差](https://help.autodesk.com/view/MAYAUL/2026/ENU/?guid=GUID-A11424B4-8384-4832-B18D-01264E1A19D1)及 [Spine 的物理复位](https://us.esotericsoftware.com/spine-physics-constraints)。

烘焙后 JSON 重开，停用原约束、控制骨驱动、摆链、主轴参数和属性轨道。在 960 Hz 的 9,601 个时刻及两个复位动作的前一微秒、当刻、后一微秒，检查九骨根部、骨端和等长侧轴，并比对原摆链输出参数。加密组以 480 Hz 检查，另取输出帧、源键和阶跃两侧，按容差的 75% 减键。

| 记录方式 | 骨键数 | 9,607 次检查的峰差 | 超 0.04 次数 | 摆链参数峰差 |
|---|---:|---:|---:|---:|
| 世界，按帧 | 652 | 79.112916 | 2,247 | 0.085393 |
| 世界，加密 | 1,894 | 0.033576 | 0 | 0.029981 |
| 局部，按帧 | 1,278 | 79.111200 | 2,258 | 0.085393 |
| 局部，加密 | 4,122 | 0.033576 | 0 | 0.029981 |

加密组六个复位检查点的峰差小于 1.2 × 10⁻¹³。另用 0.85 权重的 IK 方向片段测试线性和正弦淡变，按实际有效权重查离散开关。线性进入的前一千万分之一秒，原错误为 58.904 个源单位，修正后进入、退出两侧和当刻骨矩阵均一致。使用 `node verify_bake_grid.mjs 输出.json`、`node --test test_bake_grid.mjs test_studio_final_pose.mjs` 和 `python -m unittest test_bone_physics_browser` 复测。独立录制文件保留实际已有时刻。

## R05 · 独立线程与共享画布

使用 `d047e5d`、Chrome 159.0.8154.113 在本机离线打开 SDK。同步和并行端各创建一个独立 WebGL 2 上下文，保持视口、演员矩形与相位一致。两套画布直接读回完整 RGBA。还用屏幕挂点、骨矩阵、活动骨、翻面索引、换装、事件和时间戳逐项比较。渲染正确性与帧间隔分别验收。

[双后端逐例报告与引用回收](parallel-frames-v1.json)包含 31 个公开案例、两份个人工程的摘要及采样计数。两份工程各测 1、10、30 人。个人原稿与图像不随报告提供。

| 后端 | 组合 | 536 × 318 整帧 | 角色对照 | 事件 | 最大通道差 |
| --- | ---: | ---: | ---: | ---: | ---: |
| AMD D3D11 | 37 | 398 | 2,193 | 108 | 0 |
| SwiftShader | 37 | 398 | 2,193 | 108 | 0 |

- `test_batch_parallel.py` 使用 3 个线程测公开案例，另以 `--workers 4 --counts 1 10 30 --project 工程路径` 测两份用户稿。加 `--software` 复测软件路径。覆盖交替移除和添加演员、重复提交拦截、求值时销毁及两端同步丢失和恢复显卡上下文。离屏纹理池取历史最大使用量，恢复前和恢复后分别比较两端显存统计。
- `test_sdk_lifecycle.py` 的 SVG、同步、并行各 500 个实例，跟踪 1,510、530、530 个弱引用，回收后均为零。`test_sdk_screen.py` 使用独立 HTML 锚点核对双层阴影树、非整数缩放、倾斜和镜像。同步与并行的最大屏幕误差均约 0.0265 px，反算约 0.0364 源单位，角度误差小于 0.0102°，6 次命中均通过。
- `test_workspace_export.py` 对照编辑器下载和 CLI，148 个 SDK 文件、交互、分场和直播页字节一致。断网切换同步、并行、采样与实例数。另用本机同源 HTTP 加载导出的独立模块，10 人 7 帧共 69 次角色对照，通道峰差 0。

[白羽全身稿四轮短测](parallel-short-v1.json)按 SDK 文件摘要区分，1280 × 720、独立相位，使用本机 AMD 集显。每轮的耗时和超预算帧均保留。表中为帧间隔 P95，单位毫秒，空格表示该轮未测。

| 阶段 | 每组时长 | 1 人 | 10 人 | 30 人 |
| --- | ---: | ---: | ---: | ---: |
| 原动态眼部数组 | 16 秒 | 7.3 | 23.3 | 64.0 |
| 显卡内复制更新层 | 16 秒 | 6.2 | 20.2 | 53.0 |
| 四线程首版 | 24 秒 | 19.6 | 16.4 | 57.3 |
| 四线程统一提交 | 78 秒 | | | 41.1 |

30 人最后一轮 2,644 帧、平均 33.89 fps。431 帧超出 33.33 ms，未通过 P95 门槛。较轻负载下同步路径开销可能更低。每轮都另行重放输入间隔，姿态和骨矩阵最大误差为零。短测与冻结版五分钟结果分开，未将同一台机器可变负载下的差异全部归因于实现。

## 2026-12-26 · A08 / X04 · 两份工程的试播动作回编

[原始统计和抽查时刻](stream-takes.json)只含文件指纹和数值。实稿与动作留在本机。测试使用 Chrome 离线直播台、WebGL 2 和内置示范动作，禁止访问摄像头与麦克风。在渲染原频率下按 30 Hz 上限留取实际姿态，最后保留停止时刻。白羽的 17 个目标含两个常量，三轴头的 7 个均有变化。

| 工程指纹前八位 | 时长（秒） | 帧数 | 最长间隔（毫秒） | 录制值 → 线性键 | 逐点最大绝对差 | 编辑器抽查峰差 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| de5554e8 | 600.1079 | 17,979 | 230.6 | 305,643 → 155,119 | 0.00099994 | 0.00097226 |
| 00a5a5a2 | 15.0391 | 451 | 66.7 | 3,157 → 2,033 | 0.00099442 | 0.00098665 |

第一份与多实例长测同时执行。采样有停顿，文件中存储实际时间，未补造中间样本。比较只覆盖采集到的数值。试放不改修订号，应用覆盖后第一份主轴从 24 秒延长至录制末尾，第二份保留原来 30 秒。重新下载、撤销、离线重开后逐一对比回放姿态。覆盖层结束点处于主轴内部时，结束时刻归给底层，因此第二份回放抽查 6 点，第一份含末帧共 7 点。

自备工程及对应的直播预设，两个输出目录均需使用新名称。可用 `python -B -X utf8 test_stream_take.py model.svgrig.json take --profile settings.json --seconds 600` 生成动作，再用 `python -B -X utf8 verify_recorded_take.py model.svgrig.json take/take.json check` 核验。两项脚本无需设备权限。

## 2026-12-26 · 双稿定位刚性支点

在[原有七组](pin-window/README.md)中，从登记支点生成旋转 −13.25° 的第二稿。测试用浏览器原生矩阵折回局部坐标，保留 8 位小数。求解器只接触两份静态 SVG 和画幅，自行确定移动绘片、旋转轴和角度。原有归属类别仅用于后续建模。再使用 ±6° 的登记曲线，按长边 1,024 像素、每秒 24 帧播放含首尾的两秒动作。

- [23 份历史原稿](pose-axis.json)均选中登记绘片，支点最大距离为 0.000050005 个根坐标单位，角度误差低于 0.000000072°。1,127 对画面最大通道差为 8/255，超出 8/255 的像素数为 0，所有样例满足原来的局部动作评分。
- [跨组联动](pose-group.json)用同一个按钮从空选区寻找衣片和扣件。两件之间和最前方各有一个静止件。转角 −32.5°，新参数范围 ±33°，另以 ±20° 的动作与两种原生变换对照 49 帧，逐像素一致。含文件迟到、错误稿、不兼容图形保轴和手机窗口回读。
- 初测 13/23。十份 Inkscape 视图信息曾被当成绘片，修复后重测全组。历史测试均使用合成的第二稿，不能推算单图自动建骨、未知作者的识别率或实际修正工时。操作、复测和算法限制见[双稿求轴](../structure.md#从同一张画的两个姿态找到支点)。

## 2026-12-26 · 并行舞台连续存储与笔触输出

[四轮间隔记录](shared-points-short.json)采用 b9befe8 临时 SDK、浏览器独立页面和 30 个错相实例，按 A/B/C、C/B/A 交替，4 个线程，每页预热 32 帧后每次测量舍弃 3 帧，保留 110 帧。每种方式 440 帧。白羽工程指纹见数据。原来逐点拆包、普通网格直读、再合并重复笔触的中位数分别为 26.3、24.2、22.4 毫秒，P95 为 31.4、30.1、28.4 毫秒。混合负载下的定帧步长实验，仅用于决定实现，不计作 300 秒稳定基线。

`test_batch_buffer.mjs` 逐点独立计算笔触和角色矩阵。另在 `test_batch_parallel.py` 中通过真实转移缓冲后暂缓消息交付，模拟下一帧未到便恢复上下文，要求本帧在恢复事件内就与同步画布一致。

### 并行传输进行中的上下文丢失

[9f1efd8 双后端逐例与回收](parallel-frames-v2.json)使用上文相同命令。额外在工作线程已取得下一帧缓冲、主线程还没收到返回值时触发丢失和恢复。恢复回调内立即比较最后一帧，再放行新帧。集显与软件各 37 组、398 帧、2,193 次角色对照及 108 个事件，峰差 0。SVG、同步和并行各销毁 500 个实例，垃圾回收后 2,570 个弱引用无存活。

### 双后端整套画面与透明图集

[两版和两种后端的逐场景数据](gpu-images-v13.json)包括 b9befe8 和 9f1efd8。每种组合运行 `test_batch_browser.py --capture` 共 51 组 403 帧，集显与软件后端的整幅平均绝对差峰值分别为 1.470 和 1.276 以内。均通过原有的颜色和透明度检查。

每种组合另跑 `test_batch_parts.py` 的 88 次分组与独立绘制，最大通道差 1，恢复上下文 15 次。`test_parts_browser.py` 检查 246 个合成状态。`test_batch_sampling.py` 以三种采样器各对照 768 帧，另测 180 帧纯色内部，峰差 0。

`test_atlas_browser.py` 按两种透明存储、两级倍率与三种采样器导出和加载。两份本机个人稿每份 48 帧，集显峰差 2，软件峰差 0。早期版本 1bf3f60 的阴影、花袖、换装和屈肘四份独立样例每个后端 192 帧，集显峰差 1，软件峰差 0。记录只包含工程摘要与统计，不随库分发个人画稿。

### 分层眼睛的共享绘片

[画面、上传和并行结果](eye-paints.json)。用 `test_batch_browser.py --capture` 对照眼白、瞳孔、高光、闭眼漏色和前景遮挡。每个后端各 1 与 30 人、各 17 帧。集显在 960 × 540 的 30 人纹理估算由 365,202,252 降至 28,176,652 字节，最大整帧平均差由 0.61048 到 0.61637 以内，未改变验收阈值。

`test_batch_parts.py` 直接记录两人首次、静止、仅第二人更新、全部释放的控制数据，三种采样器和两种后端分别为 512、0、256、0 字节。另测小容量回退、独立合成和真实上下文恢复。分开的绘片使用程序内静态数组与顶点和片元参数，合在一个绘图组的眼睛仍可逐实例画入离屏页。

`test_batch_parallel.py --workers 4 --counts 1 10 30 --fixtures eyes face`，再分别加 `--project` 测两份本机角色。集显和软件各 12 组、156 帧、2,120 次角色对照，逐像素一致。并行对照使用清理重复状态前的版本，其后重跑三种采样、画面和释放测试。

### 多人局部交叉绘序

[局部交换实测](local-crossing-gpu.json)中，硬件和软件分别对照 28 帧矩形、带孔曲线与叠加色块，98 帧原稿，12 组独立分层和 20 帧双工作线程。两个后端的单线程及双工作线程逐通道差 0。AMD 集显，30 个错相实例单独绘制时，发束 145 次、曲线区 228 次，合批为 7 次、11 次。重叠窗口仍保持顺序，合成与分开读取再合并最大差 1 级。以保护半透明覆盖为先，分区重叠时用遮罩并集，参数区间互斥的矩形使用四角直接裁剪。

以 1024 × 768 实播开发原画，24 fps 共 49 帧，两版共同绘面和独立绘片最大整帧 MAE 分别为 0.22655、0.21296 以内。同一集显把矩形改为直接裁剪后，绘制 10 次降至 6 次，纹理从 35,823,612、53,372,712 字节降至 23,152,832、30,054,832 字节。独立绘片在软件后端再做普通及预乘图集预编译对照，最大差 0。

### 局部渐变遮挡与全图回归

[遮挡回归](local-matte-gpu.json)对照前景透明度 65%、表面透明度 72% 的交点。参数从中立走到两侧极值再返回，在每个交点上用实际权重独立计算透明度，允许差 2 级。两种后端各用 28 帧核对刚性表面、正负深度和同层发束摆动，另测 12 组独立合成和 20 帧双工作线程。集显和软件端大色差像素峰值均低于 0.11%。

[版本 55f1cf6 的全图回归](gpu-images-v15.json)在此前局部绘序版本冻结后运行。两种后端分别通过 51 组 403 帧、15 种合成的 88 次比较、246 处局部读数及三类采样。独立合成的单通道峰差 1 级，15 组均恢复上下文。两份本机工程每种后端各取 12 档共 48 帧，原始图像与源码留在本机。

### 93 组冻结长测 v11

快照 `1bf3f60`，2026-12-24 与 12-26 分两次完成。同一台 Windows 11 电脑、Chrome 159、1280 × 720，实例动作错开。每个数量单独运行至少 300 秒，P95 帧间隔不超过 33.33 ms 计为达到 30 fps 预算。AMD 集成显卡 ANGLE D3D11 为 85/90，软件后端同一份袖子 3/3。总计 4,141,687 帧，其中 32,285 帧超预算。68,976 次对照的姿态与矩阵差异为 0，各组未报告 GL 错误或释放后残留节点。

各组含独立原始记录。cape 的 30 人与后两档跨两次试跑，工程、SDK、浏览器、设备与启动参数字段相同。lantern 为星岚九格头稿，portrait 为本机绯翼三轴头稿。加粗项超预算。测试期间同时有开发与浏览器负载，不能把此次测量当成空闲机器性能。后续复测单列，保留这五项的失败。

| 场景与版本 | 1 人 P95 ms | 10 人 | 30 人 | 帧数 | 对照 | 超时 |
|---|---:|---:|---:|---:|---:|---:|
| [avatar v11](batch-avatar-v11.json) | 9.9 | 10.2 | 8.2 | 126905 | 2113 | 1895 |
| [banner v11](batch-banner-v11.json) | 6.2 | 6.3 | 6.6 | 146263 | 2436 | 80 |
| [cape v11](batch-cape-v11.json) | 6.2 | 6.2 | 6.2 | 148195 | 2468 | 5 |
| [collar v11](batch-collar-v11.json) | 6.2 | 6.2 | 6.2 | 148105 | 2467 | 3 |
| [cut v11](batch-cut-v11.json) | 6.3 | 15.5 | 10.4 | 128148 | 2135 | 27 |
| [dial v11](batch-dial-v11.json) | 6.2 | 6.2 | 6.2 | 148168 | 2468 | 3 |
| [elbow v11](batch-elbow-v11.json) | 6.2 | 6.2 | 8.4 | 146093 | 2433 | 6 |
| [face v11](batch-face-v11.json) | 6.2 | 6.2 | 6.2 | 146537 | 2441 | 213 |
| [flip v11](batch-flip-v11.json) | 6.2 | 6.3 | 6.6 | 146722 | 2444 | 161 |
| [flower v11](batch-flower-v11.json) | 6.3 | 6.2 | 6.2 | 148277 | 2469 | 0 |
| [game v11](batch-game-v11.json) | 6.7 | 7.1 | 7.6 | 143794 | 2395 | 238 |
| [garb v11](batch-garb-v11.json) | 6.2 | 6.2 | 7.6 | 138312 | 2304 | 1260 |
| [gate v11](batch-gate-v11.json) | 6.3 | 6.3 | 6.2 | 148092 | 2466 | 8 |
| [grip v11](batch-grip-v11.json) | 6.2 | 6.2 | 6.2 | 148256 | 2469 | 0 |
| [hair v11](batch-hair-v11.json) | 6.2 | 6.2 | 6.2 | 148250 | 2469 | 2 |
| [lantern v11](batch-lantern-v11.json) | 22.1 | 32.4 | **127.7** | 83718 | 1394 | 5880 |
| [portrait v11](batch-portrait-v11.json) | 6.2 | 12.9 | **38.5** | 109639 | 1825 | 3399 |
| [projection v11](batch-projection-v11.json) | 6.2 | 6.3 | 6.5 | 133325 | 2220 | 1729 |
| [ratio v11](batch-ratio-v11.json) | 6.8 | 6.3 | 6.3 | 140408 | 2338 | 946 |
| [resource v11](batch-resource-v11.json) | 24.3 | **68.4** | 24.2 | 81524 | 1357 | 5603 |
| [river v11](batch-river-v11.json) | 6.2 | 6.2 | 6.2 | 148248 | 2469 | 0 |
| [shade v11](batch-shade-v11.json) | 6.2 | 6.2 | 10.3 | 135279 | 2253 | 3 |
| [slash v11](batch-slash-v11.json) | 6.2 | 6.2 | 6.3 | 148064 | 2466 | 7 |
| [sleeve v11](batch-sleeve-v11.json) | 7.4 | 6.9 | 6.8 | 145928 | 2430 | 90 |
| [software v11](batch-software-v11.json) | 22.6 | 23.5 | 29.1 | 39743 | 662 | 7 |
| [step v11](batch-step-v11.json) | 6.2 | 6.2 | 6.2 | 148274 | 2469 | 0 |
| [strike v11](batch-strike-v11.json) | 6.2 | 6.2 | **42.5** | 113260 | 1886 | 5814 |
| [turn v11](batch-turn-v11.json) | 6.3 | 6.2 | 6.2 | 148034 | 2466 | 6 |
| [veil v11](batch-veil-v11.json) | 6.5 | 6.4 | 6.3 | 146663 | 2443 | 137 |
| [watch v11](batch-watch-v11.json) | **36.4** | 7.1 | 6.2 | 112232 | 1869 | 4734 |
| [window v11](batch-window-v11.json) | 6.7 | 6.6 | 6.3 | 147231 | 2452 | 29 |

其余内置样例使用 `python -B -X utf8 benchmark_batch.py 输出.json --fixture strike --counts 30 10 1`，将 strike 换成场景名。software 使用 `--fixture sleeve --software`，两份独立工程用 `--project` 替代 `--fixture`。原始记录中的 modelSHA256 与 sdkHTML 用于核对实际输入和构建。

### 同版五组复测 v11

仅复测前表超预算的 5 档。2026-12-26 10:05 至 10:30 UTC，快照 `1bf3f60`。逐一比较了工程和 SDK 哈希、Chrome、启动参数、硬件等所有非采样字段，以及采样内的显卡标识。各项一致。复测期间暂停团队的并行浏览器与重负载批测试，保留日常开发和机器上的其他活动。

原先的星岚 30 人、绯翼 30 人、resource 10 人、strike 30 人、watch 1 人 P95 依次为 127.7、38.5、68.4、42.5、36.4 ms。本次 212,612 帧有 1,240 帧超预算。5 档 P95 均在预算内，3,540 次姿态和矩阵抽查差为 0，无 GL 错误及残留节点。只对同机并发环境变化提供观察，不能归因于算法提速，也不保证其他机器的帧率。

| 场景与版本 | 1 人 P95 ms | 10 人 | 30 人 | 帧数 | 对照 | 超时 |
|---|---:|---:|---:|---:|---:|---:|
| [lantern v11-idle](batch-lantern-v11-idle.json) | — | — | 6.3 | 45119 | 751 | 510 |
| [portrait v11-idle](batch-portrait-v11-idle.json) | — | — | 21.8 | 21115 | 351 | 641 |
| [resource v11-idle](batch-resource-v11-idle.json) | — | 7.2 | — | 48232 | 803 | 1 |
| [strike v11-idle](batch-strike-v11-idle.json) | — | — | 6.2 | 49039 | 817 | 48 |
| [watch v11-idle](batch-watch-v11-idle.json) | 6.2 | — | — | 49107 | 818 | 40 |

### 眼睛贴图和两个整稿的五分钟复测

v13 对应 `9f1efd8`，v14 对应 `a22fcfc`。Windows 11、AMD 集显、Chrome 159、ANGLE D3D11、1280 × 720，各实例错开动作。每个数量单独运行至少 300 秒，以帧间隔的 P95 不超过 33.33 ms 为 30 fps 预算。加粗的样本超预算，破折号表示未测。对照列按帧抽查姿势与矩阵，超时列为各档超过单帧预算的总次数。测量期间有其他任务并发，两轮系统负载不同，结果不作为严格隔离的提速倍数。

| 场景与版本 | 1 人 P95 ms | 10 人 | 30 人 | 帧数 | 对照 | 超时 |
|---|---:|---:|---:|---:|---:|---:|
| [eyes v13](batch-eyes-v13.json) | 6.3 | **41.2** | **116.6** | 61348 | 1022 | 5910 |
| [snow-p4 v13](batch-snow-p4-v13.json) | 9.1 | 27.3 | **61.0** | 71822 | 1195 | 6556 |
| [snow v13](batch-snow-v13.json) | 24.6 | **44.8** | — | 43368 | 722 | 2422 |
| [trails v13](batch-trails-v13.json) | 6.7 | 6.8 | 6.5 | 147186 | 2452 | 33 |
| [warped v13](batch-warped-v13.json) | 6.3 | 6.6 | 6.2 | 140587 | 2341 | 911 |
| [wing v13](batch-wing-v13.json) | 7.6 | 16.7 | 33.3 | 93514 | 1557 | 875 |
| [eyes v14](batch-eyes-v14.json) | 6.3 | 6.9 | 6.3 | 139397 | 2322 | 1222 |
| [snow-p4 v14](batch-snow-p4-v14.json) | 9.9 | 14.6 | 30.1 | 89140 | 1484 | 410 |
| [wing v14](batch-wing-v14.json) | 8.2 | 16.5 | 31.3 | 93503 | 1557 | 788 |

v13 共 17 组 557,825 帧，4 组 P95 超预算。v14 共 9 组 322,040 帧，均在预算内，仍有 2,420 次单帧超时。14,652 次抽查的姿势和矩阵偏差均为零，无 GL 错误，退出后未残留挂载节点。

**eyes** 为动态虹膜与眼睑。30 实例用同一份模型，贴图占用由 636,822,800 降到 50,348,752 字节，v14 的眼睛控制数据为 7,680 字节。**warped** 与 **trails** 用来检查形变和多图层合批。**wing** 是本机三轴头像。**snow** 与 **snow-p4** 分别用主线程及四个独立工作线程求解本机全身模型。整稿只保留内容摘要和统计数据。v14 的三轴头与全身 30 人 P95 分别为 31.3 和 30.1 ms，仍靠近预算。

复核时使用 `benchmark_batch.py`，传入对应的样例或自有工程，沿用默认错相，指定 `--counts 30 10 1 --seconds 300`，白羽并行组再加 `--workers 4`。SDK 文档摘要、硬件后端、帧数、延迟、显存和进程峰值见每行链接。

## 暂缓其他浏览器和重测试后的同版复测 v14

再次冻结在 `a22fcfc`。白羽用四条 Worker，绯翼用同步合批。逐项比对原始报告头、SDK 文件摘要和实际图形后端，两边一致。各组在同机串行 300 秒，P95 列为毫秒。暂缓的是本项目的其他浏览器与重型测试，未控制整机调度和外部活动。

| 整稿 | 1 人 | 10 人 | 30 人 | 实测帧数 | 姿态与矩阵抽样 | 单帧超预算 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [snow-p4 v14-idle](batch-snow-p4-v14-idle.json) | 6.3 | 10.6 | **53.6** | 99802 | 1662 | 3826 |
| [wing v14-idle](batch-wing-v14-idle.json) | 6.3 | 8.3 | 15.3 | 125806 | 2096 | 26 |

本轮 6 组 225,608 帧，3,758 次对照均为零差。没有 GL 报错或残留节点。共 3,852 帧超过 33.33 ms。绯翼 30 人 P95 从 31.3 降至 15.3 ms，白羽同期从 30.1 升至 53.6 ms，未达标。白羽 30 人更新耗时的 P95 为 46.0 ms，3,511 次超时里有 2,740 次上一帧的更新本身已超预算。这个计时包括等待 Worker、求值、裁剪和提交，不能单凭它判定瓶颈。保留两轮结果。

## R03 与 R05 · SVG 路径约束

沿父骨运动的原稿路径分别在 SVG、无界面 SDK、合批和独立 Worker 实例中复测。[硬件与软件两组数据](moving-guides.json)各 8 个错序时刻。无界面和同步合批的世界矩阵相同，和浏览器 SVG 的矩阵元素最大差低于 0.000001。两种后端与 SVG 的最坏单帧平均差分别为 0.174 和 0.135 个色阶以内。各以四人两线程测 9 帧、35 次角色对照，经过画布丢失与恢复，和同步画布逐通道相同。

在 `studio` 运行 `python test_batch_guides.py 新目录`，另一次加 `--software`。无法独立解析几何坐标的样式不在此范围。

## R05 · 独立时钟和同表主轴通道

SDK 只在载入不可变模型时拆出姿势底值。时间、插值曲线及浮点精度一致的主轴通道共用一次关键段搜索。循环角度、越界限制和数值仍逐通道处理。新工作区播放和用户编辑的文档互相隔离。

[独立求值原始数据](master-clock.json)使用 9ce0844 为基准。取原生 SDK 工作线程初始化时传入的模型和画幅测量，在不同 Node 进程中复用 `batch-worker.mjs` 的收发入口，跳过跨线程通信与绘制。每批 8 个错相实例，预热 90 帧，白羽每轮取 280 次更新，绯翼取 560 次。6 轮交替先后次序，逐轮 P50 的中位数分别由 3.778 降至 3.476 ms、0.924 降至 0.913 ms。绯翼差值很小。不能由此推算整屏帧率。

另在同一进程给两版传入相同的不等步长，共 10,880 个角色帧，表面缓冲 52,716,800 个 Float64 逐字节一致，观察结果序列化后相同。同进程计时中白羽候选为基线的 1.102 倍，相同代码对照也达 1.130 倍，因此同时保留独立进程测量。可用 `node --test test_studio_runtime.mjs` 复核同表通道、相同时间不同曲线、浮点键和循环端点。

## A06 · 密集网格的材料逆映射

[分离轴投影](https://dyn4j.org/2010/01/sat/)用来判断两个三角形是否穿过彼此。改动将三条边的法向量和本面的区间按面计算一次，仍检查邻面投影和相切点对应的原画位置。交叉但无内含顶点、同一点对应两套材料和退化三角形继续拒绝，详见 `test_exposure_mesh.mjs`。

[本地试验](inverse-cost.json)取 [hotta 舞者](https://openclipart.org/detail/321883/a-girt-dancing)的 24 × 32 格、1,536 个三角形。对同一组 195 个变形网格交替调用 9ce0844 和新版 `inverseSurfaceMap` 三轮，整组中位耗时从 8,339 降到 1,073 毫秒。另取 30,000 组异向、随机旋转、跨尺度和紧邻样本，成功或错误类型与原版一致。只统计逆向检查，不含渲染、播放、封装和命令行开销。

## 三十人同屏并行复测 v15

冻结 `18a5c2b`，Chrome 通过 ANGLE D3D11 使用本机 AMD 集显，1280 × 720。每次在新的浏览器里运行 300 秒，只测三十人错相整稿。白羽依次使用四条、六条 Worker，绯翼用同步合批。期间本机另有制作和浏览器回归在运行。下表为帧间隔 P95，单位毫秒，破折号表示本轮没有采集。

| 整稿 | 1 人 | 10 人 | 30 人 | 实测帧数 | 姿态与矩阵抽样 | 单帧超预算 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [snow-p4 v15](batch-snow-p4-v15.json) | — | — | **43.2** | 11381 | 189 | 1567 |
| [snow-p6 v15](batch-snow-p6-v15.json) | — | — | 27.3 | 15747 | 262 | 204 |
| [wing v15](batch-wing-v15.json) | — | — | 21.4 | 25604 | 426 | 153 |

共 52,732 帧、877 次抽查。各组最大参数及骨矩阵误差均为零，GL 错误与残留节点均为零。共 1,924 帧超过 33.33 毫秒。白羽四、六线程更新 P95 分别为 42.7 和 27.0 毫秒，各有 1,500 和 196 个超预算帧可以由上次更新超时解释。六线程 P99 仍为 35.1 毫秒，最慢 98.0 毫秒。绯翼同步更新 P95 为 17.0 毫秒，最慢帧间隔 97.4 毫秒。各轮并非同一负载，不能从这三次测量推出所有设备都适合六线程。命令同前，用 `--counts 30`，按表设 `--workers 4`、`--workers 6` 或省略线程参数。

## 八点采样与三十实例 v17

冻结 `a894320`。Chrome 159.0.8154.113，AMD 集显 ANGLE D3D11，1280 × 720，30 个时钟错相。沿用 [v16 的复跑命令和口径](#三十人错相与分段耗时-v16)。每组独立启动浏览器，连续 300 秒，四组串行。测量期间暂停其他浏览器测试与重负载回归，桌面程序及轻量文件、单线程测试保留。单位为毫秒，33.33 毫秒是 30 fps 预算。

| 内容 | 帧数 | 间隔 P95 | 间隔 P99 | 更新 P95 | 单帧最多绘制 | 重放抽样 | 超预算帧 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [绯翼，四线程](batch-wing-p4-v17.json) | 34765 | 10.8 | 22.3 | 8.6 | 1 | 579 | 1 |
| [绯翼，同步](batch-wing-v17.json) | 24042 | 19.4 | 24.1 | 18.4 | 1 | 400 | 57 |
| [发束隔离合成 veil](batch-veil-v17.json) | 49430 | 6.2 | 6.3 | 2.4 | 8 | 823 | 0 |
| [眼部联动 avatar](batch-avatar-v17.json) | 49431 | 6.2 | 6.3 | 1.9 | 1 | 823 | 0 |

共 157,668 帧、4,730,040 次角色更新，取样重放 2,625 次。参数与骨矩阵峰差、GL 错误、销毁后残留均为零。绯翼四线程中最慢线程 P95 为 3.6 毫秒，主线程等待整组的 P95 为 4.1 毫秒，二者重叠。同步求值 P95 为 10.8 毫秒。两种方式均有长帧。整稿只在本机，发行材料保留内容指纹。

[镜像图样](mirror-sampling.json)检验了八点采样的方向性。不同提交之间还存在其他变动，表中耗时不能单独归因于采样点数。

[四点和八点的同版对照](batch-filter-v17.json)只换 `paintSample` 的滤波分支。两套各 55 组、431 帧，其中 18 组各 30 实例。与 SVG 对照，预乘 RGBA 帧均误差从 0.359 降到 0.353，单帧最高值从 1.470 降到 1.424，最大强差像素占比从 1.314% 降到 1.198%。196 帧平均误差降低、200 帧持平、35 帧升高。单帧最大增量为 0.000029，仍满足原画质阈值。这一组仅比较图像。

## 三十人错相与分段耗时 v16

冻结 `8bd2bd8`，Chrome 159.0.8154.113 通过 ANGLE D3D11 使用 AMD 集成显卡，1280 × 720，30 个独立时钟，每组在新的浏览器运行 300 秒。四组串行，暂停其他浏览器回归与重负载测试，保留后台软件和轻量文件工作。每帧更新全部角色，帧间隔含浏览器调度与提交。30 fps 的单帧预算为 33.33 毫秒，表中耗时单位为毫秒。

| 内容 | 帧数 | 间隔 P95 | 间隔 P99 | 更新 P95 | 单帧最多绘制 | 重放抽样 | 超预算帧 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [绯翼，四线程](batch-wing-p4-v16.json) | 31880 | 12.6 | 23.6 | 9.7 | 1 | 531 | 17 |
| [绯翼，同步](batch-wing-v16.json) | 24345 | 19.6 | 24.3 | 18.3 | 1 | 405 | 57 |
| [发束隔离合成 veil](batch-veil-v16.json) | 49421 | 6.2 | 6.3 | 3.0 | 8 | 823 | 0 |
| [眼部联动 avatar](batch-avatar-v16.json) | 49425 | 6.2 | 6.3 | 1.9 | 1 | 823 | 0 |

共 155,071 帧、4,652,130 次角色更新。第 1、16、30 名轮流取样，共 2,582 次，最大参数和骨矩阵误差、GL 错误及销毁残留均为零。绯翼四线程的最长 Worker 和等待全部线程返回的 P95 分别为 4.0 与 4.7 毫秒。两项时间相互包含。同步方式求值 P95 为 10.7 毫秒。单轮中四线程的超时帧数较少。不同系统负载和原稿不可照搬这次的线程选择。

在冻结版 `studio` 运行 `python -B -X utf8 benchmark_batch.py 复测.json --fixture veil --seconds 300 --counts 30 --profile`。眼部试件将 `veil` 换成 `avatar`。本机整稿将 `--fixture veil` 换成 `--project 输入.svgrig.json`，四线程追加 `--workers 4`。原稿只留本机，按报告中的文件指纹匹配。历次 snow 记录是旧 SVG 基准，仅保留原测量，不能用于当前角色演示或推算 06 的帧率。

## 眉线局部纹理与三十实例

[原始数据和两条建稿请求](batch-echo-split.json)。Chrome 159.0.8154.113，AMD Radeon 集显，ANGLE D3D11。1280 × 720，30 个完整视窗、错相时钟，同步更新。每次测量另开浏览器。保留桌面进程和其他轻量操作，测试期间没有同时启动其他重负载。P95 和 P99 统计实际帧间隔，33.33 毫秒为 30 fps 预算。提交计时包含驱动等待，并非 GPU 核心执行时间。纹理字节是渲染器按分配量的统计，不等于驱动总驻留量。

| 阶段 | 时长 | 帧数 | P95 毫秒 | P99 毫秒 | 提交 P95 毫秒 | 纹理字节 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 原始每片独立求值 | 12 秒 | 46 | 318.0 | 387.5 | 6.3 | 424,490,444 |
| 同位网格复用 | 12 秒 | 552 | 42.3 | 60.0 | 35.0 | 424,490,444 |
| 眉线局部刷新 | 16 秒 | 1,607 | 19.6 | 25.7 | 14.7 | 124,869,260 |
| 局部刷新长测 | 300 秒 | 29,857 | 20.2 | 27.3 | 15.3 | 124,869,260 |

前三行仅用于定位开销。长测更新 895,710 次，497 组重放的参数与骨矩阵峰差均为零。24 帧超预算，最长连续一次。GL 错误和销毁后的残留节点均为零。帧率和延迟依赖模型、画幅、驱动和硬件。

### 同一条路径上的动静笔触

实色轮廓使用 [Canvas Path2D](https://html.spec.whatwg.org/multipage/canvas.html#path2d-objects) 重建当前路径，遵循 [SVG 的填充规则](https://www.w3.org/TR/SVG2/painting.html#FillRuleProperty)。每个有移动控制点的子路径都取整条边界，计入曲线的隐式柄、闭合边、所有动作的位移范围和描边。按原始三角面分给每个角色的动态纹理或共用的静止纹理。小纹理仍绘制整条路径在该区域内的结果，内孔和相交的其他笔触都保留。图集不够、嵌套或划分不划算时保持整张。[线性渐变范围](#线性渐变轮廓和隐藏加载)另列。其余不支持的动态笔触继续使用 SVG。内孔、镜像与端点另验单实例和四实例。集显预制与即时图集 48 个对照逐像素一致。原生 SVG 与批绘仍有栅格化差别。

### 复跑眉线压测

从仓库根按[原稿重建](../examples/portrait-echo/README.md#从原画重建)得到 `echo-run/echo.svgrig.json`。下列命令使用 PowerShell 7。这个版本保留逐框的两次撤销顺序。[多框短请求](../examples/portrait-echo/brows.md)按地址比较两根眉毛的 118 点位移均一致，工程顺序和文件散列会不同。

```powershell
$shots = (Get-Content -LiteralPath 'studio/roadmap-evidence/batch-echo-split.json' -Raw -Encoding utf8 | ConvertFrom-Json -Depth 80).requests
$shots[0] | ConvertTo-Json -Depth 80 -Compress | node studio/cli.mjs ai "echo-run/echo.svgrig.json" do - --out "echo-run/trial-batch.json" --brief
if ($LASTEXITCODE) {throw '未能建立基准工程'}
$shots[1] | ConvertTo-Json -Depth 80 -Compress | node studio/cli.mjs ai "echo-run/trial-batch.json" do - --out "echo-run/arch-batch.json" --brief
if ($LASTEXITCODE) {throw '未能建立基准工程'}
(Get-FileHash -LiteralPath "echo-run/arch-batch.json").Hash
python -B -X utf8 studio/benchmark_batch.py echo-run/split.json --project echo-run/arch-batch.json --profile --counts 30 --seconds 300 --workers 0
python -B -X utf8 studio/test_batch_outlines.py echo-run/check --echo echo-run/arch-batch.json
```

基准工程 SHA-256 为 `1d4100fec0abbe52f0c84856bbb8c26e908dd88a040f0591058fba5af1d7fd03`。

## 全透明网格面和实际上传量

[独立五分钟与画面复查](batch-echo-ink.json)沿用[同一个《回声》工程和启动参数](#复跑眉线压测)。在材质坐标中查贴图原有的非零 Alpha 范围。向外多留 19 个纹素，容纳缩小过滤、偏移采样和舍入。三角形三个角都在范围同一侧，才可以省略这张绘片的该面。画面中一条移动的长边可能划过笔触，不能仅凭顶点取样为透明就剔除。动态轮廓分区后只压紧各自需要的点。嵌套投影仍走全网格。原始顶点顺序、碰撞、编辑数据和工作线程的输出保持不变。

| 30 个实例 | 分片 | 分片并去掉全透明面 |
|---|---:|---:|
| 五分钟实绘帧数 | 29,857 | 43,097 |
| 帧间隔 P95 / P99，毫秒 | 20.2 / 27.3 | 9.1 / 16.2 |
| 每帧几何上传均值，字节 | 6,727,603 | 2,933,110 |
| 几何缓冲区，字节 | 29,929,440 | 13,420,800 |
| 纹理，字节 | 124,869,260 | 124,869,260 |
| 超 33.33 毫秒帧数 | 24 | 0 |

共更新 1,292,910 次，取第 0、15、29 号实例，718 组重放的参数与骨矩阵差均为零。首帧另计 619.1 毫秒。该片没有动画事件。卡顿与负载和设备有关，只能据此确认这一次运行的表现。

### 画面与回放

- 对照 `12baa9c`，55 组 431 姿态的 WebGL 帧解码后 RGBA 全同，含原脚本不自动留图的 11 张 480 × 720 资源图，另取内孔、镜像和眉线等 22 帧复查。独立 SVG 对照图在 420 张中有 8 张、16 个像素次不同，15 次仅差 1，另一次透明度差 64。
- 单看 `hair` 的 0.2 秒，960 × 540 的 (298,249)。集显下两版各新开 30 个页面，各自出现相同的三种整图摘要、同样的 64 和 128 两种 Alpha。SVG 宿主内容逐字一致。加 `--disable-gpu-rasterization` 后 12 次都是 87。单独用软件绘制两版发束和薄纱，64 张 SVG 画面全部相同。硬件原生 SVG 逐次重绘可能有差别，做交付像素对照请沿用软件路径。
- 预制与即时图集在两种后端各测 192 帧，涉及 4 稿、2 倍率、2 种 Alpha、3 种过滤和 4 种显示尺寸。峰差集显 1、软件 0。去掉图集的可选 `ink` 字段后按完整网格播放，两个后端各自新旧图集逐像素一致。两种后端各测 33 稿、4 实例、3 工作线程，352 帧共 1,375 组对照无差异，另测《回声》11 帧 43 组。各验 2,304 帧采样、180 帧纯色内部、36 对镜像。
- 在仓库根运行下列命令。使用另一个新目录保存其他版本结果。除长测外，给脚本追加 `--software` 可复查软件路径。硬件结果要先核对实际渲染器。

```powershell
python -B -X utf8 studio/test_batch_browser.py echo-run/frames/compare.json --capture
python -B -X utf8 studio/test_atlas_browser.py echo-run/atlas.json --fixtures banner elbow shade --project echo-run/arch-batch.json
python -B -X utf8 studio/test_batch_parallel.py echo-run/parallel.json --counts 4 --workers 3
python -B -X utf8 studio/test_batch_parallel.py echo-run/parallel-echo.json --project echo-run/arch-batch.json --counts 4 --workers 3
python -B -X utf8 studio/test_batch_sampling.py echo-run/filter.json
```

### 线性渐变轮廓和隐藏加载

[三份工程逐项数据](batch-films.json)固定工程哈希、视口、单人和四人各自的时刻表。取独立 SVG 播放器与 WebGL 2 合批的截图比较，校验时钟对应姿态和事件。MAE 是每张预乘 RGBA 截图所有通道绝对差的均值，下表列组内最高值，末位向上取整，满量程 255。强差是任一通道相差超过 48 的像素占全图比例。列内峰值可以在不同帧。Chrome 159 的两个后端各取 84 张对照，尺寸和帧号见 JSON。

| 工程 | 单人及四人图数 | SwiftShader 最差 MAE | AMD D3D11 最差 MAE | AMD 最大强差 |
| --- | --- | --- | --- | --- |
| 借一页月光 · 眼睑 | 19 + 5 | 0.7091 | 0.8411 | 0.1631% |
| 纸蝶 · 头发 | 37 + 10 | 0.4693 | 0.6595 | 0.0653% |
| 回声 · 挑眉 | 10 + 3 | 0.5710 | 0.9242 | 0.2694% |

复跑用离线合集里的 `projects`，在 Studio 源码目录运行 `python -B -X utf8 verify_batch_films.py 路径/projects 新目录`，硬件另用新目录加 `--hardware`。结果保留浏览器报告的实际适配器。旧作品若缺修睫版或哈希不同会拒跑。此处仅比较画面，帧率见上方单独的持续测量。

`python -B -X utf8 -m unittest test_batch_gradient test_batch_strokes` 独立检查镜像、斜切、停色透明度、倒序色标、起止重合、实色描边、隐藏启动与主动隐藏。渐变的 48 张预制和即时图集对照一致。实时绘制遵循 [SVG 渐变](https://www.w3.org/TR/SVG2/pservers.html#LinearGradientElement)及[对象包围盒的坐标系](https://www.w3.org/TR/SVG2/coords.html#ObjectBoundingBox)，对非正方形包围盒按色带法向反推 [Canvas 渐变端点](https://html.spec.whatwg.org/multipage/canvas.html#dom-context-2d-createlineargradient-dev)。矩形内切片只用于不会随远处轮廓变色的材质。
