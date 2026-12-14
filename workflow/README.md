# 在源码仓库里接续作品

工作流复用 Studio 的导入器、纯矢量检查、播放器和导出器。默认目录是当前目录下的 `作品`。可在每条命令末尾加 `--project "角色名"` 管理多个作品。

## 先试一次

在仓库根目录准备 Python 3.11 或更高版本、Node.js、Playwright、Pillow、Chrome、FFmpeg 和 ffprobe。项目的 Windows 测试环境参见 [Studio 核验依赖](../studio/requirements-release.txt) 和 [测试流程](../.github/workflows/studio-release.yml)。使用自备 Chromium 时可将环境变量 `CHROME` 指向可执行文件。

```powershell
python build.py create --source studio/examples/chain-evidence/chain.svgrig.json
python build.py auto "先看摆动节奏，不打包"
python build.py preview
python build.py preview --crop 20 12 60 68
python build.py plan
python build.py release
python build.py verify
```

打开 `作品/V1/03_动画/预览` 中的 Studio.html、播放.html、作品.mp4 和作品.gif。三帧小图在 `作品/.build/V1/关键帧.png`，依次采样时间轴的 10%、50%、90%。裁剪参数依次为左、上、宽、高，单位为画面百分比。局部图宽 720 像素，用来定位问题，动作验收仍要打开完整播放器。

### 从自己的文件开始

- 提供 SVG 会导入 Studio 默认的 4 秒静态时间轴。已有动画应传入 .svgrig.json。仅提供 PNG、JPEG 或 WebP 时先保存参考图，按[绘制流程](../svg-live2d/references/完整制作流程.md)完成分层后再预览。
- `project.json` 记录当前版本、已发布版、源文件路径及上次核验信息。动画工程优先于独立画稿。源文件分别放在版本内的 `03_动画/工程` 和 `02_分层SVG`。有多个候选时通过 paths.rig 或 paths.svg 指明入口。
- 修改已发布作品前执行 `python build.py fork`。调整新草稿的源文件，避免直接修改生成的 HTML。切换版本时复制已有成品和复用记录，重新核对数据。旧版本保持可用。

## 让智能体判断范围

`auto` 根据原话与工程状态给出范围，智能体结合素材和上下文判断，可组合多种模式。命令在本机运行，不调用在线模型。绘制、调曲线和审美判断由创作者或智能体完成。

| 模式 | 使用场景 | 对应命令 |
| --- | --- | --- |
| CREATE | 新作品 | create 建立工程目录，复制源文件 |
| EDIT | 调整画稿、绑定和遮挡 | edit 检查已修改的源文件并生成离线页面 |
| MOTION | 修改关键帧、速度、表演 | motion 更新已有动画的编辑器与播放器 |
| PREVIEW | 复核局部和动作节奏 | preview 生成三帧对照 |
| RELEASE | 明确要求成片 | release 在本机输出、解码和核验，不向网络发布 |

## 查看变更和检查结果

- `python build.py status` 显示版本与入口。用 `python build.py plan --target preview` 或 `python build.py plan` 只读查看预览或完整发布的执行范围。
- 页面、关键帧、成片、核验分别记录输入与输出 SHA-256。源文件、导出代码或依赖模块改变时会失效。只改裁剪区域时可复用页面，无需重新导出 MP4。未修改的成片在核验时复用解码记录。
- 发布时导出 60 fps MP4，使用同一序列生成 GIF。GIF 的时间单位和播放器行为会影响实际播放速度。核对页面中嵌入的画稿、时长和两种格式的解码帧数。用 `python build.py verify` 对照发布记录检查文件完整性。
- 完整日志保存在 `.build/Vn/logs`，发布记录保存在 `记录/Vn.json`。查看大文件可用 `python build.py inspect 03_动画/预览/核验.json --key frames`。文本可用 `--start` 和 `--lines` 定位，每次最多显示 900 字。
- 回归测试运行 `python -B -m unittest discover -s tests`。
