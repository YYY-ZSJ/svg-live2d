# SVG Live2D Studio 总任务

截至 2026-12-06（北京时间）冻结首个完整创作产品的范围。起点为 main 的 `fec3b3ce12e74feba543687c9e442ba74724f5a6`。版本号、发布日期与资料核对日是三个不同的字段。

| 依据 | 冻结版本 | 用于确定范围 |
| --- | --- | --- |
| Live2D Cubism Editor | 5.2.03，2025-05-29 发布 | 参数与关键形、旋转与弯曲变形器、形状组合、连接、裁剪、表情口型、动画、物理、交付。[官方版本记录](https://docs.live2d.com/en/cubism-editor-manual/updates-history5-2/) · [参数手册](https://docs.live2d.com/en/cubism-editor-manual/parameter/) |
| Spine Editor Professional | 4.2.43，2025-05-24 发布 | 本地骨变换、继承、权重、约束顺序、插槽与皮肤、附件、时间轴、事件、混合和输出。[官方版本记录](https://esotericsoftware.com/spine-changelog#4.2.43) · [用户手册](https://esotericsoftware.com/spine-user-guide) · [路径约束](https://esotericsoftware.com/spine-path-constraints) |
| Zipzi | `07ca2a4c1a3b3de2342e712f9d7cc1b38797c497` | 对照对象身份、逻辑部件与变形父级、绘序、遮罩、草案事务、校验和渲染观察。已有分层 alpha 与指定骨是它相关接口的输入。沿用 Studio 的 SVG 树、共享命令和历史，采用相同的分工原则。[模型契约](https://github.com/getzipzi/zipzi-2d/blob/07ca2a4c1a3b3de2342e712f9d7cc1b38797c497/crates/zipzi-contract/src/model/scene_keyforms_meshes.rs) · [指定网格权重](https://github.com/getzipzi/zipzi-2d/blob/07ca2a4c1a3b3de2342e712f9d7cc1b38797c497/crates/zipzi-sdk/src/authoring/commands/mesh_weights.rs) · [草案与提交](https://github.com/getzipzi/zipzi-2d/blob/07ca2a4c1a3b3de2342e712f9d7cc1b38797c497/crates/zipzi-sdk/src/authoring/draft.rs) |

官方手册是滚动页面。验收按下列固定矩阵里的具体创作操作判断，后续版本新增功能单独登记。SVG 编辑源、稳定 ID 和资源由工程持有。自有运行时要同时执行参数、骨架与空间关系；外部交换单独核对损失。Cubism 的 ArtMesh、胶水、形状复制和 Spine 的 mesh、皮肤、linked mesh、裁剪、事件等需求分别映射到可编辑曲面、共享边、校正形、共享源附件和时间轴。PSD 及纹理图集工作流在这里对应源 SVG 层和可打包资源；音频与口型、原稿替换、透明渲染仍需各自验收。

## 接续与实施

实际制作按[任务提示词](../svg-live2d/references/07_AI拆分与补画提示词.md)选择交付范围。G02–G04 的材质识别、归属判断与绑定，以及 H04–H06 的分叉发束、跨手续线和衣料补全，由[智能体操作并复查](../svg-live2d/references/08_智能体绑定与复查.md)。软件提供可选候选、可逆编辑、试摆、测量和回放。缺少模型权重或候选不可靠时，智能体直接查原画和工程继续制作。下方独立算法评测保留原标准，智能体操作单列，不计入无人干预成绩或真人工时。

制作与返修均按[动作范围与补画](../svg-live2d/references/06_动作范围与补画.md)执行。检查部件归属 → 检查遮挡关系 → 检查连接与绑定 → 确定补画范围 → 补画 → 动态验证。原画以 100% 还原和独立可编辑的矢量路径为目标，文件大小服从画质。按视觉、可编辑性、结构、动态四项分别验收。正式动画前先试摆，按后件局部坐标合并各极限、组合和回程的真实缺口。已有完整原稿先复用，静态卡图的未露出部分可留空。

1. 读取[逐项功能矩阵](../studio/功能矩阵.md)和[当前研发断点](../studio/研发进度.md)。先检查 `git status --short --branch`、`git log -3 --oneline` 和已有未提交差异。
2. 从依赖已满足的项目开始。每次先固定能失败的实验，再实施局部修改，同步编辑器、结构化命令和实际播放器。常规决策由实施者处理。各模块可并行，集成者负责检查共享命令、保存和混合输出。
3. 每个稳定增量记录代码、适用样本、未通过项目、运行命令和证据，再进入下一项。阻塞只挂到所需资源的条目。需要真实操作者或隐藏层真值的实验可以先准备工具。
4. 源文件、原插画及许可证、回归夹具、旧基线证据随工程保留。观测同一模型版本、动作范围、时刻、相机、背景、分辨率、感兴趣区；缓存或输入改变须记录。改轴、降幅、隐藏失败件均需建立新一组对照。
5. 结构识别先记录输入事实、算法候选、人工确认、未知与真正缺失，再绑定和运动。全自动、少量确认、完整人工分表，保留错判和拒判。参见[独立评测规约](结构验收.md)。

## 完整产品的九道门槛

| 条件 | 验收材料 |
| --- | --- |
| 1. 冻结功能逐项达标 | 矩阵每个 ID 有可执行入口、通过条件及实际结果 |
| 2. 编辑器与 Codex 同源 | 同对象双向可见，更改、草案和撤销使用同一事务与版本 |
| 3. 同件混合建模 | 单一源部件经历参数修形、骨骼、物理和遮挡，运行时、编辑器及导出按独立参照取样 |
| 4. 多角色完整创作 | 多个结构不同的工程通过导入、纠正、绑定、改稿、动画、重开、导出，含事先冻结的新作者素材 |
| 5. 编辑与发行可衔接 | 原稿修改、重绑或诊断、混合动作、保存重开与独立播放均有可复查输出 |
| 6. 自动算法满足事先门槛 | 统计错误、拒判、覆盖及人工次数，给出每个样本结果 |
| 7. 重要数据和输出可靠 | 损坏、过期版本、非法网格和不可满足约束均有诊断与保全证明 |
| 8. 交付彼此对应 | 离线包、源包、工程、入口、授权与验证来自同一源码快照，可检查哈希 |
| 9. 遗留状态准确 | 未测、失败、外部需求和限制均列明；分项通过不能代替整机门槛 |

## 开始运行

从仓库根目录执行。启动本地会话前复制示例，以便保存实际编辑。

```powershell
Copy-Item studio/examples/mouse-head.svgrig.json "$env:TEMP/mouse-work.svgrig.json"
node studio/cli.mjs serve "$env:TEMP/mouse-work.svgrig.json" 4173
```

编辑器在 `http://127.0.0.1:4173/`，播放器在 `http://127.0.0.1:4173/player`。离线 HTML、应用 ZIP、重建和各专项验证使用现有[运行说明](../studio/README.md)、[发行说明](../studio/release.md)和[已发布基线](../examples/studio-2d5/README.md)。
