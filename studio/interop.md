# 外部格式交换

若要把成品带进 Spine 继续播放或调动作，使用「导出画面与动画」里的[逐帧保真和可编辑骨架](export.md#spine)。下文的「外部格式交换」另用于交换外部 JSON 中能映射的字段。

在 Studio 的「外部格式交换」中选择外部 JSON，通过「检查可转换内容」查看缺失范围与逐项损失。导入是一项可撤销的文档事务。导出会下载第三方格式的 JSON。命令行和界面调用同一适配器。检查时生成的命令保存工程版本 `expectRevision` 和 SVG、观察画幅、资源的 `expectSourceFingerprint`。若提交时出现冲突，可重新检查当前工程后导入。

```powershell
node studio/interop-cli.mjs import cubism-cdi3 source.json artist.cdi3.json linked.json ranges.json
node studio/interop-cli.mjs export cubism-cdi3 linked.json display.cdi3.json
node studio/interop-cli.mjs import spine-4.2 source.json actor.json animation.json mapping.json
node studio/interop-cli.mjs export spine-4.2 animation.json portable.json
```

## Cubism 5 使用的 cdi3 显示信息

读取和写出 Version 3 的 Parameters、ParameterGroups、Parts。已有原生参数按 ID 更新显示名。只有原始显示信息时，新 ID 保留在显示元数据中，候选 ID 列在 requiresRanges，用户可给出有依据的 min、max、default。原生源工程保存数值范围、变形和绑定。cdi3 的公开规范围绕显示信息，原始参数范围可以从 Cubism Core 读取。本适配器未集成 Core、moc3 二进制、cmo3 编辑工程或 motion3。 [Live2D 显示信息手册](https://docs.live2d.com/en/cubism-sdk-manual/cdi3json/)

```json
{"parameters":{"ParamAngleX":{"min":-30,"max":30,"default":0,"unit":"°"}}}
```

## Spine 4.2 骨架与时间轴

输入需带 4.2 版本号。导入支持单根的常规父子骨、局部位置与旋转、单骨刚性 region 附件、换装槽位、位移与旋转轨道、离散附件键。原点默认 [0,0]，可在映射中指定 SVG 根用户坐标的放置原点。适配器翻转 Y 轴和角度符号。零长度设置骨在原生工程中有 1 单位编辑手柄，未经改动时导回原长度。已注册的源 SVG 部件必须位于应有的静止位置。图集替代图形的对齐属于输入条件。

```json
{"origin":[320,420],"skin":"default","attachments":{"head-slot":{"head":"face-vector"}},"animation":"turn"}
```

导入会为支持的轨道生成参数、骨骼驱动和命名片段。在空主时间轴上，第一条可执行片段默认可直接播放。使用 `"animation":false` 仅加入命名片段。Spine 4.2 的三次曲线按官方读取器使用的十个线段转换为原生曲线键，以复现运行时播放。导出原生三次曲线时写入绝对时间和值控制点，外部运行时会执行自身的曲线近似。

导出通过已保存的区域信息或选项 `regions` 对接外部图集。例如 `{"regions":{"face-vector":{"path":"art/face","width":220,"height":196,"x":3,"y":7}}}`。位图、图集、蒙皮网格、复杂约束、初始缩放或剪切、动态绘序和混合层不在本次转换覆盖范围。当前版本保留单个选定皮肤。转换报告逐项列出检查到的未映射内容。[Spine JSON 格式](https://esotericsoftware.com/spine-json-format) [4.2 读取器](https://github.com/EsotericSoftware/spine-runtimes/blob/5cb78e77d3711ddcd80c7bd043bb11cf70fcc88c/spine-ts/spine-core/src/SkeletonJson.ts)

## 复核

Spine 4.2 事件定义和片段事件键可以双向转换。保留同一时刻的多个键、没有参数轨道的纯事件片段，以及整数、浮点数、字符串、音频路径、音量和立体声平衡。音频文件需要另行提供；Studio 订阅者收到路径和数值。对未给出的音量和声像，锁定的 4.2.22 读取器在事件键中分别使用 1 和 0。UI 和命令行均会按具体事件键列出无法导出的嵌套 JSON 字段、逐键音频路径冲突和独立键 ID 的重建。可编辑的同名主轴与源片段若有不同事件，导出报告说明所采用的主轴。[Spine 事件格式](https://esotericsoftware.com/spine-json-format/#Events) · [锁定的读取器](https://github.com/EsotericSoftware/spine-runtimes/blob/5cb78e77d3711ddcd80c7bd043bb11cf70fcc88c/spine-ts/spine-core/src/SkeletonJson.ts)

- `node --test studio/test_interop.mjs` 检查元数据往返、坐标换算、两骨世界姿态、曲线、附件切换和保存后的撤销。
- 在 `test_interop_official.py` 的独立构造用例中，官方 Core 4.2.22 读取原文件与导出文件并执行 4 个事件键，时间、名称、同刻键的次序与有效载荷逐项相同，Studio 的回放查询也得到同一结果。
- `node --test studio/test_project.mjs` 通过独立 CLI 进程检查同一版本的几何、画幅、资源字节及解码类型分支，核对草案与实际提交、另存重开、撤销重做，以及非零中立值在骨骼和叠加片段中的结果。源指纹包含资源 URI、SHA-256 和 MIME。使用旧指纹的候选文件需要重新提取。旧工程中的人工决定可保留，在「结构分析与局部确认」复核相应部件即可继续绑定。
- 在 studio 目录运行 `python -m unittest test_interop_ui` 可经离线编辑器实际选择 cdi3 文件、检查候选、导入、下载导出文件并撤销。
- `python studio/test_interop_official.py --online` 下载并校验固定 SHA-256 的官方样例，以及固定 SHA-512 的官方 npm 读取器。第三方材料保存在临时目录。也可用 `--assets DIR` 提供同内容文件。Hiyori 的 70 项参数、12 个组和 26 个部件的显示数据逐字段相等。没有另给范围，70 项均列为待提供。 [固定 Hiyori 数据](https://github.com/Live2D/CubismWebSamples/blob/b1de66b0b1f1cb881d95fb6158622aeb6a2827bd/Samples/Resources/Hiyori/Hiyori.cdi3.json)
- 官方 coin 案例转换了 7 根骨、5 个槽、7 个 region 和 1 个片段。官方 Spine Core 4.2.22 独立读回导出，在 17 个时间点与原生求值的世界矩阵分量最大误差为 0.000031。这个检查用矩形登记区域 ID，覆盖引用和尺寸。槽位染色、clipping、scale、rgba 与 drawOrder 等 11 项列在转换报告。完整原始纹理画面和 Spine 商业编辑器打开的结果未验收。 [固定 coin 数据](https://github.com/EsotericSoftware/spine-runtimes/blob/5cb78e77d3711ddcd80c7bd043bb11cf70fcc88c/examples/coin/export/coin-pro.json)
