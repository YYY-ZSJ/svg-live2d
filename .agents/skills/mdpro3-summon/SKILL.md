---
name: mdpro3-summon
description: 为 MDPro3 风格的怪兽登场制作独立召唤动画。用于查询卡号、异画、属性底效、召唤时间线与声音触发点，或将透明角色、动态名条、底效与声音合成有声 MP4。可接收 svg-live2d 的透明动画序列、透明 WebM 或单张立绘，支持本地素材库。
---

# 召唤动画

先读[完整技能、操作和验收](../../../Studio/source/mdpro3-summon/SKILL.md)中与当前需求有关的部分。技能的实际目录为 `Studio/source/mdpro3-summon`，原文中指向 scripts、references、assets 或 template 的相对路径均从该目录计算。

在套件根目录用 `.\svg-live2d.cmd` 加子命令。合成、查索引和混合提示音使用 `summon`，例如 `summon lookup attribute 暗`。 在本地工作副本制作，调用同一份 SVG Live2D Studio 的工程和试算接口。

要把这个技能单独带走时，运行 `.\svg-live2d.cmd skills export mdpro3-summon --out "技能副本"`。当前文件是套件内快捷入口。
