# 只改小鸮左上眼睑的光向

> 在[《借一页月光》](artist-owl/README.md)里让萤火的暖光从画面左侧照过来。左上眼睑继续沿用原色标，合眼时保留一侧亮、另一侧暗的过渡。不要改另一只眼、眨眼时序和眼线。三十只错开播放时仍要能走 WebGL 2。

## 从画面到局部返修

用 PowerShell 7.4 或更高版本，在仓库根目录执行。选全新的输出目录。已有重放的 `moon.svgrig.json` 时可省去第一行。

```powershell
python -B -X utf8 studio/examples/artist-owl/replay.py --out .out/owl
$owl='.out/owl/moon.svgrig.json'
node studio/cli.mjs ai help --find 渐变
node studio/cli.mjs ai $owl find '{"ids":["lidHighL","lidHighR"],"detail":true}'
node studio/cli.mjs ai $owl see '{"region":[210,261,310,192],"times":[1.7,6.89,7.07,7.19]}' --sheet .out/owl/eyes.png --brief
```

两侧原先都用 `url(#lid)`，直接修改 `lid` 会一起变。用 `gradient.set` 为左上眼睑建立派生渐变。`target` 默认写填充，描边可加 `"paint":"stroke"`。下面先试算，再把两次修改分别另存。`revision` 来自查询或上一次保存的回执。

```powershell
$first='{"revision":4,"ops":[{"op":"gradient.set","id":"lidTilt","type":"linearGradient","href":"#lid","transform":"rotate(75 .5 .5)","target":"lidHighL"}],"region":[210,261,310,192],"times":[1.7,6.89,7.07,7.19]}'
node studio/cli.mjs ai $owl do $first --brief
node studio/cli.mjs ai $owl do $first --out .out/owl/left.svgrig.json --sheet .out/owl/left.png --brief
$fix='{"revision":5,"ops":[{"op":"gradient.set","id":"lidTilt","type":"linearGradient","transform":"rotate(18 .5 .5)"}],"region":[210,261,310,192],"times":[1.7,6.89,7.07,7.19]}'
node studio/cli.mjs ai .out/owl/left.svgrig.json do $fix --out .out/owl/lit.svgrig.json --sheet .out/owl/adjusted.png --brief
```

第一稿闭眼时内眼角偏暗。转角从 75° 收到 18° 后保留了侧光，明暗也更接近右眼。1.7 秒睁眼时两次修改的对照片均没有改变像素。7.07 秒合眼时首稿改变 5,113 个像素，返修再改 5,012 个。这里测的是指定取景的校样，不等于母版帧差。`href` 沿用原始色标，后续若改原渐变，两个眼睑仍能联动。

## 复核与成本

```powershell
python -B -X utf8 studio/examples/artist-owl/check_gradient.py $owl .out/side-light
python -B -X utf8 studio/examples/artist-owl/check_gradient.py $owl .out/side-light-gpu --hardware
python -B -X utf8 studio/benchmark_batch.py .out/side-light-bench.json --project .out/side-light-gpu/final.svgrig.json --counts 30 --seconds 300 --profile
```

[复核脚本](artist-owl/check_gradient.py)读取短入口的例子并检查原稿哈希。输出包括首稿与返修的同刻图、独立工作副本、离线运行库、对照截图和 `result.json`。刻意让 `lidTilt` 引用自身时，工具指出 `ops[0]`，即便要求原位写入，首稿字节也不变。最终版与原片的动画、绑定相同。临时副本逐次撤销、重做并重开，除历史和版本号外分别与首稿、返修稿一致。

本机 2026-12-28 用 `--tokens` 和已安装的 tiktoken / o200k_base 复跑，计量方法见 [Calls](../verify_cli_cost.py)。已知意图和眼睑 ID 的脚本重放共 11 次命令，包含一次预期失败、重开查询、撤销、重做及导出。请求共 1,696 字节、586 个词元，回执共 2,112 字节、719 个词元。单独返修并保存校样的请求与回执为 106 和 33 个词元。无需手写 SVG 路径或操作编辑器。画面判断、研发排查、首次找图层的试错与图片本身未计入。分词器只用于计量。

## 渲染范围

