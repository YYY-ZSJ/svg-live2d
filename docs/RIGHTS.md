# 代码、示例和第三方资源的使用范围

本页汇总各类文件的来源。复用前请先确定要用的是程序、角色图稿、工程、依赖还是模型。它们可能适用不同的条款。

## 项目代码、文档与 Skill

自有程序代码采用 [MIT 许可证](https://github.com/YYY-ZSJ/svg-live2d/blob/main/LICENSE)，包括 Studio、工作流、工具集、Skill 脚本和模板中的自有代码。可以使用、修改、商用和再分发。分发代码副本或其中的重要部分时请保留版权与许可声明。Studio 包内见 `source/LICENSE`，独立 Skill 包内见 `svg-live2d/LICENSE` 或 `mdpro3-summon/LICENSE`。

本次 MIT 授权范围仅限自有代码。文档、提示词、示例图稿、角色设计、动画成片、第三方组件和模型权重需按各自说明核对。未注明使用条件的内容请联系[维护者](https://github.com/YYY-ZSJ)确认。

## 建模工具与示例参数

- 建模包按主技能、双手、四肢、躯干、衣装和局部肤色分目录。每个独立目录都附有 `LICENSE` 与本页。程序、角色示例和外部参考分开核对。
- 手、四肢和躯干的部分几何数据由 MakeHuman 团队 [MPFB 核心造型资产](https://github.com/makehumancommunity/mpfb2/tree/232321450cb8f1090efb30dd70465c6749dc94d6)提取，再调整轮廓、截面、权重与局部坐标。参见该版本的[资产许可 CC0 1.0](https://github.com/makehumancommunity/mpfb2/blob/232321450cb8f1090efb30dd70465c6749dc94d6/LICENSE.ASSETS.md)和[资产与插件代码的区分](https://github.com/makehumancommunity/mpfb2/blob/232321450cb8f1090efb30dd70465c6749dc94d6/LICENSE.md)。包中没有 MPFB 插件。
- 潮汐、木槿、雨杉与白羽的试摆稿、分件与参数供练习和回读。资料索引保留外链、作者及部分书页位置。第三方课程、照片、书籍、样模和商标仍适用各自条款。请在原始来源确认使用条件。

## MDPro3 召唤动画技能

[独立技能](https://github.com/YYY-ZSJ/svg-live2d/tree/main/mdpro3-summon/)中的星枭、属性底片与声音为本项目制作的演示素材，可在本技能中试跑和学习合成流程。随包索引记录卡号、名称、资源位置、文件摘要与时间点，供本地查找与兼容。游戏商标、卡图、原声、界面和资源包的权利仍归各自权利人。公开包不分发游戏素材。自行接入的文件与导出结果请按各自来源核对使用范围。

## 角色与制作案例

| 内容 | 来源和适用范围 |
| --- | --- |
| 《绝区零》千夏 · 六秒循环 | [全幅](https://github.com/YYY-ZSJ/svg-live2d/blob/main/examples/previews/sunna-v14.gif)与[特写](https://github.com/YYY-ZSJ/svg-live2d/blob/main/examples/previews/sunna-v14-detail.gif)沿用仓库既有动画，仅作成片演示。角色、原画和商标权利归相应权利人，未附千夏可编辑工程 |
| 围巾教程 | [Chibi Neko 原作](https://openclipart.org/detail/172524/chibi-neko)来自 stilg4r，采用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。示例添加围巾绑定、局部遮挡和动作，改动条纹路径与颜色。原始 SVG、改稿和输出见[制作记录](https://github.com/YYY-ZSJ/svg-live2d/tree/main/studio/examples/creation-evidence) |
| Chibi boy01 鞋面 | [Lionel Allorge 的原作及署名](https://commons.wikimedia.org/wiki/File:Chibi_boy01.svg)。创作全链案例的角色工程、渲染和预览适用 [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)，版本中调整了鞋部图层、路径和颜色，并增加绑定、遮挡与动画 |
| Studio 七角色包 | 查看解压目录的 `manifest.json` 或[发行清单](https://github.com/YYY-ZSJ/svg-live2d/blob/main/studio/examples/creator-release.json)，按各工程的 `source` 和 `license` 核对。Tux 由 Larry Ewing（lewing@isc.tamu.edu）使用 The GIMP 创作，使用或修改应保留作者、联系地址及 The GIMP 署名。见[原作说明](https://commons.wikimedia.org/wiki/File:Tux.png) |
| 角色演示、Skill 图例与测试原画 | 逐项查看相邻的 README、LICENSE、NOTICE、来源清单和原作者说明。角色、商标、原画、截图与动画的权利依各自来源确定。未列出许可的展示素材没有在本页另行授权 |

AI 制作台的三个可选画稿来自 Openclipart，站方标明 [CC0](https://openclipart.org/share)。原画分别为 [molumen 的 Woman face](https://openclipart.org/detail/338832/woman-face)、[anarres 的 Friendly robot in yellow](https://openclipart.org/detail/289366/friendly-robot-in-yellow) 和 [hotta 的 A Girl Dancing](https://openclipart.org/detail/321883/a-girt-dancing)。制作台增加了形变、骨骼或动作，保留原画和各自修改说明。只使用本地提供的指定版本，来源与原始文件 SHA-256 见各练习的 README。

## 依赖、工具集和模型

- **内置代码**　[vector-clipper.mjs](https://github.com/YYY-ZSJ/svg-live2d/blob/main/studio/vector-clipper.mjs#L1-L71) 保留了 Clipper 的 Boost Software License 1.0 及 Tom Wu 的 JSBN 声明。分发时按文件内的条款保留相应声明。
- **Windows 便携工具集**　查看解压目录内的 `licenses/`、[第三方清单](https://github.com/YYY-ZSJ/svg-live2d/blob/main/toolkit/THIRD_PARTY.md)和[版本记录](https://github.com/YYY-ZSJ/svg-live2d/blob/main/toolkit/windows-x64.json)。Python、Node.js、Chromium、FFmpeg 及其他组件分别适用各自许可。
- **可选视觉模型**　查看[安装说明](https://github.com/YYY-ZSJ/svg-live2d/blob/main/studio/vision/README.md)、[权重来源](https://github.com/YYY-ZSJ/svg-live2d/blob/main/studio/vision/weights.py)和[指定模型记录](https://github.com/YYY-ZSJ/svg-live2d/blob/main/studio/vision/anime-see-through.json)。下载、使用或再分发前分别核对上游代码与权重条款，个别模型的许可证只适用于其列出的内容。
- **其他测试素材**　例如肢体归属测试的[署名文件](https://github.com/YYY-ZSJ/svg-live2d/blob/main/studio/examples/limb-ownership/NOTICE.txt)和[图形许可](https://github.com/YYY-ZSJ/svg-live2d/blob/main/studio/examples/limb-ownership/transfer/LICENSE-GRAPHICS)随各自目录保存。

## Licenses and credits

Original code in Studio, the workflow, the toolkit and skill scripts and templates is available under the [MIT License](https://github.com/YYY-ZSJ/svg-live2d/blob/main/LICENSE). Keep the copyright and permission notice with copies or substantial portions of the code. This grant covers original code only. Check the applicable terms for documentation, prompts, illustrations, characters, renders, third-party components and model weights. The offline package lists each project's source and license in `manifest.json`.
