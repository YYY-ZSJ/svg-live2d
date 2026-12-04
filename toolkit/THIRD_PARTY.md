# Windows 便携版第三方组件

锁文件 `toolkit/windows-x64.json` 列出了各下载文件的版本、来源和摘要。应用将各工具作为独立程序或各自的库调用。

| 组件 | 随包许可或上游来源 |
| --- | --- |
| Node.js | `runtime/node/LICENSE` 包含 Node.js 与附带组件的许可。[Node.js 分发目录](https://nodejs.org/dist/v24.23.0/) |
| CPython | `runtime/python/LICENSE.txt` 随官方 Windows embeddable ZIP 提供。[Python 3.13.17](https://www.python.org/downloads/release/python-31317/) |
| NumPy、OpenCV、Pillow、contourpy | 各自 wheel 内的 `.dist-info`、`licenses` 和第三方声明保存在 `runtime/python/Lib/site-packages/`。[NumPy](https://github.com/numpy/numpy) · [OpenCV Python wheels](https://github.com/opencv/opencv-python) · [Pillow](https://github.com/python-pillow/Pillow) · [contourpy](https://github.com/contourpy/contourpy) |
| Playwright Core | `node_modules/playwright-core/LICENSE` 和同目录的第三方声明。[Playwright](https://github.com/microsoft/playwright) |
| Chromium | 使用 ungoogled-chromium 的原始 Windows x64 发行文件。Chromium、该发行版的许可和由此浏览器的 `chrome://credits/` 导出的第三方声明都收录在 `licenses/`。[对应二进制与构建源](https://github.com/ungoogled-software/ungoogled-chromium-windows/releases/tag/158.0.8127.88-1.1) · [Chromium 源代码](https://chromium.googlesource.com/chromium/src/+/158.0.8127.88/) |
| Noto Sans CJK SC | 审核图的中文字体，SIL Open Font License 1.1。许可随包收录为 `Noto-LICENSE.txt`。[固定版本源文件](https://github.com/notofonts/noto-cjk/tree/523d033d6cb47f4a80c58a35753646f5c3608a78) |

## FFmpeg 的对应源码

随包的 `ffmpeg.exe` 是 BtbN 的 Windows x64 GPL 构建，由 Open Video Craft 镜像分发，启用了 libx264。版本为 `n8.1.2-29-g703dcc25b9`，可执行文件 SHA-256 为 `070be6f5202e71a5e0bec88312230eebf2708f9b9ee3694596babf20902dddd2`。随包许可见 `FFmpeg-GPLv3.txt`。

与此二进制匹配的完整构建输入可从下列两个固定文件下载。第一份含 FFmpeg 源码和 BtbN 构建脚本，第二份含本次静态链接依赖的源文件。复现时使用 BtbN 提交 `8c736b2d6fe5da2a10a8896d01e53bfb0ca4f665`。[源码与构建脚本](https://github.com/Reubencfernandes/Open-Video-Craft/releases/download/v1.0.5/Open-Video-Craft-1.0.5-Windows-FFmpeg-Build-Sources.tar.gz) · [依赖源代码](https://github.com/Reubencfernandes/Open-Video-Craft/releases/download/v1.0.5/Open-Video-Craft-1.0.5-Windows-FFmpeg-Dependency-Sources.tar) · [构建说明](https://github.com/Reubencfernandes/Open-Video-Craft/blob/v1.0.5/FFMPEG_WINDOWS_BUILD_NOTES.md)
