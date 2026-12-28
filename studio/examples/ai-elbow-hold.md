# 翻袖 · 藏金扣

「正向弯曲时露出金扣，反向藏到后面。肘窝里白色的缝线不要滑出主布。已有动画和其他层别动。」

[宽袖试件](elbow-hold.mjs)由本仓库自绘三片织物生成。主布、金线和银线分别有 80、240、320 面，前后摆动达到正负 120°。袖扣有独立的绘序切换。另两张网格保留原来的弧弯跨度 42，只改主布 `woven`。

## 在本地重现

在源码仓库根目录用 PowerShell 7 运行，输出文件请用新名字。第一步生成分层试件。

```powershell
node --input-type=module -e "import {elbowHold} from './studio/examples/elbow-hold.mjs';import {writeFileSync} from 'node:fs';writeFileSync('layered.json',JSON.stringify(elbowHold()),{flag:'wx'})"
node studio/cli.mjs ai layered.json do '{"weights":{"joint":{"id":"woven","span":24},"fps":60,"strict":true}}' --brief
```

第二条预期拒绝。181 个时刻中，没有三角面翻转，仍有 23 个时刻主布的不同位置落在同一画布区域。首次出现在 0.9 秒，面号 62 和 75，编号从 0 开始。若要保留这个故障试件用于对比，另存一份允许同片重叠的副本，再修回两侧装饰使用的跨度。

```powershell
node studio/cli.mjs ai layered.json do '{"weights":{"joint":{"id":"woven","span":24},"fps":60}}' --out tight.json --brief
node studio/cli.mjs ai tight.json do '{"weights":{"joint":{"id":"woven","span":42},"fps":60,"strict":true}}' --out fixed.json --brief
node studio/cli.mjs pack fixed.json elbow.html editor
```

在编辑器中对照 1 秒和 2 秒，撤销一次可以看见原先的缝线越过布边，重做恢复。0 秒、1.5 秒伸直时两稿相同。修复后的袖扣在 1 秒压在织物上，2 秒自然藏到后面。

## 判读与代价

- `joint.after.inverse` 仅在这张可见网格反算失败时出现。它列出失败次数、首个时刻与涉及的面号，`added` 统计新出现的时刻。旧稿的 `before.inverse.windows` 是原有异常的连续采样区间。`strict:true` 拒绝新增异常，允许在原有区间内分步修复。24 调到 28 时，失败次数从 23 降到 10，仍需再看。
- 同片自叠和不同衣片遮挡要分开检查。[Spine 的权重文档](https://vi.esotericsoftware.com/spine-weights#Triangle-order)也单独讨论同一个网格里三角片的绘序。这里检查每个采样姿态能否把一个位置唯一地对应回同片材料。不会替原画决定哪一层在前，不检查网格外的笔触，也不证明两个采样之间必定安全。
- 跨度 30 的主布已经没有同片相交，三层同一材料点仍最多错开 9.405 个画布单位。跨度 42 才把三层整片对准，按每个共同三角区域的交点复验，最大偏差小于 1.2×10⁻¹³。宽袖正反两帧、两次伸直的 900×540 软件浏览器截图，下载重开后差异均为 0 像素。
- 按 `o200k_base` 统计上述紧凑 JSON 请求和简报，三次各为 21 入 73 出、17 入 119 出、21 入 150 出，不计准备试件、换行、图像和浏览器检查。91 个时刻的 80 面普通袖片，一次改前改后几何预检中位数由 46.26 增至 61.07 毫秒。另取 484 面与 288 面相连的双袖，含关键时刻共 93 次，由 106.35 增至 132.37 毫秒。采用同一进程交错 7 组，机器非独占，仅作本地参考。

在源码仓库运行[几何](../test_ai_joint_inverse.mjs)和[浏览器](../test_ai_joint_inverse_browser.py)检查。浏览器沿用仓库的 Python 与 Playwright 环境。

```powershell
node --test studio/test_ai_joint_inverse.mjs
python -B -X utf8 studio/test_ai_joint_inverse_browser.py
```
