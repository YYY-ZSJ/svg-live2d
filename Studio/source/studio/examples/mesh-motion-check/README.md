# 换网格前，先测动作中的偏移

要在[《接住一颗星》](../artist-star-catch/README.md)的上袖铺 4 × 6 的控制线，又要保留接星时的金线走向。最危险的姿态在反手扣住星核前后。

![2.59 秒局部对照，从左到右为原袖、替换分格、保留原边加密](compare-elbow.png)

左图是原袖。中图直接替换分格，上方两道金线弯折，袖片轮廓内缩。右图在同一组新分格上保留原边，金线恢复。三图均取自工作副本，原片未改。

## 先试，再保存

在仓库根目录用 PowerShell 7 运行。把上例生成的工程另存为 `catch.json`。已有同名输出时换个新名字。

```powershell
node studio/cli.mjs ai catch.json do '{"mesh":{"id":"upper","grid":[4,6],"preserveMotion":false,"maxError":0.01,"from":2.4,"to":2.8,"fps":60}}' --brief
node studio/cli.mjs ai catch.json do '{"mesh":{"id":"upper","grid":[4,6],"preserveMotion":false,"maxDrift":0.1,"from":2.4,"to":2.8,"fps":60}}' --out reject.json --brief
node studio/cli.mjs ai catch.json do '{"mesh":{"id":"upper","grid":[4,6],"maxDrift":0.1,"fps":60}}' --out fixed.json --brief
```

1. 首次试算只看接星的 0.4 秒。上袖从 58 点减到 43 点，旧点回采偏移和权重误差都是 0。双向胶合仍严密。动作检查却在 2.583333 秒发现上袖材料点 `[36,-26]` 偏移 4.606418 个画布单位。该点在网格外沿。独立跟踪上袖金线 `upper-braid` 的实际角点 `[39,-21]`，120 fps 下的峰值是 3.705585，约合 1536 方形成片的 16 像素。
2. 第二条故意把同一迁移限制在 0.1 个画布单位内。预期命令失败并指出 `mesh.maxDrift`、部件、时刻、材料点和原画布位置。整批不写入，保留原工程。
3. 第三条恢复默认的保形加密，按 60 fps 核验整条主轴。含关键时刻共 319 个样本，关联两片，上袖材料峰值小于 3 × 10⁻¹³。再分两段按 120 fps 检查，最大胶合间隙为 7.11 × 10⁻¹⁵ 以内，未发现翻折。新旧边相交后共有 265 点。改完稿后可按同一限差[回收多余的从属点](../mesh-simplify/README.md)，保留肩锁和胶合边。

## 读短回执

- `maxError` 限制旧顶点位移回采误差。仅给 `mesh.from`、`to` 或 `fps` 即可在 `mesh.motion` 查看同一材料位置随时间的画布偏移。另给 `mesh.maxDrift` 才会因偏移超限拒绝保存。没有这些新字段时沿用原来的开销和结果。
- `motion.parts` 含联动接缝等关联面。比较采用编辑器现有的网格交叠计算，检查两个网格边的交点及公共单元的角点。翻折保护生效后比较画布距离，`folds` 记录迁移后的累计翻面。若祖先网格发生非线性变形或侧向投影退化，当前计算无法保证画布限差。试算会给 `incomplete`，设限时会拒绝。
- 默认 30 fps，按选区时段、关键和切换时刻取样，最多 513 个时刻。超出时按错误提示分段核对。本检查只比较这一步网格迁移，后续笔刷、时间轴修改和渲染仍要用 `see` 复验。采样之间的连续时间、材质抗锯齿和外观不能由位移限差保证。

```powershell
node studio/cli.mjs ai fixed.json see '{"times":[2.47,2.59,2.78],"region":[19,148,154,144]}' --compare catch.json --sheet local.png --audit '{"fps":120}' --report audit.json --brief
node --test studio/test_ai_mesh_motion.mjs
```

## 接缝的独立透明对照

工作副本隐藏 `window` 和 `brass-frame`。2.59 秒时以 `--view 40 180 96 96 --width 768 --supersample 2` 输出透明 PNG，沿接缝中间 75% 的两侧各取 1.25 像素。原稿的 780 个样本全部不透明，另隐藏 `seam-facing` 后有 269 个变为半透明。原稿细暗线来自边缘抗锯齿时的分层混色，底衬仍需保留。

[独立对照 SVG](overlay.svg) 在 Chrome 软件栅格、原尺寸、设备比例 1 下，从上到下各取中线像素。两片恰好相接时 Alpha 为 192，加深色底衬后 Alpha 为 255，但仍有色差。把两个 55% 透明的片直接重叠，Alpha 从 140 升到 203。先重叠再给整组透明度，以及单个连续形状，Alpha 都是 140。各层覆盖率的解释见 [W3C 合成与混合](https://www.w3.org/TR/compositing-1/#simplealphacompositing)。不能把所有边缘暗线都当成胶合错位，也不要统一加宽半透明拼片。

[本机证据](evidence.json) 中，原稿与保形版的 2.59 秒局部高采样 PNG 逐字节相同。三帧带背景局部校样差异为 0、0、0，透明底校样为 0、1、0 个像素。704 方形全画布上，迁移前后 10 个姿态中有 4 个截图哈希不同。迁移版编辑器与播放器 10 帧完全一致，已实测离线下载、重开、撤销及重做。

三次试算与保存用 `verify_cli_cost.py --tokens` 实测，含一次预期拒绝。输入 523 字节、182 个词元，输出 974 字节、344 个词元，分词器为 `o200k_base`。探索、独立测量、浏览器操作和读图另计。证据按 `inspect`、`guard`、`sample`、`proof` 区分初查、透明副本返修、成片工程复验和三条短命令重放。