本机依据 [SVG 渐变模板](https://www.w3.org/TR/SVG2/pservers.html#PaintServerTemplates)处理静态本地引用。线性渐变可沿链取色标、分别继承起止坐标、替换整个仿射变换列表。沿固定用户坐标或实时路径包围盒着色。按逆转置变换等色线的法向，再求 [Canvas 线性渐变](https://html.spec.whatwg.org/multipage/canvas.html#dom-context-2d-createlineargradient-dev)端点，避免压扁眼睑时色带倾斜错误。用于直接绘制的径向渐变、图案、循环或缺失引用、不可逆变换、非 sRGB、重复与镜像扩展、无法确认的 CSS 覆盖仍交由 SVG 处理。

动态纹理按各个方向的位移极值保留边界，多轴影响相加。保留完整网格、描边和最粗一级的透明采样余量，沿旧采样格整块收边。已分片的静止材质继续按原规则复用。批绘的 `eyeUploadBytes` 现在也记录逐角色动态页传给暂存纹理的字节数，不含显卡内部复制和生成缩小纹理的开销。`textureBytes` 为运行库按纹理尺寸和采样级别估算的分配量，不代表整个浏览器的显存。

## 2026-12-28 实测

Chrome 159.0.8154.113，AMD 核显用 ANGLE D3D11，另跑 SwiftShader。成片改稿的 SHA-256 为 `576754675df77faff00da07c4af02beb8967c0eb2b5cc36a3a1844df39294d85`。上版对这份文件在 7.07 秒启动时提示 `lidHighL` 渐变回退。当前同稿能以 WebGL 2 启动。硬件是否启用以回执中的实际适配器为准。

### 同稿、同刻、同视口的纹理变化

1280 × 720，30 个独立时钟，首次姿态均匀错开。旧范围为已支持本地渐变、尚未分方向收边的版本。三版逐帧记录 WebGL 2 向纹理数组的复制尺寸。静止帧都没有重传，下一拍推进 0.13 秒后都只更新 29 层。当前 `eyeUploadBytes` 与复制区域乘以每像素 4 字节一致。

| 项目 | 收边前 | 分方向收边 | 收边后按实际尺寸排布 |
| --- | ---: | ---: | ---: |
| 每实例的动态纹理 | 912 × 576 | 504 × 432 | 336 × 552 |
| 初次送入的动态像素字节 | 63,037,440 | 26,127,360 | 22,256,640 |
| 下一拍的动态像素字节 | 60,936,192 | 25,256,448 | 21,514,752 |
| 含静态页等全部纹理的估算字节 | 129,379,808 | 79,128,272 | 73,858,448 |

前两版在下列相同取样位置逐像素相减。两种后端共 56 对图，Alpha 通道全相同。预乘颜色的最大通道差在 AMD 为 2/255，SwiftShader 为 15/255，单张图平均通道差最高 0.001212/255。缩小纹理会改变归一化纹理坐标，仍有采样差异。

### 与独立 SVG 播放器对照

值为各组中单张图的预乘 RGBA 平均绝对差最高值，满量程 255。强差为任一通道差大于 48 的像素占全图比例。单人和四人沿用[既有时刻表](../roadmap-evidence/batch-films.json)的 moon 条目，30 人另取 0、0.13、0.40、0.81 秒。每张同时对照姿态、骨和事件。

| 实例数 | 画面尺寸 | 每后端张数 | SwiftShader | AMD | AMD 最大强差 |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | 810 × 1080 | 19 | 0.5201 | 0.6116 | 0.1377% |
| 4 | 810 × 1080 | 5 | 0.7090 | 0.8410 | 0.1631% |
| 30 | 1280 × 720 | 4 | 1.3435 | 1.6703 | 1.5868% |

把分方向收边后、尚未调整单元排布的版本与当前版本逐像素相减，两个后端共 56 对图，最大通道差为 1/255，Alpha 全相同。[边缘检查](../verify_batch_edges.py)还在每个后端分别取 4 个角色、60 帧、每步 1/30 秒。共 202 张变化页、1,074 个变化单元，外围两圈合计 1,953,416 个像素的 Alpha 全部为零。上传计数与实际页字节数相符。

另用[同步与并行对照](../test_batch_parallel.py)在软件后端测 4 和 30 个实例、4 个工作线程。共 22 帧、372 次状态比较，画面最大通道差为零，含中途移除、重加及 WebGL 上下文恢复。

### 旧基线的适用范围

持续运动和交替版本对照见[合批复核方法与实测](batch-motion-proof.md)。

同一改稿，AMD 核显，1280 × 720，错相同步合批，开启分段计时。工程原设 `animation.loop=false`。首轮基线虽有 30 个独立计时器，8 秒后全部停在动作末尾。这组数据只衡量单次播放和驻留，不能代表 300 秒持续运动。

300.0009 秒记录 46,638 个帧间隔，实例更新 1,399,140 次。平均 155.46 帧/秒，P95 为 8.1 毫秒，P99 为 14.4 毫秒。按 30 帧/秒预算有 61 帧超时，最长 114.9 毫秒，最多连续 2 帧。前一帧更新本身耗时过多 37 次，回调其余工作超时 1 次，回调之间等待超时 7 次，其余 16 次由多段耗时相加造成。777 次抽检的姿态和骨矩阵与独立重放差为零，无 WebGL 报错和释放残留。同期另有软件逐帧对照和其他测试，不能据此推断独占设备的帧率。

后续在[合批基准](../benchmark_batch.py)中分别记录计时器 `elapsed` 和主轴时刻 `time`。使用 `--loop` 强制实例和独立参考播放器都循环，工程文件保持原值。检查 `playback.minDistinctPlayheads` 能及时识别所有角色停在结尾的情形。
