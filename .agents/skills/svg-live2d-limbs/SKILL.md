---
name: svg-live2d-limbs
description: 为不同身材的人形角色建立或修复可动手臂、腿、肘膝、肩腕、髋踝、脚与鞋靴。适用于骨段改长、关节轮廓、末端接合、动作重定向、分件转面、SVG 平涂投影和 Blender 骨架复建。仅改掌指时选 svg-live2d-hands。
---

# 四肢与鞋靴

先读[完整技能、操作和验收](../../../Studio/source/svg-live2d-limbs/SKILL.md)中与当前需求有关的部分。技能的实际目录为 `Studio/source/svg-live2d-limbs`，原文中指向 scripts、references、assets 或 template 的相对路径均从该目录计算。

在套件根目录用 `.\svg-live2d.cmd` 加子命令。检索参考可用 `model search --skill limbs 关键词`，复建参数见技能原文。 在本地工作副本制作，调用同一份 SVG Live2D Studio 的工程和试算接口。

要把这个技能单独带走时，运行 `.\svg-live2d.cmd skills export svg-live2d-limbs --out "技能副本"`。当前文件是套件内快捷入口。
