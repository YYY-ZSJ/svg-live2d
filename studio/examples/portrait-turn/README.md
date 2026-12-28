# 纸蝶

> 蓝耳少女发现一只金色纸蝶。她侧过脸追它，见它垂下翅膀，低头轻轻吹了一口气。纸蝶飞回来，落在她耳饰的金扣上。她愣了一下，笑了。

8.8 秒无声短片。原画由 AI 选取、检查分件、判断遮挡与转心，再按分镜试摆和返修。两只眼睛的原始结构不同，虹膜和反光按画面左右分别重组。没有套用现成角色绑定或导入第三方运行库。

## 离线复跑

在仓库根目录运行，输出使用新目录。需要 Studio 使用的 Python、Node、Playwright 和本机 Chrome。静态构建加 `--build-only` 可先生成工程、核对撤销与重做，暂不运行浏览器校样。导片另需 FFmpeg。

```powershell
python -B -X utf8 studio/examples/portrait-turn/replay.py --out .out/paper
node studio/cli.mjs export-media .out/paper/paper.svgrig.json .out/paper/paper.mp4 --width 1600 --height 1600 --fps 60 --supersample 2 --rasterizer display --frame-cache .out/paper/frames
```

打开 `studio.html` 可以编辑，`player.html` 可以独立播放。下一轮改动从 `paper.svgrig.json` 开始。脚本保留 `first.svgrig.json` 首稿、`second.svgrig.json` 接触返修、`air.svgrig.json` 换稿和 `performance.svgrig.json` 首片。看 `storyboard.png` 的八个姿态，对照 `before.png` 和 `landing.png` 中的蝶尾，再看 `breath.png` 的吹气局部。用 `eyes-before.png` 和 `eyes.png` 对照第 400–407 帧的睫线。时间从第 0 帧起算。详细复验在 `proof.json`。

| 时间 | 表演与复核重点 | 可调参数 |
|---|---|---|
| 0–1.5 秒 | 纸蝶从左下升起。先移眼再转头，近眼保持宽度，远眼收窄。 | `gazeX`、`gazeY`、`yaw` |
| 1.5–3.3 秒 | 纸蝶掠过月牙。少女抬头追视，额发落后于转向。 | `pitch`、`lean`、`sway` |
| 3.3–4.6 秒 | 一侧眉梢先抬，纸蝶下坠，她蹙眉吸气。 | `ask`、`brow`、`breathing` |
| 4.6–5.4 秒 | 合眼，双唇收圆，气流掠过发梢，纸翼张开。 | `blink`、`open`、`round`、`breeze`、`fold` |
| 5.4–6.67 秒 | 纸蝶盘旋折返，右侧耳饰受到轻碰。 | `earL`、`earR`、`glow` |
| 6.67–8.8 秒 | 蝶尾抵住金扣。她偏头停顿，闭眼笑，再慢慢睁开。 | `smile`、`blink`、`paper.x`、`paper.y` |

## 从失败定位返修

从第 406 帧开始的[眼睑局部复核与短配方](eyelashes.md)可以由检查结果定位过薄、翻转和断线。示例包含一次禁止写入的失败、同帧对照与历史重开。

1. [分层工作稿](dusk.svg)含叠放的不同唇形和睫线。查看中性表情用 `actor.svgrig.json`。[面部绑定](bind.mjs)采用原画眼白拟合眼窗。[轮廓脚本](contours.mjs)以同一透视关系处理发色、发线和投影。原稿颈部截边、眉毛在前额阴影上的旧切口、低头越界的下巴高光，都在转头极值中暴露，工作稿已补画。三分之四角度是由一张正面稿推画的透视近似。
2. [首稿动作](first.json)按 30 帧记拍，导出用 60 帧。无接触目标时常规审片通过，实际落脚后却在滑动。把 `stud` 局部点与 `paper` 骨根一起送检，旧稿峰值达 11.8365 个原画单位。[返修键](fix.json)按实测轨迹将 9 个位置时刻补至 45 个，同步修正闭眼时的双线。终稿在每秒 60 次加关键时刻的检查中，峰值低于 0.08 个原画单位。这个结论针对采样点。
3. [换稿](breeze.py)补入暮色衣料和短促气流。首次换稿遇到自动编号冲突。确认根元素、画幅和其余图层后只接纳 `native-svg-1`。重放会先校验原文件摘要，换图需要重新定点。
4. 首片第 406 帧的上睫被压得过细，显得只剩眼白。[睫线返修](lashes.py)使另绘的主睫与尖梢在眨眼量 0.16–0.47 之间接手，末段收起眼白和虹膜。先后试过四版，第一版和第三版仍有虹膜露在睫线上沿。最终版调整弧度与厚度，在同一眨眼轴上保留四组可调轮廓键。撤销最后一次编辑即可回到首片。

