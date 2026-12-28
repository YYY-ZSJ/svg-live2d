# 心跳接力

> 角色跑着冲进镜头，急停，身体差点没站稳，手里的长物还在晃。它确认站稳，换手接稳，得意地朝观众一挥，再迈出画面。

小机器人低头确认鞋跟。接力杖晃了两回，两只钳子一起扣住它。翻腕，亮杖，朝看台眨一下眼，再跑出去。全片 10 秒，30 fps，无声。适合看动作的四处停帧是 1.70 秒冲刺、2.40 秒险些失衡、4.90 秒双手共握、6.90 秒挥手眨眼。

## 从原稿做出可编辑工程

原画为 Sirrob01 的 [Cartoon Robot](https://openclipart.org/detail/170101/cartoon-robot)，[Openclipart 以 CC0 1.0 发布](https://openclipart.org/share)。原画不随这份配方分发。首次制作由 AI 从六幅静止原画中挑选，独立决定归属、支点、表演和返修，没有人工指定图层或改稿。

在仓库根目录使用 PowerShell 7 和一个新目录。已有原稿可以直接放在 `relay-run/robot.svg`，跳过下载。组装脚本先核对原稿 SHA256。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$src = 'studio/examples/artist-run'
New-Item -ItemType Directory relay-run | Out-Null
Invoke-WebRequest -Uri 'https://openclipart.org/download/170101' -OutFile relay-run/robot.svg
python -B -X utf8 "$src/assemble.py" relay-run/robot.svg relay-run/心跳接力.svg
node studio/cli.mjs ai relay-run/心跳接力.svg do "$src/rig.json" --out relay-run/rigged.json --brief
node studio/cli.mjs ai relay-run/rigged.json do "$src/strides.json" --out relay-run/race.json --brief
node studio/cli.mjs ai relay-run/race.json do "$src/wink.json" --out relay-run/early.json --brief
node studio/cli.mjs ai relay-run/early.json do "$src/lift.json" --out relay-run/lifted.json --brief
node studio/cli.mjs ai relay-run/lifted.json do "$src/start.json" --out relay-run/relay.svgrig.json --html relay-run/edit.html --player relay-run/play.html --brief
```

- [组装](assemble.py)沿用原画全部 93 个矢量绘件，按原稿绘序拆出腕钳、伸缩臂、弹簧腿、靴、头眼和胸屏。另补内芯、合眼弧、瞳孔高光、笑弧，与[赛场和接力杖](stadium.svg)合成一张分层 SVG。
- [绑定](rig.json)使用 21 根骨、24 个刚性绘片、4 个单段伸缩 IK 和 2 个钉合约束。A 在画面左，B 在右。手先跟杖，再由腕点驱动伸缩臂。B 在第 141 帧接稳，A 在第 150 帧后放开，两个握位相隔 60 个画布单位。
- [短表](strides.json)按每根骨一行排版。先改首轮，再写急停、接棒等例外。Studio 展开五组重复节拍后让影子复用躯干的横坐标，并在完整轨道上做 PCHIP 插值。生成的每个键都能在工程里单独编辑。
- [单眼眨动](wink.json)只改四个键。`early.json` 保留第一版成片。后两次局部修正只抬高 B 脚。在 `edit.html` 连续撤销三次，依次还原镜外起步、离场抬脚和睁眼。重做三次后在 6.90 秒保存工程，复开可看到眨眼。

## 改一轮跑步

| 首轮帧号 | 重复到 | 适用骨 | 每轮横移 |
| --- | --- | --- | ---: |
| 0–15 | 第 48 帧前 | 躯干、A 脚、杖、双钳、天线 | 208 |
| 8–23 | 第 48 帧前 | B 脚 | 208 |
| 240–255 | 第 296 帧前 | 躯干、A 脚、杖、双钳、天线 | 188.8 |
| 248–263 | 第 296 帧前 | B 脚 | 188.8 |
| 0–9 | 含第 300 帧 | 胸屏心跳 | 0 |

`to` 不含右端点。横移只加在存在的 `x` 键上，离场新增的键用 `digits:1` 控制小数。着地的两个键重复同一坐标。天线只转角度。B 钳在离场段由约束决定位置，表里仍只写角度。

重叠时刻的手写数值优先，`null` 让相应通道继续按首轮补入。第 47 帧 B 脚保留横移，单改抬高与角度。第 110–160 帧的六次心跳低谷改成 0.45。第 288、292 帧 A 钳的 `x` 保留原生成器的小数尾数，省掉这两项会影响从第 280 帧开始的五处曲线柄。

可选用[首访的完整表生成器](acting.mjs)从相同装骨底稿重建，再用[逐字节比较](compare.mjs)确认新旧结果。若已改创作内容，比较器会指出差异所在的第一处属性键。

```powershell
node "$src/acting.mjs" relay-run/act.json
node studio/cli.mjs ai relay-run/rigged.json do relay-run/act.json --out relay-run/full.json --brief
node "$src/compare.mjs" relay-run/full.json relay-run/race.json
```

## 校样和反例

```powershell
$film = 'relay-run/relay.svgrig.json'
node studio/cli.mjs ai $film see '{"times":[1.7,2.4,4.9,6.9]}' --sheet relay-run/poses.png --audit '{"fps":30}' --report relay-run/audit.json --brief
python -B -X utf8 "$src/verify.py" relay-run/edit.html relay-run/play.html
node studio/cli.mjs ai $film do "$src/occlusion.json" --out relay-run/occluded.json --brief
node studio/cli.mjs ai relay-run/occluded.json see '{"times":[5.3,5.333333333333333],"region":[384,81,276,171]}' --compare $film --sheet relay-run/occlusion.png --brief
```

首稿 IK 正常，杖头却在第 159 和 160 帧先后盖住左右眼，翻腕也过于靠近鞋面。让杖头先从胸前横扫，到画面右侧才挑起。确认停步后把手稍抬再交棒，杖尾离开鞋面。[遮挡反例](occlusion.json)只把第 158–161 帧的旧杖姿按五位小数放进新版副本，保留新眼皮。上排是成片，下排是反例。查 `path4171`、`path4173` 和整杖组 `baton`，换稿后先核对自动分配的 ID。
详见[定位四帧遮眼](../ai-visible.md)。

[单窗验证](verify.py)使用项目已有的 Playwright 和 Chrome，断网读取真实 SVG 变换和求解后骨矩阵。0 至 10 秒含端点共 301 刻，18 段站脚中 395 次鞋底标记对照的漂移为 0，311 个持杖点与目标位置的距离小于 0.000129 个画布单位。撤销重做后下载的工程保留相同动作、历史和骨架，另记录工作区状态，修订号随三次撤销和三次重做共增加 6。上述测量限于指定标记和采样时刻，遮眼与穿插仍需看图。

## 站稳和抬脚分开检查

站立时脚底标记在 y=447。取第 120 帧两靴圆角外描边最低点为基准，A 为 448.6367，B 为 448.6467。每只靴按原路径弧长取 4,096 点，再沿下方向补描边半径。120 Hz 检查包含镜头外的起步姿态，限差为 0.05 个画布单位。

第 238 帧的 B 鞋尖比基准低 0.1562，第 238.25 帧达 0.2105。用 [lift.json](lift.json) 单改第 240 帧 `footB.y` 从 429 到 427.5。另有第 0 帧起步时的趾尖在镜外低 2.1221，用 [start.json](start.json) 将首帧从 431 改到 428。两次局部调整沿用原曲线，若把这些值提前填进整表重新插值，第 236 和 240 帧的曲线柄会变。修后两靴 1,201 个采样时刻均在支撑面上或其上方。

用 [support.json](support.json) 可按同一组原画点快速复查，详见[地面与分段站脚](../ai-support.md)。换靴子或大幅改倾角时需要重新选点。

## 独立播放器逐帧对照

在上面的仓库目录运行。脚本离线打包两种播放路径，使用本机 Chrome 的 SwiftShader 做画质对照。输出目录需要是新路径。

```powershell
python -B -X utf8 "$src/webgl.py" $film relay-run/play-check
```

打开生成的 `release.html`，网址末尾加 `?render=webgl` 可看 WebGL 2。早版会在弹簧腿 `springB` 回退。SVG 的[几何包围盒](https://www.w3.org/TR/SVG2/coords.html#BoundingBoxes)漏算了宽 34 的圆端，12 个单位的预留不足以放下 17 的半径。现在普通描边碰边后按子件变换、方端和[斜接上限](https://www.w3.org/TR/SVG2/painting.html#StrokeMiterlimitProperty)扩大采样一次。滤镜碰边、非缩放描边碰边或加宽后仍不安全时仍回到 SVG。

本机以 960 × 540 比对 300 个完整画面，时间、21 根骨、姿态和约束结果相同。预乘 RGBA 的最大单帧平均绝对误差是第 195 帧的 0.7422，满量程 255。任一通道差值大于 48 的像素最多为第 218 帧的 158 个，占 0.0305%。第 181 帧胸屏细线有一个通道差值达 140。可看 `mae`、`strong`、`peak` 三组 PNG 核对。这项实测不衡量硬件帧率。

同一脚本用 SDK 在 1280 × 720 画面上摆四个独立时钟，起点取第 51、72、147、238.25 帧。推进七次逐个核对时间和姿态，实测每次一次绘制，最坏单帧平均绝对误差 0.813。`frames.json` 和 `summary.json` 保存每帧指标与四组时钟。

## 输出母版

若只要新版，可跳过第一条导出命令。两版使用同一缓存目录时，Studio 会逐刻核对画面后复用无损帧。

```powershell
node studio/cli.mjs export-media relay-run/early.json relay-run/early.mp4 --width 1920 --height 1080 --fps 30 --supersample 2 --rasterizer display --frame-cache relay-run/frames
node studio/cli.mjs export-media $film relay-run/with-silence.mp4 --width 1920 --height 1080 --fps 30 --supersample 2 --rasterizer display --frame-cache relay-run/frames
ffmpeg -v error -n -i relay-run/with-silence.mp4 -map 0:v:0 -an -c:v copy -movflags +faststart relay-run/relay.mp4
```

Studio 添加了空白混音轨。最后一行只保留视频流，前后 H.264 数据哈希相同。实测完整解码 300 帧。[首访和回编证据](evidence.json)记录当次版本的哈希、用量和边界。 本机新版命中 289 张，重画 11 张。两版 293 张母版 PNG 逐字节一致，仅第 237–243 帧的鞋和弹簧腿像素改变。另 4 帧位于镜外，SVG 变化而 PNG 一致。

## 首访与重建的分账

| 范围 | Studio CLI 次数 | 命令 | 另传请求文件 | 回执 | 合计 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 首访、试错、改稿、两次导出 | 53 | 2,151 | 37,412 | 7,711 | 47,274 |
| 原展开表重建到离线页 | 3 | 94 | 5,749 | 97 | 5,940 |
| 短表重建到第一版成片工程 | 3 | 108 | 4,327 | 97 | 4,532 |
| 短表含两次抬脚修订和新版离线页 | 5 | 195 | 4,391 | 151 | 4,737 |

后三行是独立重建或其阶段小计，不能相加。实际工作目录和文件名影响命令长度。五组节拍将 663 行直接采样缩至 439 行，动作表从 4,736 降到 3,314 个词元，含排版。短表与原表建出的工程逐字节一致。两次修订后也与原表再打同样补丁的工程逐字节一致。

按 `o200k_base` 逐次统计实际命令、另传 JSON 和返回 JSON。首次包含两次错误查询，`see` 没有 `width` 参数，一张图最多查 8 刻。首访的请求文件中，32,610 个词元来自脚本展开并反复提交的动作表，已知配方展开一次为 4,736。单独修改最后一次眨眼的命令、文件和回执为 41、47、27。

脚本及新增画稿另计。组装脚本定稿 1,079、动作表脚本 2,695、赛场与杖的 SVG 3,482、验证脚本 881 个词元。各次草稿另见证据中的 `sourceScripts`。网页、读图、原稿、文档、工具包装、对话和模型内部用量均未算进表中。历史反例的独立复建与后续审片实验也单列。这些数字描述可观察的数据传输量。
