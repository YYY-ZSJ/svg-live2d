# 刘海移开后，原稿中已有的脸部

Magicgirl 的脸部底色和阴影在作者 SVG 里各有完整路径，后绘制的六个对象组成刘海。按原图指定前件、后件与额头接触区，左右位移各 10 个 SVG 单位，纵向各 3 个单位。测试时源路径、样式、分辨率和时间采样固定。此图的初次盲测及后续同图研究分别记录。[原图和许可](https://commons.wikimedia.org/wiki/File:Magicgirl.svg) · [动作与确认数据](contact.json) · [原始识别试验](../../../studio/examples/holdout/third/README.md)

2 秒回放含首尾共 49 个姿态，画幅 640 × 560。受测区域共有 2,256 个 SVG 单位格点，刘海移开时最多有 310 点从前景发色转为原有脸部路径。另用 Studio 的 192 px 局部采样测到最高 2,399 个已有材料单元，整段缺失并集为 0，系统没有新增补片。独立参照在 Chromium 中直接变换原始刘海路径，两种渲染每一帧的最大 RGB 误差都是 0。两种采样密度不同，计数分别报告。[三个脸部姿态](forehead.png) · [逐帧结果](result.json)

本例也复现了普通 SVG 用 XML 换行分隔同级路径时无法成组的问题。选择这六条相邻刘海对象后，现版可保留源格式成组、绑定并运动。可在仓库或 Studio 源码包根目录运行以下命令，它会用临时工程复建两种渲染并检查原图 SHA-256。

```powershell
python -B -X utf8 examples/studio-2d5/authored-overlap/check.py ./实绘脸部复核
node --test studio/test_vector.mjs
```
