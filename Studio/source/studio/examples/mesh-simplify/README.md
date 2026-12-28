# 回收保形加密留下的细分点

上一步[保形换网格](../mesh-motion-check/README.md)保住了《接住一颗星》的袖口金线，也把上袖加密到了 265 点。改稿结束后，可以收回多余的从属点，保住锁点、固定点、双向胶合和手修区域。

## 先试算，再存一份

在源码仓库根目录用 PowerShell 7 运行。将上一步的 `fixed.json` 复制为 `dense.json`。第一行可选，只看短回执。第二行通过检查后保存，整笔可撤销。

```powershell
node studio/cli.mjs ai dense.json do '{"mesh":{"id":"upper","simplify":true,"maxDrift":0.1,"fps":60}}' --brief
node studio/cli.mjs ai dense.json do '{"mesh":{"id":"upper","simplify":true,"maxDrift":0.1,"fps":60}}' --out reduced.svgrig.json --brief
```

本例从 **265 点、484 面降到 62 点、84 面**。回执 `mesh.retained` 为 12，表示胶合边的 8 个点和肩部新增的 4 个锁点仍跟随原面插值。比换格前的 58 点多留 4 点，保住了新增的肩锁。直接按原来的 9 × 4 格替换也能得到 62 点，但这 12 条从属关系都会丢失。

上袖数据从 34,170 字节减到 3,680 字节。保留撤销历史的完整工程从 229,894 字节增至 237,855 字节。

- `maxDrift` 必填，单位是作品画布距离。默认按 30 fps 检查整条主轴，还包括关键时刻和切换附近的采样。按交付帧率指定 `fps`。超过 513 个时刻时，用同一份密稿逐段指定 `from` 和 `to`，确认每段都通过再保存。单次回执只保证本次采样的时刻。
- `mesh.keep` 接受减点前的顶点编号。它保留相邻原始三角面内的分面和从属链，以免改变修笔附近的对角线。回执 `mesh.kept` 最多列六对旧、新编号。再次操作前以新工程的编号为准。
- 仅收回能够还原原始三角面和绘序的从属细分。无从属记录、释放后无法重建的分面、没有可删点、重叠或覆盖不全、无法核验的投影和非线性父层都会被拒绝。防翻后仍有面积不足或翻折也会拒绝。不能与 `grid`、`extend`、`maxError` 或 `preserveMotion` 混用。

## 两处容易漏查的返修

在没有同名文件的目录中准备以下两个合成试件。它们分别隔离备用修形和防翻求解，供数值回归。下面命令假定当前目录仍是仓库根目录。

```powershell
node --input-type=module -e "import {standby,guarded} from './studio/test_mesh_simplify_fixture.mjs'; import {writeFileSync} from 'node:fs'; for(const [name,make] of [['variant',standby],['guard2-0',guarded]])writeFileSync(name+'.json',JSON.stringify(make().model),{flag:'wx'})"
node studio/cli.mjs ai variant.json do '{"mesh":{"id":"woven","simplify":true,"maxDrift":0.1,"fps":24}}' --out refused.json --brief
node studio/cli.mjs ai variant.json do '{"mesh":{"id":"woven","simplify":true,"maxDrift":0.1,"fps":24,"keep":[16]}}' --out protected.svgrig.json --brief
node studio/cli.mjs ai guard2-0.json do '{"mesh":{"id":"woven","simplify":true,"maxDrift":0.05,"fps":8}}' --out refused-guard.json --brief
node studio/cli.mjs ai guard2-0.json do '{"mesh":{"id":"woven","simplify":true,"maxDrift":0.05,"fps":8,"keep":[4]}}' --out safe.svgrig.json --brief
node --test studio/test_ai_mesh_simplify.mjs
```

1. **未播放的备用片段**。第一份试件在 `fold / bend-fabric` 第 1 秒为顶点 16 另存了修形。首试定位到该键，拒绝写出 `refused.json`。按提示保留顶点 16 周围的分面后，129 点减到 28 点。重新打开，解除该点从属并播放备用片段，61 个时刻的最大偏移小于 3 × 10⁻¹³。与没有那一笔的对照稿相差 1.97 个画布单位。
2. **防翻改变动作**。第二份试件的前 0.7 秒能通过。整段检查到 1.5 秒时，材料点 `[10,0]` 偏移 0.1701483，超过 0.05，拒绝写出 `refused-guard.json`。按提示保留顶点 4，6 点减到 5 点，同一限差通过。

同一试件换成焦距 258、俯仰 −21° 的斜面视角后，第 1.5 秒的画布偏移变成 0.1716419。把限差设为 0.171，正视通过，斜视拒写。保护顶点 4 后斜视也能通过。祖先表面或骨投影压成一条线时，回执会指出退化时刻。可逆镜像仍可核验，其他部件单独压平也不影响上袖。测试还会检查关键形里 2 × 10⁻⁸ 的独立修改，即使放宽动作限差也不会丢弃这一笔。

## 验收范围

原稿、前袖、肩部 9 个锁点、5 个固定点及 13 对胶合点均保留。按 120 fps 分两段复核，最大偏移约 1.82 × 10⁻¹³，最大接缝间隙约 7.11 × 10⁻¹⁵。原作、密稿、减点、撤销及重做五组在 288 帧上均还原到相同的 72 个原面，上袖九条实色路径的 Studio 贝塞尔输出指纹一致。

原生描边 `seam-facing` 沿 13 个胶合点的外边缘，笔宽 12。按 1536 方形画布在 14 个时刻核对，三版覆盖的像素中心集合一致。关闭 GPU 的 Chrome 仍能测到密稿与原作的抗锯齿差异。完整场景累计有 5 个像素变化，单独显示描边时为 648 个，另将描边透明度设为 50% 时为 669 个。

直接把三版都合到 72 面，会改变修复前原作的 20 个全景像素，已舍弃。最终保留旧胶合点作为裁剪角点。若同一旧边有多次独立切分，且最后一层分面可还原、绘序一致、新点严格满足插值，原生采样就用加密前的 80 面。新点另有修形时保留细分。14 个时刻内密稿实际绘出的描边裁剪面从 2,375 个降至 446 个。

复拍原作、密稿、减点版的三种画面，另在 2.59 秒检查编辑器、撤销及重做。共 129 张 PNG，各自与**修复前原作**相同时刻、相同显示条件的 PNG 逐字节一致。该比较仅覆盖上述时刻和本机浏览器。

[实测记录](evidence.json)区分探索、正式复跑和离线打包。正式复跑共五次短命令，含两次预期拒写，计入上袖的保存命令，未计入可选试算。采用 `verify_cli_cost.py --tokens` 和 `o200k_base`，上袖单次输入 53 个词元，输出 144 个词元。两次 `pack` 另计，已检查编辑页和播放页嵌入的模型及历史。试件生成、脚本验证、测试和研发对话不计入这些数字。

思路参考 [Blender 的 Un-Subdivide](https://docs.blender.org/manual/en/5.0/modeling/modifiers/generate/decimate.html)。Studio 根据已有细分记录恢复原面，对共同材料单元角点检查权重、分骨偏移、关键形、变形轨和接缝笔迹，最后按时刻检查画布偏移。
