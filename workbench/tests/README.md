# 工作台浏览器回归

在仓库根目录使用装有 Playwright 的 Python。测试用 Chromium，不依赖桌面程序。安装和浏览器下载需要联网，已具备 Playwright 并指定兼容浏览器时可跳过。

```sh
python -m pip install playwright
python -m playwright install chromium
```

下面三条命令任选一条。`../StudioApp` 代表含 `index.html` 和 `Desk/catalog.json` 的网页发行目录。第二条示例适用于本地服务器已在对应子路径提供完整工作台时。可用 `--chrome` 指定已有的 Chrome 或 Chromium。

```sh
python -B workbench/tests/check_web.py ../StudioApp
python -B workbench/tests/check_web.py --url http://127.0.0.1:8000/svg-live2d/
python -B workbench/tests/check_web.py ../StudioApp --chrome "C:\Program Files\Google\Chrome\Application\chrome.exe"
```

目录模式禁用网络。网址模式限制浏览器请求在指定目录内，逐部播放会读取媒体文件，请留意流量。使用临时浏览器上下文，不写回发行目录。正常退出时在终端输出 JSON。请使用标准模式运行 Python，保留断言。

- 8 个栏目各检查 10 种宽度，覆盖 320 至 1920 像素。
- 核对公开版 19 部视频的封面、顺序、起播、画幅、时长与关闭，点击分类并试用搜索、收藏。
- 在内存中试算头像眨眼，丢弃、应用、撤销、重做。逐项跳转到有画布定位的工具。
