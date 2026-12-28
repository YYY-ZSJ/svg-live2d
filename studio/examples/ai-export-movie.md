# 分帧导出 MP4 并查看进度

在已有工程后加上 `--progress 新文件.json`。仍然只在标准输出返回一次最终摘要。渲染时可从另一个终端、任务面板或制作代理读取小型进度文件，不需要分析日志或反复打开成片。

## 一段同时测试画面和混音的短片

在仓库根目录打开 PowerShell。先按[本机运行说明](../release.md)配置 Chrome、Playwright 和 FFmpeg，核验时另用 ffprobe。下面使用原创的星岚回眸和随动挂坠。声轨是短促的双声道测试脉冲，包含反向播放的叠层，不需要录音或联网。重跑请改用新输出目录。

```powershell
New-Item -ItemType Directory .out/next/movie-lab/demo | Out-Null
Push-Location .out/next/movie-lab/demo
$cli = '../../../../studio/cli.mjs'
node --input-type=module -e "import {writeMovieDemo} from '../../../../studio/examples/ai-export-movie-demo.mjs'; writeMovieDemo('actor.json')"
node $cli export-media actor.json first.mp4 --start 0.07 --end 0.913 --width 175 --height 143 --fps 11.97 --supersample 2 --progress first.json
Get-Content -Raw -Encoding utf8 first.json | ConvertFrom-Json
ffprobe -v error -show_entries stream=codec_name,width,height,nb_frames,time_base,duration_ts -of compact first.mp4
```

这段成片长 0.843 秒。检查 H.264 的 11 帧、176 × 144 输出尺寸，以及音视频的起止时钟。奇数宽高沿用原来的白色衬底和偶数边长。视频时间基准为 1/48000 秒，末包截止到 40,464 个采样间隔。在这个例子里，最后一帧的显示时长小于常规帧长。

