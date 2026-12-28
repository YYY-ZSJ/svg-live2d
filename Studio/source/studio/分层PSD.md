# 分层 PSD 与绑定复用

## 打开与改稿

使用可选的「分层 PSD · 打开与更新」离线编辑器。第一次选择 RGB 每通道 8 位、有分层数据的 PSD，点「作为新工程打开」。保存得到普通 Studio 工程。解析在当前浏览器内进行，原 PSD 不会被上传，也不会打进播放器。分别保存原稿、工程和要交付的运行资源。

改稿时先在同一版编辑器里打开已绑定的 Studio 工程。选择新 PSD，点「试放分层更新」。核对新增、更新、缺失和待复核项，再检查转头、极限关节和换装。在草案上验证后点「应用分层更新」，所有贴图、对象和规则一起提交。一次撤销恢复更新前的工程。

- 按 PSD 图层编号匹配。图层名可变，中文名显示在图层树。没有编号时按所在组和名称匹配，同组重名会提示冲突。
- 编号变化时，在「本次更新范围」中填写 `psd-22 = psd-17`，左侧为新稿编号，右侧为工程 ID。每行一对。重新指定底图或组的编号时，其剪贴组和组蒙版也会沿用。旧编号被其他层占用时会报告冲突。跳过整组会同时保留原组的子层。原稿中移除的对象默认保留，不拆除绑定。跳过现有层时输入工程 ID。
- 默认保留已有部件的几何、变换、显隐、层序和合成方式，只更新原画内容。勾选几何时按新稿重设贴图矩形与矢量轮廓，已有网格要复查覆盖边缘。更改父组或类型需对齐原稿。层序只在组内成员完整匹配时同步。
- 纯色、无描边、未反转的单条闭合形状可作为三次贝塞尔路径编辑。普通像素层使用内嵌 PNG，像素蒙版合入图层透明度。组蒙版使用独立的擦除层。剪贴组隔离底图并使用保持底图透明度的合成方式。图层可继续接受材质、骨、网格与动作绑定。
- 文字、智能对象只使用已存的像素外观。缺少像素的调整层、空层保留空组。图层效果、复杂布尔路径、穿透组中的混合叠加、色彩配置、羽化与复合蒙版需要逐项复核。依赖复杂效果时请在分层副本中先合成相应部件。暂不支持 PSB、CMYK 和 16/32 位文档。
- 含位图图层的工程遵循贴图交付流程。纯矢量母版检查仍会指出所有图片对象。需要全矢量交付时请先将对应部件重绘成路径。

## 用短命令看图找部件

下列命令在 `studio` 目录中运行，使用 Node、Python、Playwright 和本机 Chrome。首次读取 PSD 还需按下一节准备固定版本的解码包，`--assets` 指向安装目录。也可以设置 `SVG_STUDIO_PSD_ASSETS` 环境变量。打开已导入的工程及播放动画都不需要解码包。

```powershell
$assets = '../.out/psd-input'
node cli.mjs ai help psd
node cli.mjs psd base.psd --assets $assets --out actor.json --sheet 部件.png --report 导入.json
'{"region":[180,90,100,50],"inside":true,"bound":false}' | node cli.mjs psd actor.json - --sheet 眼睛.png
```

**只看图层时省略 `--out`**。上方按工程姿态显示合成图，换稿时左右并列。下方是按原画层单独放大的素材，橙色小框标出它在工程取景里的位置。图上序号对应本次回执的第一列，绑定时使用第二列的工程 ID。重名或未命名的图层要同时看位置和内容。行中的范围是原画坐标的左、上、右、下。位置和单层范围不随动画变化。检查极值和动态遮挡请使用 `ai 工程 see`。

- 筛选可用内联 JSON、文件或 `-` 从标准输入读取。`region` 用左、上、宽、高，默认匹配相交范围，`inside:true` 要求完全位于框内。`ids` 指定像素层或路径的工程 ID 列表，`owner` 指定祖先组，`bound` 检查已有绑定，`q` 查图层名或 ID。`limit` 默认 8，最多 24，有 `next` 时作为下一次 `cursor`。筛选只决定回执和编号图中的部件，整份分层稿仍会导入。
- 贴图显示 `solid`、`alpha` 或 `empty`，分别代表每个像素都不透明、含透明区域和没有可见像素。全幅透明边距不会占满局部查询结果。框由源 PNG 中 alpha 大于零的最小矩形变换到原画坐标得出。旋转后取包围框，已标记「范围待核」的层要目视确认。`path` 显示原稿中的可编辑形状。单层图不合成父组蒙版、剪贴、显隐或混色。透明范围由原素材决定，最终效果需看上面的整图。
- 未命名图层仍可按稳定编号操作。没有原稿编号时，改名、换组或重复名称可能破坏对应关系，请先检查警告。改稿的 `status` 可筛选 `added`、`changed`、`missing`、`kept`、`same`。计数含组，编号图只列路径和贴图。`--report` 另存完整更新清单。

示例以本页验收脚本生成的匿名分层稿为准。双眼是 31、32 号，画面左侧袖子和手是 25、26 号。换稿时新袖子改为 75 号，仍挂到工程的 25 号，指定保留原 32 号眼睛。其他画稿应按自己的图层表调整 ID、支点和动作。

