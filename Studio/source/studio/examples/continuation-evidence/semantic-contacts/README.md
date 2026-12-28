# 细线连接的可见材质证据

Studio 的「从整幅像素检查细线遮挡」可以对每个候选的两侧分别检查材质。「遮挡边缘与可见发材质」把双侧明确支持其他材质的连接移到备选。「只将双端支持头发的连线列为候选」也会把证据不足的连接移到备选。每条备选仍能查看、保存和核对原画。观察需要已安装的 See-through 权重，普通 RGB 检索可独立运行。[原模型](https://github.com/shitagaki-lab/see-through) · [项目锁定的版本与权重哈希](../../../vision/anime-see-through.json)

## 完整画面对照

算法在几何配对完成后，沿两段实际可见的线各取独立像素，使用现有解析器及其材质分差阈值。每侧至少有 6 个像素支持同一材质，且占该侧至少 65%，才能记录该侧结论。遮挡内部没有参加材质投票。原图 ID 在检测完成后用于检查绘片归属。模型判断、操作者的局部判断和原生绘片显隐证据分别保存。

adam_lowe 的完整渐变肖像、相机和六个实际源片连接先冻结在 `a7313a2`。检测与材质决策在 `384bec1` 冻结，随后才首次对这个作者推断。共运行四位作者、19 个完整取景。每位作者都包含无新增前件的原稿。下表计入这些原稿上的误报，三个数字依次为正确、错误或重复、漏检。[预登记与原画哈希](protocol.json) · [作者页面](https://openclipart.org/detail/23400/anime-schoolgirl) · [逐幅结果、点选和真实遮罩条件](results/scores.json)

| 作者及样本性质 | 单用色纹几何 | 双侧其他材质移入备选 | 仅双侧支持头发 | 双侧其他材质移入备选后的召回率 |
|---|---:|---:|---:|---:|
| JZA，已调试 | 5／10／8 | 5／10／8 | 5／10／8 | 38.46% |
| FEN，已调试 | 4／0／0 | 4／0／0 | 0／0／4 | 100% |
| rygle，已调试 | 1／15／2 | 1／0／2 | 0／0／3 | 33.33% |
| adam_lowe，本轮独立 | 2／13／4 | 2／12／4 | 2／0／4 | 33.33% |

rygle 原稿眼、脸区域的三组错误在四种遮挡放置和无挡控制中重复出现，复核可见材质可将这 15 组移入备选。在 JZA，错误连接的两端同样常是头发。独立角色的严格模式保留两条真连接，漏掉四条。严格模式也将 FEN 四条真实负形发纹全部移入备选。独立作者的召回率未达到 80% 的门槛。含歧义的模式在独立作者上的误配比例为 85.71%，预登记上限为 8%。[独立原稿控制](results/adam-intact.png) · [第一处遮挡](results/adam-1.png) · [漏掉两个源片的第四处遮挡](results/adam-4.png)

## 原稿编辑、来源判断和运动

adam_lowe 原稿的绿色眼睛使用多个作者滤镜。第一次核对额前发片时，旧实现因为整图有滤镜而返回无法判断。现可在保持作者原始合成的情况下依次隐藏前件和所选绘片，对比预乘 RGBA。在直接参与核对的对象含滤镜、混合或共享实例时会保留未决。其他部位的效果允许保留在原画内。两侧颜色、原前件影响区和目标自身贡献均要支持同一条连通路径。没有产生可测颜色或 alpha 变化的区域仍可能存在原稿，测量只能确认已有可见依据的部分。显隐改进是在该角色首次自动评测后处理的产品问题。[原始拒绝记录](initial-native-check.json)

完整角色中，脚本从预登记的第一处遮挡选择额前绘片 `path12707` 的一条候选。模型票数在一端支持头发，另一端为未知。移开前件后，在该源颜料中测得一条 22.243 像素的路线，端部最远相距 5.002 像素；橙色预测曲线只有 77.36% 的遮挡样点符合原稿，保留未通过记录。刚性前件移开后，其原先遮住的 540 像素与作者无挡原稿逐通道差为 0。49 帧顺序与 3 次倒跳、循环、撤销重做和重开均已检查。[可编辑工程](replay/schoolgirl/reviewed.svgrig.json) · [完整回放](replay/schoolgirl/reveal.mp4) · [原始测量](replay/schoolgirl/checks.json)

通过同一编辑命令将选中的原生描边改为紫色，静止画面有 352 像素发生超过 8 色阶的变化。修改后默认画面与独立编辑的原 SVG 逐通道差为 0，前件移开后原遮挡区域的误差也为 0。原有核对记录会提示重新测量。该工程保存了脚本按登记真值从整图候选中选取的一项判断、测试前件及其平移动画。上述可编辑结果不计入自动连接成绩。[修改后工程](replay/schoolgirl/edited.svgrig.json) · [修改后回放](replay/schoolgirl/edited.mp4) · [同视角局部](replay/schoolgirl/edited-reveal.png)

在另一幅完整 JZA 原画上，Studio 自动提出的 `ink-3`、`ink-7` 两侧分别有 23、13 个独立像素支持头发。测试者点选前件、核对两个原稿笔触、确认连接，再用同一工程绑定摆动参数。±14° 极限时相对静止画面分别有 262、270 个像素变化超过 8 色阶，默认姿态、循环接点、三次倒跳的最大逐通道误差均为 0。[可编辑工程](replay/jza/rgb-reviewed.svgrig.json) · [三姿态](replay/jza/bound-poses.png) · [视频](replay/jza/reviewed.mp4) · [操作和数值](replay/jza/editor.json)

## 复现

使用空输出目录。图像输入来自固定的完整 SVG、标准浏览器和相同视口。模型使用离线缓存，视频使用 FFmpeg。

```powershell
python -B -X utf8 studio/verify_semantic_contacts.py .out/semantic-study --logit-cache .out/semantic-logits
python -B -X utf8 studio/test_ridge_paint_service.py .out/semantic-replay --semantic-artist --video
python -B -X utf8 studio/test_ridge_review_service.py .out/semantic-jza --method semantic-contacts --video
node studio/cli.mjs rgb-pairs studio/examples/continuation-evidence/semantic-contacts/replay/schoolgirl/reviewed.svgrig.json .out/hair.json --pixel-size 640 --method semantic-supported
```

网络读取整幅扁平 RGB。每幅原画只算一个作者样本，同图加多个前件用于测量局部失败。当前证据不支持将两处颜料的相同材质自动判定为同一条头发。没有真人修正用时数据。
