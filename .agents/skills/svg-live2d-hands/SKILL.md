---
name: svg-live2d-hands
description: 为人形角色、SVG 皮套或矢量木偶建立独立可动双手。按掌宽、掌长、指区、厚度和肘腕坐标换型，处理手势、掌心翻转、拇指对掌、指间穿插、断腕、多角度线稿与双手姿势导出。
---

# 双手与接腕

先读[完整技能、操作和验收](../../../Studio/source/svg-live2d-hands/SKILL.md)中与当前需求有关的部分。技能的实际目录为 `Studio/source/svg-live2d-hands`，原文中指向 scripts、references、assets 或 template 的相对路径均从该目录计算。

在套件根目录用 `.\svg-live2d.cmd` 加子命令。检索参考可用 `model search --skill hands 关键词`，复建参数见技能原文。 在本地工作副本制作，调用同一份 SVG Live2D Studio 的工程和试算接口。

要把这个技能单独带走时，运行 `.\svg-live2d.cmd skills export svg-live2d-hands --out "技能副本"`。当前文件是套件内快捷入口。
