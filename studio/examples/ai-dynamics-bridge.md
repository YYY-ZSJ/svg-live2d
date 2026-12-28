# 跳过活动中节，局部烘焙反折长穗

「扣住折节和长穗的动作，中间的绶带仍要吃原来的风力。只有最后一段需要返修，保留原事件和前后的动作。」

[原生试件](bridged-tassel.mjs)从[绶带扣](ai-latch.svgrig.json)继续。根骨非均匀缩放、横向镜像并剪切 12°。折节 `fold` 经过限角，反折节 `end` 再次镜像，缩放为 −0.74 和 1.65，剪切 −17°。三节各有骨物理。长穗 `tag` 的圆坠位于局部坐标 [0,93]，只量横向骨端会错过圆坠的偏差。

## 短指令

在源码仓库根目录用 PowerShell 7 运行，使用新文件名。只试算时省略 `--out`。

```powershell
node --input-type=module -e "import {tassel} from './studio/examples/bridged-tassel.mjs';import {writeFileSync} from 'node:fs';writeFileSync('base.json',JSON.stringify(tassel()),{flag:'wx'})"
node studio/cli.mjs ai base.json do '{"dynamics":{"bones":["fold","tag"],"bake":{"id":"catch","space":"local","from":0.49,"to":0.95,"tolerance":0.04,"layer":true}}}' --out take.json --brief
```

片段只给选中的两节写局部键。读 `dynamics.bake.followers` 可见还核对一节活动骨。误差试算会把这节骨头的原有局部姿态接在候选父姿态上，按原来的继承方式重新求世界矩阵。实时层继续驱动它。

以下刻意在片段第 0.14 秒插入错位的局部姿态，对应主轴 0.63 秒。局部重烘用主轴时间。重开后撤销一次可恢复这处手改。

```powershell
node studio/cli.mjs ai take.json do '{"ops":[{"op":"property-key","clip":"catch","id":"final-tag","time":0.14,"value":[31,10,12,1,1,0]}]}' --out edit.json --brief
node studio/cli.mjs ai edit.json do '{"dynamics":{"bones":["fold","tag"],"bake":{"id":"catch","refresh":true,"from":0.51,"to":0.82,"tolerance":0.04}}}' --out fixed.json --brief
node studio/cli.mjs pack fixed.json tassel.html editor
node studio/cli.mjs pack fixed.json play.html player
```

## 独立复验

参考 [Spine 物理约束说明](https://esotericsoftware.com/spine-physics-constraints)，这里按解算后的世界姿态验收，并保留 Studio 原有约束顺序和物理步进。没有读取或写入外部骨骼格式。

| 验收 | 局部空间 | 世界空间 |
| --- | ---: | ---: |
| 首次挂层写入的键数 | 14 + 14 | 15 + 19 |
| 1,204 次独立回放最大偏差 | 0.0235963 | 0.0274521 |
| 手改后局部重烘，1,210 次倒序回看区间内峰差 | 0.0182022 | 0.0278198 |
| 重烘区间外峰差 | 1.28×10⁻¹³ 以内 | 1.14×10⁻¹³ 以内 |

- 原先中间骨没有参与局部减键试算。直接录制时两条轨各留 12 键，0.525 秒圆坠的偏差达 0.06644，AI 的最终回放检查会拒绝这份结果。现在按原容差 0.04 一次通过，`end` 仍没有最终姿态轨。另在 8 种继承方式上各倒序检查 1,204 次，最大偏差 0.029987 以内。
- 上面的短指令在 0.63 秒产生约 15.5833 单位的手改偏移。重新挂载并核对圆坠的 1,069 次采样中，返修区间内峰差降至 0.018203 以内。原始的 `hit` 事件仍在 0.5005 秒。
- 离线重开 `tassel.html`，在 0.63 秒撤销一次，圆坠回到手改位置。重做后圆心回到返修位置。下载的工程新增了记录播放头与选区的 `workspace`，其余字段含历史均与 `fixed.json` 一致。在浏览器中将圆心换算回 SVG 坐标，编辑页与播放页 14 个姿态的最大差值低于 2×10⁻¹³。
- 本例比较骨根、两条轴端、未选骨的实时物理状态和切点的相邻双精度时刻。结果仅覆盖这些采样。若自行提供录制数据，局部减键还需要中间骨的世界矩阵。缺失时先按回执检查该帧。世界空间不需要中间骨矩阵。
- 按 `o200k_base` 统计紧凑 JSON 请求与 `--brief` 回执，首次保存 46 入 163 出，手改 39 入 21 出，局部刷新 42 入 229 出。不计命令外壳、换行、生成试件及图像。

在源码仓库运行[三帧继承对照](../test_pose_bake_bridge.mjs)与[独立 SDK 回放](../test_ai_dynamics_follow.mjs)。

```powershell
node --test --test-concurrency=1 studio/test_pose_bake_bridge.mjs studio/test_ai_dynamics_follow.mjs
```
