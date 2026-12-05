# 头身投影与关键视角修形

[打开可编辑鼠耳工程](mouse-style.svgrig.json) · [五秒回放](mouse-style.mp4) · [四个姿态](mouse-style-poses.png)

鼠耳的两条视角轴分别为左右 16°、上下 10°。在 Studio 的「关键视角风格修正」中选择表面、两条参数轴及格点，可以预览、写入或清除该视角的平移、旋转和正缩放。每只眼的彩色路径、眼白、动态眼睑与远侧遮挡使用同一个修正表面。示例在下颌、嘴、刘海和双眼分别指定格点，新增姿态和运动轨道由制作命令给出。原有台词和微笑片段在这段五秒视角练习中关闭。

从仓库根启动编辑器或生成独立播放器。

```powershell
node studio/cli.mjs serve studio/examples/pose-evidence/mouse-style.svgrig.json 4173
node studio/cli.mjs pack studio/examples/pose-evidence/mouse-style.svgrig.json ./鼠耳视角.html player
```

在有 Python、Chrome 和仓库测试依赖的环境复核下列两个实验。文件内保留对应原始 SVG 的摘要、相机与动作参数。

```powershell
python -B -X utf8 studio/test_head_body_views.py ./头身实验
python -B -X utf8 studio/test_view_shapes.py ./视角实验
node studio/cli.mjs export-media ./视角实验/mouse-style.svgrig.json ./视角回放.mp4 --width 534 --height 480 --fps 24 --start 0 --end 5
```

头身独立视角例在鼠耳和粉发角色各检查 36 个组合姿态，通过原始图形上三个地标的最终屏幕坐标，对照独立的逐点相机与旋转计算。关键视角例对照逐点修形、透视投影及独立原生 SVG 遮罩，检查 49 帧和反向跳时。两组使用制作时确定的表面、固定点与角域。[头身数据](head-body.json) · [关键视角数据](mouse-styles.json) · [可重放命令](mouse-style-commands.json)