在 PowerShell 中传递长小数时，给起止时间加引号。例如 `--start "0.49" --end "0.5066666666666667" --fps 60` 恰好取一帧。省略引号可能使终点在调用程序前被舍入，额外留下不足一个 48 kHz 音频采样的尾段。出现末帧精度提示时，先核对传入的字面值。详见[分段采样与首播核验](../export.md#复查独立页面的第一段动作)。

## 单独交付同一时段的声音

继续在示例目录执行这两行。导出的 WAV 以 48 kHz 立体声存储 16 位 PCM，跟随 MP4 的样本时钟。

```powershell
node $cli export-media actor.json take.wav --start 0.13 --end 63.917 --progress sound.json
ffprobe -v error -show_entries stream=sample_rate,channels,duration_ts,time_base -of compact take.wav
```

这里应读到 3,061,776 个双声道采样帧。混音按原生主轴的绝对采样位置计算，即使片段反向、循环、带有淡入淡出或在非整数帧处裁切，跨分块也不重新累计时间。默认每块至多两秒，包含 96,000 个双声道采样帧，约 375 KiB 的 PCM。最后一块按实际长度写入。

选区里没有启用的声音时，WAV 仍提供完整静音样本。MP4 用 FFmpeg 的 [anullsrc](https://ffmpeg.org/ffmpeg-filters.html#anullsrc) 和 [atrim](https://ffmpeg.org/ffmpeg-filters.html#atrim) 按原样本数生成静音轨道，省下临时 WAV 的写入。已有声音文件即使恰好全为零，也会照常混音。

## 监看长片

```powershell
node $cli export-media actor.json take.mp4 --start 0.13 --end 63.917 --width 480 --height 360 --fps 12 --progress take.json
Pop-Location
```

运行期间，等文件首次出现后，在仓库根目录的另一个终端执行以下命令读取一条快照。制作代理可复用同一个 `read_progress` 函数，每次读完立即关闭文件。这段成片有 766 帧。

```powershell
python -B -X utf8 -c "import sys,json;sys.path.insert(0,'studio');from export_progress import read_progress;print(json.dumps(read_progress('.out/next/movie-lab/demo/take.json'),ensure_ascii=False))"
```

Windows 上频繁读取与替换文件可能短暂冲突。实测曾在第 99 帧被读锁阻止写入，补上写入端重试后，另一轮监看程序也遇到过一次读取失败，成片正常完成。现在读写双方都会有限次重试，最多额外等待约 315 毫秒。监看程序遇到持续占用时，稍后重新读取即可。

| 字段 | 如何使用 |
| --- | --- |
| `phase` | `loading` 读取工程，`audio` 混音，`render` 求值并传递画面，`encode` 等待编码结束，`publish` 发布并校验，`done` 完成，`failed` 失败 |
| `frame` / `frames` | 已送出的画面数和总数。总数未知或纯声音任务为 0。图集按倍率项计数。 |
| `elapsedMs` | 到本次更新为止实际经过的毫秒数 |
| `percent` | 阶段与帧数换算的整数进度。达到 100 表示发布和校验都已结束。 |
| `error` | 失败时的一行摘要，最多 240 个字符。原始命令仍以非零状态退出。 |

进度文件独占新路径，不能使用已有文件、工程或输出路径。相同阶段最多约每秒写四次，阶段切换立即写入。写入在同一目录下原子替换，读者每次重新打开即可。不要长期独占句柄。如果系统强制终止进程、删除进度文件或磁盘本身无法写入，最后一条可读状态可能停在中间阶段。应结合命令退出状态与成片摘要判断。

## 时钟、画质与限制

- MP4 逐帧沿用原生主轴和物理求值，`start` 包含在内，`end` 不重复。请勿同时使用 `--include-end`、`--time` 或 `--pose`。
- 默认 `display` 使用离线 SVG 舞台合成。采用 2 倍或 4 倍超采样时，沿用原先的透明度加权缩采样。连续两次产生完全相同的自包含 SVG 时，本机 MP4 可复用上一帧缩采样后的 PNG。每一个时刻仍然执行动画和物理求值。`--rasterizer tiled` 和 `canvas` 也能逐帧编码。
- 浏览器按接收端的处理速度交出下一帧。PNG 通过 [FFmpeg 标准输入管道](https://ffmpeg.org/ffmpeg-protocols.html#pipe)进入编码器。MP4 不再生成整段 PNG ZIP 或解压出的逐帧文件。工程快照、临时播放器、有声片段的 48 kHz 双声道 WAV 和成片本身仍需要磁盘空间。分块限制了 CLI 输出端的混音缓冲区。源素材、编码器、图像大小和浏览器仍会占用内存，网页直接下载的 WAV 与分场混音仍走各自原有路径。
- MP4 不受普通 ZIP 的 65,534 帧限制。PNG 序列和动画包仍保留原有上限。画面含超采样后的单边不得超过 16,384 像素，总计不得超过 67,108,864 像素。帧率须为正且不超过音频时钟，每帧和末包都要能在 48 kHz 时钟上区分。普通 PCM WAV 仍要求 `44 + 4 × 样本帧数 < 2³²`。可用内存、磁盘、浏览器和编码器也会限制实际片长。

## 画面停顿时怎样复用

复用仅限当前时刻与紧邻的上一帧。姿势从 A 切到 B 再回到 A 时，第三帧会重新绘制。每次复用也会向编码器送出一张完整图像，所以长停顿占用的帧数不会减少。

- 纯矢量和能确认静态的工程内嵌 PNG、JPEG 可以参与复用。PNG 检查遵循 [W3C 的动画控制块顺序](https://www.w3.org/TR/png-3/#acTL)，最多查看 Base64 的前 4,096 个字符。发现动画控制块或无法判定时逐帧绘制。
- 自带动画的贴图、未知外部来源和仅提供 `pixels(time, pose)` 的自定义画布沿用逐帧绘制。单帧、传统 PNG 序列、GIF 等入口维持原有流程。
- [两组实测对照](../roadmap-evidence/export-hold.json)中，2 倍超采样的 72 帧包含 57 个重复画面，4 倍超采样的 1280 × 720 短片包含 2 个重复画面。逐帧源像素、解码后的画面和音频以及最终 MP4 都与原版一致。连续运动、没有重复画面时无法节省这部分绘制。

## 连续动作的高清导出

命令和倍率保持不变。连续运动时，默认 `display` 的本机 MP4 经过 [Playwright 的 CDP 会话](https://playwright.dev/python/docs/api/class-cdpsession)请求 Chromium [快速无损 PNG 截图](https://github.com/ChromeDevTools/devtools-protocol/blob/master/pdl/domains/Page.pdl#L548-L564)。协议不可用或截图失败时，该次导出继续用标准透明截图。2 倍和 4 倍超采样会将原有 Base64 数据直接交还画布，画完即关闭临时位图，解码受限时沿用图像元素。缩采样算法、编码参数和成片时钟保持不变。

[连续运动实测记录](../roadmap-evidence/export-motion.json)将截图、回传、缩采样与编码拆开比较。以本机 4 倍超采样头像的 4 帧为例，原流程的截图中位用时为 9.10 秒，回传 1.68 秒，缩采样 0.65 秒。将这些帧单独编码仅需 0.27 秒。优化后截图用时降至 3.87 秒，代价是 PNG 压缩率下降，回传增至 2.18 秒。15 组短片对照中，渲染至编码完成的总用时中位降幅为 35.12%。

以下实测含读入工程、打包、启动浏览器、混音、逐帧校验、编码和发布。片段含三张位图、透明布料、遮罩、裁切、渐变和双声道。2 倍片段全长 12.21 秒，147 帧各不相同，第二轮调换先后顺序。各组源画面、解码后的画面和声音及成片文件逐字节一致。内存取 Windows 单个浏览器渲染进程的最大峰值工作集。其他分辨率、浏览器和机器负载会影响结果。

| 超采样 | 帧数 | 原用时 → 新用时 | 原峰值 → 新峰值 |
| --- | --- | --- | --- |
| 1 倍 | 12 | 4.19 → 3.51 秒 | 149.50 → 149.62 MiB |
| 2 倍 | 147 | 104.73 → 55.80 秒 | 1458.42 → 1033.26 MiB |
| 2 倍，先跑优化版 | 147 | 95.67 → 49.46 秒 | 1481.22 → 1159.72 MiB |
| 4 倍 | 8 | 17.68 → 10.68 秒 | 960.48 → 503.69 MiB |

在 `studio` 目录复验时使用四个新目录，分别保留两份 MP4、进度和 `report.json`。其中 `after.usedNative` 指示浏览器是否成功使用快速截图。

```powershell
python -B -X utf8 benchmark_export_motion.py ../.out/next/motion-first
python -B -X utf8 benchmark_export_motion.py ../.out/next/motion-second --fast-first
python -B -X utf8 benchmark_export_motion.py ../.out/next/motion-1x --samples 1 --end 1.137 --fast-first
python -B -X utf8 benchmark_export_motion.py ../.out/next/motion-4x --samples 4 --end 0.791
```

## 怎样复验

在 `studio` 目录内串行执行下面三条命令。第一组验证非整数帧率、时钟精度、非法区间和 ZIP 上限仍有效。第二组使用真实浏览器和 FFmpeg，也会模拟写满磁盘、读取占用和编码器提前退出。它还在同一个浏览器页面连续取消导出、打断截图和进度写入，检查每次临时舞台是否完全释放。最后一条只测试编码器，将同一幅 8 × 8 PNG 重复传入 65,535 次，再用 ffprobe 逐帧计数。

```powershell
node --test --test-concurrency=1 test_export_movie_hold.mjs test_export_movie_clock.mjs test_export_wave_blocks.mjs test_performance.mjs
python -B -X utf8 -m unittest test_export_progress test_export_wave_blocks test_export_movie_stream test_export_movie_capture
python -B -X utf8 test_export_movie_capacity.py
```

[实测记录](../roadmap-evidence/export-stream.json)保留了解码结果与具体设置。六组短片共 76 帧，核对了编码前的每张 RGBA、原始混音 WAV、解码画面和声音。上面的长片还核对了 766 帧解码画面、双声道 PCM 和最终 MP4，全部与原版相同。长片原链路共写入 144,778,415 字节临时 PNG 和 ZIP。一次本机运行的旧链路用时约 356 秒，逐帧传递用时约 276 秒。两次运行时机器还有其他任务，画面复杂度和系统负载都影响耗时。

[分块混音的实测记录](../roadmap-evidence/export-wave.json)还核对了反向循环、非整数起点、淡入淡出、单个采样帧的尾段和整段静音。长片的原始 WAV 为 12,247,148 字节，分 32 块传递，最后一块 343,104 字节。命令行导出的 WAV 与整段混音逐字节相同。复用同一个浏览器中途停止导出时，打开的临时渲染页也会一同关闭。
