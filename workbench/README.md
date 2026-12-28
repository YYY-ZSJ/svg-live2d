# SVG Live2D Studio 工作台

[在线工作台](https://yyy-zsj.github.io/svg-live2d/) · [版本下载](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.2.0) · [浏览器回归](tests/README.md)

本目录负责首页、作品展示、画布切换、文件入口、技能、工具、收藏和手册。角色与分场编辑器的源码在 [studio](../studio/)，[Windows 桌面组件](windows/) 通过本机入口连接同一工作台。

## 改界面

从发行页下载对应版本的网页版，把解压后含 `index.html` 和 `Desk/catalog.json` 的文件夹放到仓库旁边，下面用 `../StudioApp` 表示这个位置。请在副本里改，保留原始下载包用于校验。在仓库根目录运行以下命令。构建只用 Python 标准库。

```sh
python -B workbench/build.py ../StudioApp --check
python -B workbench/build.py ../StudioApp
python -B workbench/build.py ../StudioApp --check
```

第一条检查已有界面，第二条把 `ui/` 下的 JS、CSS 和应用目录合成 `Desk/studio.js`，第三条复核。双击 `../StudioApp/index.html` 就能检查离线行为。按 `Ctrl + K` 切换画布，试试打开示例、预览、撤销和保存。改动后原始发行包的摘要不再适用。

- `build.py` 的 `STYLES` 和 `SCRIPTS` 决定组合顺序。`common.js` 定义导航与界面状态，`mount.js` 最后挂载工作台。
- `Desk/catalog.json` 记录版本、作品、工程、工具、技能和手册索引。它引用的资源与索引一起维护。构建会拒绝包含 `localKey` 的本机影片。发布前仍须审核授权、路径和内容。
- [内核构建与回归](../studio/release.md)单独验证编辑器。内核测试 ZIP 只含固定验收集。完整发行版还需要工作台、素材、目录、手册和各自的许可文件。

## 生成静态站点

只对已审核的公开网页副本执行。输出必须是新目录，避免覆盖原始版本。生成目录中所有文件都将公开，请先确认副本没有个人工程或临时文件。

```sh
python -B workbench/pages.py ../StudioApp ../StudioSite
python -m http.server 8000 --bind 127.0.0.1 --directory ../StudioSite
```

打开 [本机预览](http://127.0.0.1:8000/)。`pages.py` 从离线入口分出编辑器模块和 PSD 解码器，保持原始字节，压缩为带内容摘要的 `Desk/editor-*.bin`。在线工作台先显示作品和手册，再由 `ui/engine.js` 通过浏览器的 `DecompressionStream` 还原模块并启动画布。静态站点要经 HTTP 或 HTTPS 打开。需要双击运行时请下载离线 ZIP。

[gh-pages 分支](https://github.com/YYY-ZSJ/svg-live2d/tree/gh-pages)保存完整线上文件。只查看当前站点时也可以直接取出这一分支。它已有拆分的入口，无须再执行 `pages.py`。

```sh
git fetch origin gh-pages
git worktree add --detach ../StudioPreview origin/gh-pages
python -m http.server 8000 --bind 127.0.0.1 --directory ../StudioPreview
```

## Windows 与检查

`windows/` 对应桌面版的启动器、组件安装和制作命令。源码检出不带 Python、Node.js、字体或运行时。需要桌面功能时，请完整解压 Windows 发行包，按[组件安装说明](windows/setup-windows.md)操作。发行包根目录的说明由 `windows/README.md.in` 提供，画稿样本复用 [toolkit/example](../toolkit/example/)，在发行包内对应 `toolkit/example`。在测试副本上调试启动器时，保留 `toolkit/`、`runtime/` 与 `Studio/source/` 的相对位置。

```sh
python -B -X utf8 -m unittest discover -s workbench
node --check ../StudioApp/Desk/studio.js
```

[端到端回归](tests/README.md)分别覆盖断网文件、HTTP 子路径和正式站点。发布新版本时要同时核对两个安装包、SHA-256 清单、线上部署和四份语言首页。
