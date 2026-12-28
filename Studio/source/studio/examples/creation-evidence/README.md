# 从原画到回放的两个可编辑工程

两幅完整 SVG 均来自已结束首测的五作者样本。本次在首测之后对完整部件作了局部判读。当前源 SVG 名称分析将围巾底色 `path3954` 和鞋带 `path4420-0` 都标为 `unknown`；组装、接触区域和运动设计来自本次创作。原图、冻结点表、首测成绩按各自摘要保存。真实人工用时及原画隐藏面真值均未知。[原始识别试验](../holdout/cohort-5/first-pass/README.md) · [完整帧摘要、对照与来源](checks.json)

| 工程 | 同一部件上的作用 | 回放及命令 |
|---|---|---|
| [Chibi Neko 围巾](stilg4r.svgrig.json) | 原画四级嵌套变换中的整个垂端含 17 个直接子对象。骨旋转和关键形状共用颈侧固定点。弯曲惯性带动条纹及轮廓，正向姿态在颈部绕圈与垂端的相交区域转换前后关系。 | [MP4](stilg4r.mp4) · [原图及极限改稿对照](stilg4r-motion.png) · [重放脚本](stilg4r-script.json) |
| [Chibi boy01 鞋面](allorge.svgrig.json) | 在原稿中对五个相邻的鞋底、鞋面、鞋带绘图建组。骨旋转、关键形状和旋转惯性在踝口局部系组合。接触遮罩采样原小腿轮廓，只作用于选定踝口。 | [MP4](allorge.mp4) · [原图及极限改稿对照](allorge-motion.png) · [重放脚本](allorge-script.json) |

**可复查的结果**

两幅作品用同一套创作脚本和产品命令，分别在同一张原稿上完成导入、原 SVG 候选生成、局部确认、绑定、组合回放、修改一处路径控制点和实际填色。改稿后旧确认会显示源依据已改动；复核后可继续运动。撤销和重做与各自改稿前、后的同姿态逐像素一致。

在 2 秒内保持预登记 ±6° 骨骼摆幅，围巾取 576 × 640 像素，鞋子取 288 × 640 像素。静止导入分别和原 SVG 的 Chrome 页面、独立 Canvas 光栅化结果逐像素一致。每例 25 个含循环接点的样本在编辑器、保存重开的播放器、从干净原图重放脚本及独立导出的 PNG 序列中逐像素相符。两份峰值静态 SVG 单独打开后同样一致。MP4 各有 24 张显示帧，时长 2 秒；白底 H.264 解码单帧平均通道误差峰值分别为 0.90 与 1.65（0–255）。

| 同角度结果 | 围巾 | 鞋 |
|---|---:|---:|
| 固定点最大漂移，原 SVG 单位 | 0.0000453 | 0.0000769 |
| 末端最大移动，原 SVG 单位 | 20.68 | 9.22 |
| 原稿控制点与颜色编辑后的像素变化，+6° | 4,318 | 676 |
| 依次单独禁用骨、关键形状、物理和局部遮挡的最大差异像素 | 25,942 / 12,362 / 15,001 / 76 | 1,904 / 1,073 / 1,302 / 87 |

差异以预乘颜色及覆盖度的最大通道超过 8/255 为阈值。去除遮挡的差异均位于确认的接触区及两像素抗锯齿容差内。范围外的新姿势和稠密身体遮挡需要其他样本验证。

**从仓库根复现**

```powershell
python -B -X utf8 studio/test_import.py
python -B -X utf8 studio/test_creation_chain.py ./创作全链
node studio/cli.mjs pack ./创作全链/stilg4r.svgrig.json ./围巾编辑器.html editor
node studio/cli.mjs pack ./创作全链/allorge.svgrig.json ./鞋子播放器.html player
python -X utf8 studio/import_svg.py studio/examples/holdout/cohort-5/allorge/Chibi_boy01.svg ./未绑定输入.json
node studio/cli.mjs replay ./未绑定输入.json studio/examples/creation-evidence/allorge-script.json ./鞋子重建.zip
```

重建 ZIP 内附完整可编辑工程。新导入统一排序每个元素的 XML 命名空间声明，普通属性与带前缀的外观属性保留读取顺序。Python 与浏览器用同一份源指纹脚本进行跨入口重建，历史已保存工程继续按已保存的树计算已有指纹。冻结前的评分源码与点表可从 Git 的预登记提交 `1429cfadced7617009ad37c6871dba27c4860008` 重现。

Chibi Neko 原作者为 stilg4r，采用 CC0。本目录版本增加围巾绑定、局部遮挡、动画，修改条纹颜色和路径。[作品页](https://openclipart.org/detail/172524/chibi-neko) · [许可](https://creativecommons.org/publicdomain/zero/1.0/)

Chibi boy01 原作者为 Lionel Allorge。本目录中的角色工程、渲染和预览采用 CC BY-SA 3.0。此版重新分组鞋部绘图，修改鞋面路径及颜色，新增踝口遮挡、绑定和动画。[原作与署名](https://commons.wikimedia.org/wiki/File:Chibi_boy01.svg) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
