# Student 双鞋的材质范围与踝点修正

打开包中的 `student-mixed-edited.svgrig.json` 播放 2 秒循环。两只脚分别绕踝点转动，在 1.25 秒同时以相反的方向转到 6°，并压缩画面左鞋的鞋底。工程包含可编辑的原始路径、两侧蒙皮和参数关键形。`student-reviewed-feet.svgrig.json` 保存增加鞋底关键形和修改原稿前的同一绑定。[工程与导出 SVG](replay/editable.zip)

棕色 `path3000` 同时画着双鞋、背包和头部。程序从两次取景的左右投票与源 ID 可见连通区提出两片鞋面，两个分区含 1037、946 个源像素，侧别投票分别为 100%。轮廓及色块在原稿中分布在七个叠绘路径上。复核者在结构面板中选择原有 `g2996` 绘图组，并在鞋口标出踝点。模型轴保存在 `predictedRoot`，修正后的轴和依据保存在两根骨骼的 `evidence`。此例使用 Codex 回看原稿的局部判断，缺少作者骨架及人工操作工时。[原稿](../culturalibre/source.svg) · [双侧候选](replay/proposed-regions.png)

## 回放条件

检查完整角色，固定 24 fps、正负 6° 和原始白底取景，在 313 × 640、500 × 1024 分别取 49 帧。比较旧单轴拒判、手工绘图组和区域、预测范围仅绑定棕色路径、预测范围加手选绘图组、同组选定后再修正两处踝点。参考图将作者原始 SVG 围绕所测踝点作刚体旋转，只在该侧鞋面核心区域比较，两只脚的运动相互独立。结果记录原始尺寸、全部条件、阈值大于 8 的像素数及完整时序。[关键局部对照](replay/scope-and-axis.png) · [逐帧与原稿编辑](replay/replay.json)

| 单帧最大差异像素数，每格按角色左鞋／右鞋排列 | 仅棕色路径、预测轴 | 七层绘组、预测轴 | 七层绘组、修正轴 | 手工范围与轴参考 |
| --- | ---: | ---: | ---: | ---: |
| 长边 640 | 1023／1150 | 274／444 | 23／25 | 2／2 |
| 长边 1024 | 2436／2764 | 563／939 | 37／46 | 1／2 |

修正轴后仍有局部差异。完整上身保护区域的阈值差异在长边 640 时为 0 像素，长边 1024 时最多 3 像素。首尾两帧与静止原稿逐像素相同。新角色缺少踝点时，继续检查局部确认对材质复核的作用是待验证项。

参数关键形和踝骨的组合另外做了去除单一控制的对照。完整角色在 1.25 秒时，去掉鞋底关键形有 1200 个像素变化超过 8，去掉踝骨有 2529 个。修改同一棕色路径的第 9 个控制点有 3 个像素变化超过 8，修改填充有 4388 个。导出的静态 SVG 保留七个原生路径 ID，在相同取景独立打开，和播放器 RGBA 显示差值为零。静态结果只对应本角色、该姿态与该尺寸。

## 操作与复现

在结构面板中选择鞋部绘片，展开“双脚局部候选与蒙皮”。图上标出两片鞋区和预测踝点。各侧可直接填写 SVG 静止坐标，或在下拉框选取对应脚，在原画上点选。预览后选择参与运动的绘片或祖先绘图组，填写理由并确认。使用 `structure.bindFootRegions` 的 `roots.left` 或 `roots.right` 可从命令端作相同修正。

```powershell
node --test studio/test_footwear_binding.mjs
python -B -X utf8 studio/test_footwear_regions.py
python -B -X utf8 studio/verify_footwear_regions.py "$env:TEMP/paired-shoe-replay"
python -B -X utf8 studio/vision_footwear_region_benchmark.py studio/examples/holdout/footwear-context/post-hoc-ankles/development.json "$env:TEMP/paired-shoe-scores"
```

离线复现模型推理需要项目登记的 ATR 分割和姿态权重。已有工程可离线编辑、播放及导出。从未参与本次调参的 Firkin 完整人物另行首测。自动流程缺少足够的踝点证据时会拒判，已有绘图组的选取也仍需局部判断。[四个已见角色](development/summary.json) · [Firkin 首测](../ankle-holdout/README.md)
