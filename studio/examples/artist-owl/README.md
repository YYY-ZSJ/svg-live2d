# 借一页月光

> 萤火从书缝里钻出来。小鸮吓得举书遮脸，偷看两次，才肯放下书。等它落在喙尖，小鸮闭眼想了想，点头送它回夜空。双翼始终托住书，爪子扣在原来的枝上。

## 重开与导片

在仓库根目录运行，输出用新目录。沿用 [Studio 环境](../../AI制作.md)，包含 Python 3.11+、Node、Playwright 和本地 Chrome。重放不联网，导片另需 FFmpeg。

```powershell
python -B -X utf8 studio/examples/artist-owl/replay.py --out .out/owl
node studio/cli.mjs export-media .out/owl/moon.svgrig.json .out/owl/moon.mp4 --width 1080 --height 1440 --fps 30 --supersample 2 --frame-cache .out/owl/frames
```

第一行建出可编辑的 `moon.svgrig.json`、编辑页 `studio.html` 和独立播放器 `player.html`，再重开检查接触与撤销重做。先看 `storyboard.png` 的两次偷看，再看 `flight.png` 里的飞行修订和 `landing.png` 的双足落点。第二行生成 8 秒影片，含静音 AAC 轨。

## 原画与四批操作

原稿是 tadmac 于 2018 年上传的 [The owl is reading a book](https://openclipart.org/detail/293356/the-owl-is-reading-a-book)。平台说明采用 [CC0 1.0](https://openclipart.org/share)。[原始 SVG](https://openclipart.org/download/293356) 的摘要见[实测记录](evidence.json)。AI 自选这张稿，先看原图，再按遮挡关系拆组。作者把脚爪和书放在同一组，整组抬书会把脚也抬走。随例提供的 [night2.svg](night2.svg) 已分开两者，沿用 89 个路径、圆和椭圆中的 86 个几何，另绘眼睑、遮挡补面、书饰、月夜与萤火。重放从这张改作静稿开始。

1. [首稿](first.json) 建 19 根骨、24 个绑定件和四条眼睑参数。原始手写拍点通过 [PCHIP 内点斜率](https://docs.scipy.org/doc/scipy/reference/generated/scipy.interpolate.PchipInterpolator.html) 生成贝塞尔曲线，端点和换向处停稳。只想改节奏可看[节拍短写](beats.md)。
2. [眼神](gaze-shared.json) 在 16 个时刻改 62 个局部键。近看时双眼内收，抬头时共同追光。与逐轨时间表相比，配方从 486 降到 267 Token，保存工程和校样相同。
3. [飞行](arc.json) 修正首稿遮住右眼的问题。萤火沿脸颊外侧靠近，第 144–167 帧停在喙上，再从两眼中间上升，留下视线变化。
4. [余光](resolve2.json) 在月牙里点亮星光，让眼中高光跟着回应。首稿预检超过 129 个关键时刻，只做了抽查。终稿另查全程 617 个时刻的握书与脚爪、停栖 108 个时刻的双足，最大偏差分别为 0.000139 和 0.000002 个 SVG 单位以内。

## 首访成本和失败

首访的 67 次 Studio 命令含 37 次帮助和 6 次失败。`o200k_base` 实测命令参数 3,069、回执 7,699 Token，另有 9 份配方文件共 29,581 Token，其中首稿展开了 1,093 键。15 份本地组画、拍点、计量和验证脚本的最终源码合计 14,888 Token。数据分别统计，不含对话、网页、读图和文档。另一次最小重放用了 9 条命令。没有人工改画或代打键。开发中的另一位 AI 补充了骨轨短写与帮助。

6 次失败分别是组画脚本传参有误导致文件未生成、骨轨短帮助尚未接通、脸和嵌套瞳孔重复绑定、工具更新时两次模块载入失败、用 `snap` 新增了不存在的时刻。另有一次试算虽成功，给书的 `y` 写 0 却把书移出了画面。先核实局部初值，移动距离用 `dy`。首访遇到混合增改时改用秒数。数字 `snap` 只允许改已有键。现在还可以[用帧号合并增改](beats.md)并复验两版时序。
