# 按材料位置修改权重和接缝

先确定哪一片材料在什么姿态下偏离画稿，再选择笔触或接缝。AI 只需局部图、目标名和少量关键时刻。下例使用仓库内的三层袖片和分片百褶裙，不需要第三方 SDK。

手里只有变形后的画面时，可先[按画面位置查询权重和局部锁](ai-weight-pick.md)，对同一材料点跨时刻复查。

## 在极限屈肘时试刷

从仓库的 `studio` 目录运行。第一行创建独立练习工程，文件已存在时会停止。

```powershell
node --input-type=module -e "import {elbowFixture} from './test_elbow_fixture.mjs';import {writeFileSync} from 'node:fs';writeFileSync('sleeve.json',JSON.stringify(elbowFixture()),{flag:'wx'})"
node cli.mjs ai help weights
'{"weights":{"stroke":{"id":"sleeve","bone":"upper","path":[[72,-19],[72,15]],"radius":27,"weight":1,"also":["lining","trim"]}}}' | node cli.mjs ai sleeve.json do - --brief
```

这笔力度刻意偏大。三层袖片一起弯至 ±120°，原笔在 91 个时刻累计 648 次三角形翻面，最受限的是 2 秒时 `woven` 的第 16 号面。按原笔实际权重变化的约 5.36% 试刷后，75 个点发生变化，复测翻面为 0。这个比例很小，先判断效果是否够明显，再决定保留还是改笔迹。增加 `"strict":true` 到 `weights` 可拒绝自动降幅。

- `id` 可用蒙皮名或唯一 SVG 部件名。省略 `at` 时，`path` 为该部件静止状态的局部材料坐标，点与点之间连续取样。`also` 把同一笔转换到其他网格，支持变换不同的部件。原权重锁始终有效，`keepPins` 默认保护防翻固定点和接缝点。
- `mode` 可选 `set`、`add`、`subtract`、`smooth`、`prune`。`weight` 是目标值、增减量或清理阈值。平滑模式可略去它。`strength` 控制力度，`feather` 控制柔边，`pressures` 与笔迹逐点对应。`falloff` 为 `linear` 或 `constant`。
- `raw` 和 `verified` 对比关闭末端防翻时的原笔和推荐笔触，保留关节弧线、骨约束和 Glue。`edge` 是相对原边长的边向量变化峰值。`minimum` 是最小有向面积与静止面积之比。`before` 和 `after` 来自启用防翻的实际播放。`mean` 只统计变化点在目标骨上的平均权重。

## 连接两片衣料

[裙腰的逐步诊断](ai-waist.md) 展示查看局部图、识别裂缝、检查首次失败、修正和重新看图。若两片材料的静止外边已经重合，可先试最短请求。

```json
{"weights":{"seam":{"id":"waist","source":"bodice","target":"skirt","priority":0.6}}}
```

- 新接缝按共同轮廓配对。两边分段不同会补点并迁移动作。多段时可用 `seed:[x,y]` 指向来源材料的一个重合边点。已有接缝按 `id` 更新，保留配对和未指定的涂权。
- `priority` 越高，来源侧移动越少。`weight` 控制贴合，`minimum` 控制参数放松后的最低保留值。这三项可用单值或沿材料弧长插值的两端值。`strength` 控制总强度，`parameter` 接已有驱动。`maxGap` 限定最终最大间隙，故意留开的衣领可不设。
- `radius` 为接缝周围的材料影响半径，可用 `sourceRadius` 单设来源侧。新接缝在两项都未指定时先试零半径。出现新折叠时，依次试两侧各自平均段长的 1、2、4 倍。严格模式关闭自动扩大。显式半径不会被改写。
- 修改局部主导权时可以只涂来源侧。下例横扫前三个站点，保留其他部位。可改用 `field:"influence"` 涂周围材料，或用 `weight`、`minimum` 涂截点强度和保留值。

```json
{"weights":{"seam":{"id":"waist","brush":{"side":"source","field":"priority","path":[[-36,2],[-12,1]],"radius":7,"value":1}}}}
```

## 收尾检查

`weights` 可同时包含 `stroke` 和 `seam`，按此顺序在 `ops` 后执行。再加 `dynamics` 时复测最终合成层。整批通过后可一次撤销。默认检查全轴 30 fps，加入关键帧、图层循环与倒放映射的变形键、切换边界两侧。最多 513 个时刻，过密时用 `from`、`to` 选重点区间。修改会作用于整份绑定，区间只限定预检范围。结果仅覆盖样本。查看真实画面时应留意遮挡、侧对镜头的薄片和画面外部件。

[实测数据与成本](../roadmap-evidence/ai-weights.json) 包含短命令、原生等价操作和浏览器回放结果。制作参照 [Spine 权重](https://esotericsoftware.com/spine-weights) 和 [Cubism Glue](https://docs.live2d.com/en/cubism-editor-manual/glue/) 的编辑工作流。实际数据为 Studio 的可编辑权重、拓扑和接缝规则。
