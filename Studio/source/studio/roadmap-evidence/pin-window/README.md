# 在原稿上框选动作和指定支点

从旧的七组动作登记中依序复测 23 位作者。长边 640 取样，长边 1024 播放，每人 2 秒、24 fps，含首尾一共 49 帧。使用 `ca27032` 的独立 Studio 编辑器和播放器。该批次是历史样本的开发回归，没有新作者首测或真人计时。保留[原验证及失效案例](../../examples/review-study-evidence/README.md)。

| 用户提供的信息 | 同一绘片 | 动作通过 |
|---|---:|---:|
| 框和部位类别 | 18/23 | 0/23 |
| 再指一个可见点 | 21/21 | 1/21 |
| 框、类别和支点 | 18/23 | 18/23 |
| 框、类别、可见点和支点 | 21/21 | 21/21 |

只选框内面积最大的绘片是 16/23。按整片可见区域和框的交并比排序，前十二项包含 22/23。Mahua Sarkar 的目标发束在第 31 位，可以在原图上点选。Rdevries 和 Arousaland 未登记可见点，没有事后补点。

每路都创建可编辑单骨工程，沿用同一条 ±6° 动作。基准工程使用登记的绘片和完整轴。先使用矩形、类别和画面生成建议，再单独加入可见点或根坐标。指定支点只改根，保留拟合的骨端。刚性旋转时，同一支点和同一绘片即可给出同样的画面。本次指定两点的成功不代表系统能自动找出关节，也不检验骨长、网格权重或多层联动。自动估轴仍需修正。

下表给出局部区域内预乘颜色或 alpha 相差超过 8/255 的像素所占比例，取逐帧最大值。通过还要求整幅和局部每一帧均不超过 1%，中立姿态精确，首尾精确相接，正负极限与参照均有重叠的运动区域，满足原曲线与循环条件。JSON 的 `identical` 仅在输入完全相同时复用同一工程，合计比较 56 对不同输入和参照的工程，共 2,744 对画面。

| 原稿与逐帧记录 | 类别 | 最大面积命中 | 交并比名次 | 框选 | 点选 | 框选定根 | 点选定根 |
|---|---|---|---:|---:|---:|---:|---:|
| [kroofon](kroofon.json) | accessory | 是 | 1 | × 8.387% | × 8.387% | ✓ 0.000% | ✓ 0.000% |
| [wuhon](wuhon.json) | hair | 是 | 1 | × 2.221% | × 2.221% | ✓ 0.000% | ✓ 0.000% |
| [allorge](allorge.json) | accessory | 否 | 4 | × 15.350% | × 5.697% | × 14.620% | ✓ 0.000% |
| [bogdan](bogdan.json) | accessory | 是 | 1 | × 10.538% | × 10.538% | ✓ 0.000% | ✓ 0.000% |
| [niabot](niabot.json) | clothing | 是 | 1 | × 2.899% | × 2.899% | ✓ 0.000% | ✓ 0.000% |
| [seyer8](seyer8.json) | hair | 是 | 1 | × 4.527% | × 4.527% | ✓ 0.000% | ✓ 0.000% |
| [stilg4r](stilg4r.json) | accessory | 是 | 1 | × 4.134% | × 4.134% | ✓ 0.000% | ✓ 0.000% |
| [arousaland](arousaland.json) | accessory | 是 | 1 | × 5.195% | 未登记 | ✓ 0.000% | 未登记 |
| [rdevries](rdevries.json) | accessory | 是 | 1 | × 3.830% | 未登记 | ✓ 0.000% | 未登记 |
| [doodleguy](doodleguy.json) | hair | 是 | 1 | × 7.608% | × 7.608% | ✓ 0.000% | ✓ 0.000% |
| [spevi](spevi.json) | hair | 是 | 1 | × 7.487% | × 7.487% | ✓ 0.000% | ✓ 0.000% |
| [argumento](argumento.json) | accessory | 是 | 1 | × 1.768% | × 1.768% | ✓ 0.000% | ✓ 0.000% |
| [cirenovy](cirenovy.json) | accessory | 否 | 5 | × 2.404% | × 1.629% | × 4.355% | ✓ 0.000% |
| [lovelylovely22](lovelylovely22.json) | clothing | 是 | 1 | × 17.996% | × 17.996% | ✓ 0.000% | ✓ 0.000% |
| [mahua-sarkar](mahua-sarkar.json) | hair | 否 | 31 | × 1.392% | ✓ 0.731% | × 4.437% | ✓ 0.000% |
| [peileppe](peileppe.json) | clothing | 否 | 2 | × 13.448% | × 8.337% | × 13.330% | ✓ 0.000% |
| [anarres](anarres.json) | clothing | 是 | 1 | × 3.174% | × 3.174% | ✓ 0.000% | ✓ 0.000% |
| [barnheartowl](barnheartowl.json) | accessory | 否 | 12 | × 7.758% | × 3.372% | × 7.484% | ✓ 0.000% |
| [frankes](frankes.json) | accessory | 是 | 1 | × 23.110% | × 23.110% | ✓ 0.000% | ✓ 0.000% |
| [mairin](mairin.json) | hair | 否 | 1 | × 3.070% | × 3.070% | ✓ 0.000% | ✓ 0.000% |
| [olku](olku.json) | hair | 是 | 1 | × 22.399% | × 22.399% | ✓ 0.000% | ✓ 0.000% |
| [hotta](hotta.json) | accessory | 否 | 1 | × 1.642% | × 1.642% | ✓ 0.000% | ✓ 0.000% |
| [salvor](salvor.json) | clothing | 是 | 1 | × 17.319% | × 17.319% | ✓ 0.000% | ✓ 0.000% |

[操作说明](../../structure.md#框选动作和点定支点) · [复测程序](../../verify_pin_suggestions.py) · [帧评分](../../score_review_motion.py)

在 `studio` 目录运行，输出选择新目录。可在末尾加 `--authors allorge niabot` 复查个例。原始 SVG 按二进制摘要校验，登记 JSON 按 LF 校验。

```powershell
python -B -X utf8 verify_pin_suggestions.py ../.out/pin-suggestions-replay
```
