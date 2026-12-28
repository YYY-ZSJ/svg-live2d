---
name: svg-live2d
description: 将立绘、三视图或现有 Studio 角色高精度还原为可编辑、无位图贴图的分层 SVG 木偶。适用于拆分遮挡、渐变材质拟合、五官表情、发缕跟随、绑定、动作迁移、同帧返修、MP4 和 GIF 动画交付。涉及双手、四肢、躯干、服装、肤色时按目标部件调用专项技能。
---

# 原画、脸部与头发

先读[完整技能、操作和验收](../../../Studio/source/svg-live2d/SKILL.md)中与当前需求有关的部分。技能的实际目录为 `Studio/source/svg-live2d`，原文中指向 scripts、references、assets 或 template 的相对路径均从该目录计算。

在套件根目录用 `.\svg-live2d.cmd` 加子命令。检索参考可用 `model search --skill base 关键词`，复建参数见技能原文。 在本地工作副本制作，调用同一份 SVG Live2D Studio 的工程和试算接口。

要把这个技能单独带走时，运行 `.\svg-live2d.cmd skills export svg-live2d --out "技能副本"`。当前文件是套件内快捷入口。