```powershell
$motion = '{"rig":[{"id":"arm","root":[159,231],"targets":["psd-25","psd-26"]},{"id":"look","root":[232,115],"targets":["psd-31","psd-32"]}],"cues":[{"at":0.35,"hold":1,"bones":{"look":{"x":223,"y":108}}},{"at":1,"bones":{"arm":{"angle":27}}}],"times":[0,0.4,1,2]}'
$motion | node cli.mjs ai actor.json do - --out rig.json --sheet 动作.png --brief
$change = '{"remap":{"psd-75":"psd-25"},"keep":["psd-32"],"status":"changed"}'
$change | node cli.mjs psd paint.psd - --base rig.json --assets $assets --sheet 换稿对照.png
$change | node cli.mjs psd paint.psd - --base rig.json --assets $assets --out after.json --report 换稿清单.json
'{"times":[0,0.4,1,2]}' | node cli.mjs ai after.json see - --compare rig.json --sheet 动作对照.png
node cli.mjs export-media after.json 抬手.png --time 1 --width 464 --height 430
```

改稿的 `geometry`、`style` 和 `order` 对应面板里的几何、合成与层序选项，默认都关闭。输出文件名必须未被占用，`--base` 原工程保持不变。在另存的副本上可以 `node cli.mjs undo after.json`，也可以 `redo`。输出工程含像素贴图，换稿历史还可能包含上一版画色，分享前注意范围。

## 从源码构建

在 studio 目录运行下列 PowerShell。依赖放在工作区的输出目录，限定用于构建此工具。Studio 主程序、普通编辑器、SDK 和播放器都能在没有该目录的机器上运行。

```powershell
$assets = '../.out/psd-input'
New-Item -ItemType Directory -Force -Path $assets | Out-Null
npm install --prefix $assets --save-exact --ignore-scripts --no-audit --no-fund ag-psd@34.2.8
Invoke-WebRequest -Uri 'https://www.apache.org/licenses/LICENSE-2.0.txt' -OutFile "$assets/apache-2.0.txt"
node cli.mjs psd-editor ../.out/psd-editor.html $assets
node --test test_psd_layers.mjs
python -X utf8 test_psd_browser.py ../.out/psd-editor.html ../.out/psd-check
```

页面包含固定版本的 [ag-psd](https://github.com/Agamnentzar/ag-psd) 浏览器解码包和随附许可，构建时核对包文件和 Apache 许可文本摘要。导入映射、部件合成、绑定和动画使用 Studio 的数据与命令。对照流程参考 [Cubism 原画重导](https://docs.live2d.com/en/cubism-editor-manual/psd-re-import/) 与 [Spine PSD 图层导入](https://en.esotericsoftware.com/spine-import-psd)。

独立样本取自 [psd-tools 测试集](https://github.com/psd-tools/psd-tools/tree/main/tests/psd_files)。将 2layers.psd、group.psd、mask.psd 和 clipping-mask.psd 放入单独目录，再运行 `python -X utf8 test_psd_reference.py ../.out/psd-editor.html 样本目录 报告目录`。脚本在打开 PSD 前核对源文件摘要，参考图来自文件内保存的合成图。四份样本导入后得到 5 条可编辑路径和 7 个像素层，平均绝对色差依次为 0.048、0.076、0.003、0.034（0 到 255），最大单通道差 30。另用自制样稿逐次更新、撤销、保存重开。播放器没有解码器，49 个动作采样点的骨矩阵保持一致。[公开样本逐项记录](roadmap-evidence/psd-reference.json) · [自制样稿断网核对](roadmap-evidence/psd-browser.json)

## 验收同名图层和改稿

```powershell
python -B -X utf8 test_psd_cli.py $assets ../.out/分层操作复核
```

脚本用固定版本的解码包写出两份真实二进制 PSD，人物为自制的几何示意，未使用真人照片。第一稿的十张贴图都是 464 × 430，含不透明底色和透明边距。八张同名，两张眼睛未命名，另有隐藏的备用徽章。左眼的有色范围只有 12 × 18 像素。按局部筛选得到两只眼睛和画面左侧的袖、手，绑定后核对原位和运动。第二稿替换袖色并改变编号、改动一只眼睛、移除旧徽章和增加新徽章。保留指定眼睛后，原十份资源只有袖子变化，旧徽章仍在。骨骼、权重和时间轴保持一致，另查撤销、重做和导出像素。

使用 `--samples 样本目录` 会多验上述四份公开稿件。短命令导入的工程重新打开后，用 `tiled` 导出与离线面板相同的画幅。四份 RGBA 像素均一致。没有核验 Photoshop 复杂效果、真人摄影稿、无编号重名冲突的自动处理或大型图稿性能。

[操作量与复核结果](roadmap-evidence/psd-brief.json)中的主流程为导入和编号图、两次局部筛选、绑定动作、试放、另存、复查绑定、对比动画及导出，共 9 次命令、零手动界面操作。按压缩 JSON 参数数组加换行和标准输入计请求，按标准输出计回执。输入 / 回执 1,494 / 3,327 字节，`o200k_base` 计 528 / 1,299 Token。可选 `--tokens` 使用验收环境里的 tiktoken。计数不含审图、样本生成、撤销重做、失败用例和独立对照。文件路径和工程内容会影响计数。
