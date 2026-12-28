# SVG Live2D Studio 的可选 Windows 组件

完整解压 Windows x64 套件。在套件根目录双击 `setup-windows.cmd`，或从 PowerShell 运行 `.\setup-windows.cmd`。使用随包 Python 核对现有组件，首次安装缺少的组件时会访问 GitHub Releases 和 PyPI。无需管理员权限，不修改系统 PATH。仅使用普通浏览器编辑与预览时，可直接打开 `index.html`。

首次全部下载共 445,670,557 字节，约 425 MiB。缓存保存在 `%LOCALAPPDATA%\SvgLive2DStudio\downloads`。安装前校验每个归档的大小与 SHA-256，只提取[清单](licenses/optional-windows.lock.json)列出的文件。三个组件在同一磁盘的临时目录中全部校验通过后，再将对应目录或 DLL 分别原子移入 `runtime`。已安装且校验通过的组件会被复用。遇到文件不符会停止，原件保留。

## 离线安装

可将安装成功机器的缓存目录复制到另一台电脑，也可从以下上游分别下载原始文件，保持文件名和压缩格式。手工下载时无需预先解压。

| 组件 | 原始文件 | 写入位置 |
| --- | --- | --- |
| ungoogled-chromium 158.0.8127.88-1.1 | [Windows x64 ZIP](https://github.com/ungoogled-software/ungoogled-chromium-windows/releases/download/158.0.8127.88-1.1/ungoogled-chromium_158.0.8127.88-1.1_windows_x64.zip) | `runtime/chromium/` |
| FFmpeg 与 FFprobe 8.1.3-1018-g945159fc5b | [Windows x64 GPL 静态 ZIP](https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-11-30-12-45/ffmpeg-n8.1.3-1018-g945159fc5b-win64-gpl-8.1.zip) | `runtime/ffmpeg/` |
| OpenCV 5.0.0.93 视频插件 | [Windows AMD64 wheel](https://files.pythonhosted.org/packages/b8/88/763b967f7efd7226b82c9fae16d560cba049b1f0c036647e65c610fd636e/opencv_python_headless-5.0.0.93-cp37-abi3-win_amd64.whl) | `runtime/python/Lib/site-packages/cv2/opencv_videoio_ffmpeg500_64.dll` |

在套件根目录执行，按本机路径修改缓存目录。

```powershell
.\setup-windows.cmd --offline --cache "D:\离线缓存\Studio 组件"
.\setup-windows.cmd --check
```

`--offline` 禁止联网。`--check` 只核验已安装文件，两者均可用于断网环境。命令返回 0 表示成功。下载缓存损坏时换用一个新的缓存目录。已安装组件校验失败时，先关闭 Studio，将报错指明的组件单独移到备份目录，再运行安装。OpenCV 只需移走对应 DLL，保留 `cv2` 目录中的其他文件。上游移除某个固定版本时，可继续使用已校验的离线缓存。

## 来源核对

[FFmpeg 下载页](https://ffmpeg.org/download.html)列有 BtbN 的 Windows 构建。此处使用[固定的月末构建及其校验文件](https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/tag/autobuild-2026-11-30-12-45)。另见 [Chromium 对应发行](https://github.com/ungoogled-software/ungoogled-chromium-windows/releases/tag/158.0.8127.88-1.1) 和 [OpenCV wheel 元数据](https://pypi.org/pypi/opencv-python-headless/5.0.0.93/json)。安装仅复制所需文件，不启动下载包中的安装程序。