耳扣跟随位置已写成可编辑的骨骼键。若改头部或耳饰动作，应从第 400 帧开始重查接触。可只读上次报告定位最大间隙。

```powershell
node studio/cli.mjs ai .out/paper/before.json issues '{"id":"tail","at":"peak"}'
node studio/cli.mjs ai .out/paper/paper.svgrig.json see --audit '{"from":6.666666666666667,"to":8.8,"fps":60,"tolerance":0.12,"contacts":[{"id":"tail","a":{"target":"stud","point":[355,65]},"b":{"bone":"paper","point":[0,0]}}]}' --report .out/paper/check-again.json --brief
```

## 两次看片与成本

[实测记录](evidence.json)保留两版工程和影片摘要。两次都是单进程从零导出。按缓存写入次序比较 528 张无损画面，370 帧完全一致，另 158 帧的改动落在双眼一带。第 406 帧两块眼周区域的深色像素从 367 和 317 增至 1,603 和 1,391。这项辅助计数也包括眼珠，要结合连续帧看眼神。终片全部解码，静音、时钟和 18 个对照姿态通过。工程在本机离线重开，编辑器倒序跳转和播放器冷跳使用同一批五官、耳扣与纸蝶标记点。

| 过程 | CLI 次数 | 失败 | 请求词元 | 回执词元 |
|---|---:|---:|---:|---:|
| 陌生原稿到首片 | 109 | 7 | 3,558 | 12,527 |
| 看片后返修睫线并再次导出 | 16 | 2 | 1,265 | 848 |
| 已知配方静态重放 | 10 | 0 | 275 | 320 |
| 已知配方重放含校样 | 16 | 0 | 841 | 737 |

前两行合计 125 次。其中 65 次查帮助，约占 60% 的回执。九次失败涉及帮助字段或主题、框选计数、建模查询、参数尚未创建、自动编号冲突、校样一次超过八个时刻和 PowerShell 引号转义。另一位 AI 提醒可用审片接触点，复看首片时也指出了第 406 帧的睫线。无人手工拆图、调键或操作界面。

后两行各自独立，均不含视频渲染。用 `replay.py --tokens` 和本机 tiktoken 可复核重放。命令词元按 `o200k_base` 计入参数、标准输入和控制台回执。文件负载另计，实际试算和重试共 417,305 词元，固定流程的六份配方共 82,770 词元。仅展开转头与发梢等绑定就有 72,749 词元。制作所写七份脚本的留存版本共 12,113 词元。图像、选稿、对话、推理和零散终端操作未计入。首次定位复杂轮廓和睫线仍需查路径与眼窗接口，按所查片段估算的源码量列在 `sourceRequested`。

## 画稿与参考

原作是 DG-RA 于 2023 年 9 月 12 日发布的 [Portrait of Anime Manga Girl 2](https://openclipart.org/detail/344306/portrait-of-anime-manga-girl-2)。[图库说明](https://openclipart.org/share)采用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。[原始 SVG](https://openclipart.org/download/344306/anime-portrait02dg-raopenclipart.svg) 的 SHA-256 为 `e1cc45d56641aa8ee5846444cf3f31c6ecd29e14d90cff34733e71ad0f0866bb`。仓库收录改作静稿，保留角色造型，重组五官与发饰，另绘月夜、金扣、纸蝶、补面及表情。没有嵌入外部图像。

动作设计可对照 Live2D 官方的[脸部横纵运动](https://docs.live2d.com/en/cubism-editor-tutorials/xy/)与[表情制作](https://docs.live2d.com/en/cubism-editor-tutorials/expression/)。本例只使用 Studio 自有 SVG、轮廓关键形、眼窗、骨骼和时间轴。
