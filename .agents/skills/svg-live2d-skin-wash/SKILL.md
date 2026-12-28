---
name: svg-live2d-skin-wash
description: 在二次元平涂 SVG 或网格投影上用局部血色、红晕和色阶表现膝肘、指间关节、锁骨、胸廓、肩背和肌肉轮廓。适用于肤色迁移、两点对位、弧线过重、指根串色、遮挡透色、骨点漂移和衣物独立受力色带。
---

# 肤色与关节晕染

先读[完整技能、操作和验收](../../../Studio/source/svg-live2d-skin-wash/SKILL.md)中与当前需求有关的部分。技能的实际目录为 `Studio/source/svg-live2d-skin-wash`，原文中指向 scripts、references、assets 或 template 的相对路径均从该目录计算。

在套件根目录用 `.\svg-live2d.cmd` 加子命令。检索参考可用 `model search --skill skin 关键词`，复建参数见技能原文。 在本地工作副本制作，调用同一份 SVG Live2D Studio 的工程和试算接口。

要把这个技能单独带走时，运行 `.\svg-live2d.cmd skills export svg-live2d-skin-wash --out "技能副本"`。当前文件是套件内快捷入口。
