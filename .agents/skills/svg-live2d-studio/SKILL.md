---
name: svg-live2d-studio
description: 使用 SVG Live2D Studio 制作、修改或校验 SVG 角色、表情、骨骼动画与分场。按工程目标查询局部、试算、返修与重开。
---

# SVG Live2D Studio

先看用户的目标和当前有效版本。用画面判断材质、支点、遮挡和表演，按实际需要查局部信息。已发布的作品先派生副本，保留母版。只要求预览时交校样。

## 在源码仓库制作

- 在仓库根运行 `node studio/cli.mjs ai help --find "眨眼"`，按需要替换关键词。要查局部命令，参照 `studio/AI制作.md`。已接入 `project.json` 的作品可先用 `python build.py auto "用户原话" --project "目录"`。
- 从原图或示例开始。用 `node studio/cli.mjs ai 工程.json do 方案.json --brief` 先试算，再确认作用范围与关键姿态，另存为新稿。按需查 `see` 与 `find`，不要把整份原图 XML 或逐帧日志塞进上下文。
- 对照改动前后的同一时刻，检查邻帧与遮挡。只返修有问题的部分，重开检查可编辑性。正式交付再核对全段动作、尺寸、声画、帧数和授权。

## 选择专项技能

主角色看 `svg-live2d/SKILL.md`。手、四肢、躯干、衣装与肤色分别看 `svg-live2d-hands`、`svg-live2d-limbs`、`svg-live2d-torso`、`svg-live2d-garments`、`svg-live2d-skin-wash` 目录下的 `SKILL.md`。召唤演出看 `mdpro3-summon/SKILL.md`。只打开当前任务需要的小节。

## 使用 Windows 发行包

进入解压后含 `setup-windows.cmd` 的套件目录，用 `.\svg-live2d.cmd skills 关键词 --json` 和 `.\svg-live2d.cmd tools 关键词 --json` 查入口。作品输出到套件外的新目录。完整命令见发行包根目录的 `README.md`。开发仓库和发行包的目录结构不同。
