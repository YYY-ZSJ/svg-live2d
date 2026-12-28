# 松风铃 · 原生 SVG 表面动画

在 SVG Live2D Studio 套件根目录运行。三条命令分别使用全新目录，已有位置不会被覆盖。

```powershell
.\svg-live2d.cmd surfaces demo --out 风铃
.\svg-live2d.cmd surfaces animate 风铃\source.svg 风铃\structure.json --out 新绑定
.\svg-live2d.cmd surfaces check 风铃\source.svg 新绑定\animated.svg --video --fps 24 --out 复查
```

- `demo` 在新目录复制示例、绑定并生成两秒无声视频。打开 `animated.svg`，观察橙色纸签受风而动，与绿色丝带交换前后顺序。
- `animate` 生成 `animated.svg` 并快速复查。换一份结构试稿时，可以先把 `parameters.wind.amplitude_px` 从 48 改成 24，保持原稿不变。也可以加 `--video`。
- `check` 接受独立 SVG 原稿和带动画的 SVG。默认从动画标签中读取共同的 `dur`，多周期请指定 `--seconds 2` 等实际周期。缺省尺寸取原稿 viewBox 的宽高，`--size 960 640` 可更改检查视口。
- 快速复查输出 `compare.png`、`frames/` 下的六张完整尺寸 PNG 和 `check.json`。比较原位与首帧、首帧与循环终点的 RGBA 最大通道差，同时检查四分点有无变化。快检可能漏掉短暂动作。加 `--video` 后按指定帧率逐帧回读，检查是否存在可见变化并生成白底 H.264 视频 `loop.mp4`。奇数宽高的视频在右边或下边补到偶数，校样保持原尺寸。
- 报告的 `sample_count` 是校样图数，`frame_count` 是编码帧数。快检的编码帧数为 0。未通过的像素检查保留对照图和错误摘要。请复看动作方向、接点和遮挡，首尾一致无法证明中间姿态正确。

## 用自己的画稿

准备自有或获授权的独立 SVG，把图像嵌入文件。复查使用离线浏览器，停用页面脚本。工具用于原生 SVG 动画，不执行网页脚本，也不负责清理来源不可信的文件。

1. 参考 `source.svg` 为需要绑定的可绘制对象指定唯一 ID。需要有效 viewBox，变形后端要求高度为整数。控制对象位于根坐标系，不能重复绑定父组和子项。
2. 复制 `structure.json`，把 `asset_sha256` 改为原稿文件字节的 SHA-256 小写摘要。PowerShell 可用 `(Get-FileHash -Algorithm SHA256 -LiteralPath '.\画稿.svg').Hash.ToLowerInvariant()` 读取。修改原画后请重新核对 ID、坐标和摘要。
3. 在 `surfaces` 中列出对应的 `svg_ids` 和 `binding`。使用 `controls` 指定根与梢的纵坐标、位移增益和驱动参数。此后端只做横向表面位移，支持 `sin`、`-sin`、`out`，不处理父子骨链。
4. 需要切换遮挡时使用 `local_occlusion.fragment_order`。两个片段须属于同一绘制父组，原稿中前者紧挨在后者之前。条件区间不能包含零。无需换序可删去整个 `local_occlusion` 字段。

本例使用项目自绘几何图形，不需要外部素材或模型。绑定复用随包的 `Studio/source/svg-live2d/scripts/surface_motion.py` 和 `fragment_order.py`。定时回读方法来自项目内的角色遮挡研究，复查保留透明像素并使用便携 Chromium 和 FFmpeg。Studio 自有程序代码的版权与许可见套件根目录 `LICENSE`。
