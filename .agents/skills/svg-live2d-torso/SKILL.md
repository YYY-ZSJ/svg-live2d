---
name: svg-live2d-torso
description: 按人形角色正侧背参考量体，建立躯干网格与脊柱控制。适用于换身材、重定颈肩腰髋高度、肩带和骨盆接点、侧弯扭转、提肩移胯、领口腰封对位、分件试穿及 SVG 和 Blender 复建。袖裙打版和布料动作配合 svg-live2d-garments。
---

# 躯干与肩髋

先读[完整技能、操作和验收](../../../Studio/source/svg-live2d-torso/SKILL.md)中与当前需求有关的部分。技能的实际目录为 `Studio/source/svg-live2d-torso`，原文中指向 scripts、references、assets 或 template 的相对路径均从该目录计算。

在套件根目录用 `.\svg-live2d.cmd` 加子命令。检索参考可用 `model search --skill torso 关键词`，复建参数见技能原文。 在本地工作副本制作，调用同一份 SVG Live2D Studio 的工程和试算接口。

要把这个技能单独带走时，运行 `.\svg-live2d.cmd skills export svg-live2d-torso --out "技能副本"`。当前文件是套件内快捷入口。
