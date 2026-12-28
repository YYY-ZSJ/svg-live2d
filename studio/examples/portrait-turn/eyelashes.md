# 《纸蝶》从第 406 帧找回睫线

首片的蝶尾已经贴住耳扣，但少女重新睁眼时只剩很细的一道黑线。按 60 帧/秒取第 398–412 帧。先查原睫是否压薄或翻转，再查闭眼线能否连续接上。整批改动应能撤销，脸形和纸蝶的轨迹保持原样。

## 复跑

在仓库根运行。使用两个新目录。命令只读取示例和本地工程。已经安装 tiktoken 且缓存了 o200k_base 时，可给两个脚本加 `--tokens`。

~~~powershell
python -B -X utf8 studio/examples/portrait-turn/replay.py --out .out/lash-source --build-only
python -B -X utf8 studio/examples/portrait-turn/check_lashes.py .out/lash-source --out .out/lash-proof
~~~

打开第二个目录的 `handoff.png`。上排是原片，下排是修订稿，第 3 列是第 406 帧。`before.json` 记首片，`gap.json` 记故意遗漏闭睫的一次失败，`after.json` 记最终写入的草案。两次重开与一次撤销、重做由脚本比对工程内容。原稿不被覆盖。

## 定位

~~~powershell
node studio/cli.mjs ai help --find "闭眼断线+轮廓补间+成组新建"
node studio/cli.mjs ai .out/lash-proof/before.json issues '{"code":"lid-thin","id":"upperL","at":"peak"}'
node studio/cli.mjs ai .out/lash-proof/after.json issues '{"kind":"watch","id":"upperL","at":"peak"}'
~~~

`--audit` 的 `frames:[398,412]` 和 `fps:60` 使用整片的帧号，含两端。用 `[406,406]` 只取一帧。关键点与离散切换的边界仍会加在检查范围内。以秒指定 `from` 和 `to` 时，采样从起点开始。例如 6.64 秒对应第 398.4 帧，额外的帧间姿态有可能比导出帧更薄，需分别记录。

~~~json
{"frames":[398,412],"fps":60,"watch":{"ids":["upperL","upperR"],"pixels":[960,960],"lid":{"minScale":0.3,"visible":6,"backup":["shutL","shutR"]}}}
~~~

倍率取原生眼窗的局部纵向变换，不会把镜像父层当作翻转。去掉一条线和两条线各复画一次。两条完全重合时，单独去掉一条可能什么也看不出，合计覆盖按一起去掉时的实际差值计算。`visible` 是当前审片尺寸下的贡献像素门槛，改变采样尺寸应重定门槛。

| 结果 | 复查重点 |
| --- | --- |
| `lid-thin` | 原睫仍可见，倍率低于下限且没有足够的替代贡献 |
| `lid-flip` | 原睫仍可见且纵向翻转，即便已有替代绘片也报告 |
| `lid-gap` | 指定接替绘片后，合计可见贡献仍低于门槛 |
| `unverified` | 未指定接替绘片，原睫未达到可见门槛。需要查看相邻姿态或另设 minPixels |

这里不推断接替绘片的语义或对应眼睛。先看原画，按左右眼逐对指定。单独查前景遮挡用 [watch.front](../ai-visible.md)。外部校样页不能按原生绘片 ID 做去层复画。

## 只写轮廓和接力时刻

`paint[].morph` 由同段序的两条局部 SVG 路径生成普通 `outline.set`。起点取当前原画。`to` 可填目标路径 d 或 `{"id":"目标路径"}`，只用它的局部 d。先对齐起点、方向和控制柄，封闭路径也不会自动找对应点。左右镜像使用同一份局部坐标。段型不符、圆弧半径或标志改变、有旧绑定时均拒绝整批写入。

~~~json
{"revision":2,"paint":[{"ids":["lashL","lashR"],"morph":{"parameter":"blink","to":"M0 0Q10 4 20 0","at":[0.25,0.5,0.75,1],"ease":"upperLid","digits":4}}]}
~~~

这是简化示意。[实际配方生成器](lashes.py)先把原有闭睫路径改成与新目标对应的静止轮廓，再按眼窗开合曲线取六个位置。`at` 也可只写一个终点。默认线性，`upperLid` 和 `lowerLid` 复用眼窗进度。中间位置由普通轮廓关键形插值。初建成组淡出用 `forms[].targets`，已有绑定按 `ids` 局部修改。对已绑定轮廓继续手修用 `paint[].points.key`。

转头、俯仰、发梢要在不同图层共用一组画布位移时，用 [contours.mjs](contours.mjs) 中的 `outlineFields`。可信本地作者脚本可以运行 `node <bind.mjs的路径> --preview` 和 `--direct`，工作目录须有本例的 dusk.svg。新建单向参数时应先把参数写入传给函数的模型，未声明的参数按双向区间计算。保存的数据只含原生命令，播放器不会执行作者脚本。

## 2026-12-28 实测

- 首片整段 529 刻有 34 次过薄、8 次翻转。修订稿为 0。两眼合计贡献的最低值分别为 544 和 384 像素。局部 15 帧中，故意取消接替时发现 16 项断线，`--apply` 被拦截。补回后通过。
- 新旧配方对照以 Chrome 159 离线软件绘制，画幅 1600 × 1600，60 帧/秒。逐张读回 528 个影片帧和终点，529 个姿态的像素完全相同。工程的写入顺序有变化，按 ID 对照各形状、位移和显隐值一致。
- 使用 o200k_base 分开计量，原睫线配方 9,039 字节、4,641 个词元，新配方 1,471 字节、673 个词元。转头及发梢等 125 条操作由作者脚本直接执行，工程与展开配方写入的版本逐字节一致。展开数据共 72,749 个词元。当前 bind.mjs 和 contours.mjs 共 2,582 个词元。
- [实测重放](check_lashes.py)含故意失败和两次历史操作，共 9 次调用，请求 1,844、回执 1,391 个词元。按 verify_cli_cost 的统一前缀、命令行参数、标准输入和回执计量。直接传路径不计文件内容，配方另列。复跑无需手动操作界面，首次绘制和定点仍需作者判断。未计图像、对话、工具实现与调试。
