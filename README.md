# <img src="examples/previews/v0.2.0/mark.svg" width="35" alt=""> SVG Live2D Studio

**简体中文** · [English](README.en.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

从一张分层 SVG 或 PSD 开始，给角色绑定骨骼、设计表情，把几个动作剪成一段戏。你可以在画布上改，也可以让 AI 用短指令试调，先看关键姿态，再决定是否应用。

**[打开在线工作台 ↗](https://yyy-zsj.github.io/svg-live2d/)**　·　[作品展示](https://yyy-zsj.github.io/svg-live2d/#showcase)　·　[Windows x64](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-windows-x64.zip)　·　[离线网页版](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-web.zip)　·　[v0.2.0](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.2.0)

[![SVG Live2D Studio 工作台，琥珀、星枭、角色工程和 AI 局部试算入口](examples/previews/v0.2.0/workbench.png)](https://yyy-zsj.github.io/svg-live2d/)

## 先看动作，再打开工程

[作品展示](https://yyy-zsj.github.io/svg-live2d/#showcase) 有 19 部可播放的作品。下方是两段无声预览，点图进入相应分类。想改动作，在 [17 部 Studio 示例](https://yyy-zsj.github.io/svg-live2d/#showcase/examples) 中选一部，点「进入编辑」。

| [琥珀 · 闭眼点头　/　木偶动画](https://yyy-zsj.github.io/svg-live2d/#showcase/puppet) | [星枭 · 登场　/　召唤动画](https://yyy-zsj.github.io/svg-live2d/#showcase/summon) |
|:---:|:---:|
| <a href="https://yyy-zsj.github.io/svg-live2d/#showcase/puppet"><picture><source media="(prefers-reduced-motion: reduce)" srcset="examples/previews/v0.2.0/amber-nod-still.webp"><img src="examples/previews/v0.2.0/amber-nod.webp" width="416" alt="琥珀 · 闭眼点头　/　木偶动画"></picture></a> | <a href="https://yyy-zsj.github.io/svg-live2d/#showcase/summon"><picture><source media="(prefers-reduced-motion: reduce)" srcset="examples/previews/v0.2.0/star-owl-still.webp"><img src="examples/previews/v0.2.0/star-owl.webp" width="416" alt="星枭 · 登场　/　召唤动画"></picture></a> |

<a name="tutorial"></a>

## 试着让巡夜猫眨眼

1. 在[开始页](https://yyy-zsj.github.io/svg-live2d/)点「试调头像」。画布里有可编辑的脸、双眼和头发。
2. 按 `Ctrl + K` 返回工作台，选择「AI 局部试算」，在当前工程里点「眨眼示例」和「试算」。
3. 看第 2 秒的眼睑和脸部轮廓。点「丢弃」回到原稿，或「应用此稿」后撤销、重做。点「保存工程」下载 `.svgrig.json`，随时可以重开。

[![巡夜猫在第 2 秒的闭眼预览，右侧显示试算结果和撤销按钮](examples/previews/v0.2.0/pose-preview.png)](https://yyy-zsj.github.io/svg-live2d/#portrait)

<a name="modeling"></a>

## 在同一张画布上做什么

| 制作环节 | 可以直接试的操作 |
| --- | --- |
| 画稿与分层 | 打开 SVG、RGB 8 位分层 PSD，调整路径和遮挡。PSD 像素图层保留为贴图。 |
| 头像与表演 | 试调视线、眨眼、口形和转头。用多参数关键形控制脸发，配合物理随动。 |
| 骨骼与蒙皮 | 设置支点、父子骨骼、约束、网格和权重，逐帧检查肘弯与衣袖的衔接。 |
| 分场与交付 | 从 [24 份示例工程](https://yyy-zsj.github.io/svg-live2d/#library) 打开角色或分场。分场工程存为 `.scene.json`。可导出 SVG、交互 HTML，桌面版另可出 MP4 与 GIF。 |
| AI 协作 | 在 [41 个工具入口](https://yyy-zsj.github.io/svg-live2d/#tools) 查操作，从 [8 项 Skill](https://yyy-zsj.github.io/svg-live2d/#skills) 选制作方法，批量试算、比较关键姿态，再局部返修。 |

<a name="downloads"></a>

## 下载与安装

| 版本 | 从哪里开始 |
| --- | --- |
| [在线工作台](https://yyy-zsj.github.io/svg-live2d/) | 用近期桌面浏览器打开，直接试调。`/` 搜索，`Ctrl + K` 切换工作台与画布。 |
| [离线网页版](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-web.zip) | 完整解压后双击根目录 `index.html`。保留同目录的示例、手册和素材。 |
| [Windows x64](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-windows-x64.zip) | 完整解压。首次运行 `setup-windows.cmd`，从上游校验下载约 425 MiB 的桌面与视频组件。之后双击 `打开 SVG Live2D Studio.cmd`。[离线缓存方法](workbench/windows/setup-windows.md) |
| [单文件编辑器](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-editor.html) | 直接打开 HTML，轻量编辑 SVG 与角色工程。此版不带 PSD 解码、作品库和桌面工具。 |
| [8 项制作技能](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-skills.zip) | 总入口、角色、手、四肢、躯干、衣装、肤色和召唤动画。调用 Studio 内核时仍需套件。 |

[发行说明与 SHA-256 清单](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.2.0) · [Windows 使用说明](工具集使用说明.md) · [制作手册](https://yyy-zsj.github.io/svg-live2d/#guide)

### 让 AI 在副本上工作

把原图、想要的动作和验收条件交给自己的 AI 工具。比如“在第 2 秒眨眼，保持头发和嘴形不动，先给我看闭眼前后的三帧”。Studio 提供工程查询、试算和校样，AI 负责看原稿、判断遮挡、设计表演并复查。套件不附带聊天模型。请自行选择可交给外部服务的文件。

在解压后的 Windows 目录打开 PowerShell，试查一个局部问题，或生成一份可重开的校样。

```powershell
.\svg-live2d.cmd skills 翻掌接腕 --json
.\svg-live2d.cmd ai help --find 眨眼
.\svg-live2d.cmd make "Studio\source\studio\examples\ai-leaf.svg" --out "..\叶片校样"
```

[短指令与批量试算](studio/AI制作.md) · [遮眼局部返修实例](studio/examples/ai-visible.md) · [六项建模练习](modeling/README.md)

<a name="spine"></a>

### 编辑工程与外部格式

Studio 的角色、骨骼和分场可以独立制作、保存和回放，无须安装 Cubism 或 Spine SDK。导到 Spine 4.2 时可以选逐帧保真或可编辑骨架。搬入外部 JSON 时先查看可映射字段与损失。尚不支持完整导入 `.moc3` 和 `.cmo3` 原稿。[导出说明](studio/export.md#spine) · [格式迁移边界](studio/interop.md)

## 参与开发

- [工作台源码与构建](workbench/) 包含界面、Windows 启动器和浏览器回归。[完整静态站点](https://github.com/YYY-ZSJ/svg-live2d/tree/gh-pages) 单独部署，主分支提供编辑器和制作工具源码。
- [编辑器](studio/) · [功能矩阵](studio/功能矩阵.md) · [验收与已知问题](studio/研发进度.md) · [研发目标](docs/MASTER_TASK.md) · [此前的围巾与 Spine 教程](https://github.com/YYY-ZSJ/svg-live2d/blob/2ac0bccc35a02acf103d72ca7387fd42661425fc/README.md#tutorial)
- [报告问题](https://github.com/YYY-ZSJ/svg-live2d/issues/new/choose) 时请附版本、浏览器、复现步骤和可分享的小样，避免上传私人原稿。

自有程序代码使用 [MIT 许可](LICENSE)。文档、示例角色、动画和第三方组件分别遵守[来源及使用说明](docs/RIGHTS.md)。

---

**[YYY-ZSJ](https://github.com/YYY-ZSJ)** 维护项目，负责制作方向与作品审核。**[OpenAI Codex](https://openai.com/codex/)** 参与实现、制作、测试与文档整理。
