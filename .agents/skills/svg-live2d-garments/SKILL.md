---
name: svg-live2d-garments
description: 为角色建立可分件的服装、广袖、领口、裙摆、披帛和饰物。适用于三视图矛盾、纸样与开口、衣袖缩放、屈肘余布、腰口接缝、动作惯性、衣物穿插、前裙与腿的层序、网格和 SVG 投影核验。
---

# 衣装与布料

先读[完整技能、操作和验收](../../../Studio/source/svg-live2d-garments/SKILL.md)中与当前需求有关的部分。技能的实际目录为 `Studio/source/svg-live2d-garments`，原文中指向 scripts、references、assets 或 template 的相对路径均从该目录计算。

在套件根目录用 `.\svg-live2d.cmd` 加子命令。检索参考可用 `model search --skill garments 关键词`，复建参数见技能原文。 在本地工作副本制作，调用同一份 SVG Live2D Studio 的工程和试算接口。

要把这个技能单独带走时，运行 `.\svg-live2d.cmd skills export svg-live2d-garments --out "技能副本"`。当前文件是套件内快捷入口。
