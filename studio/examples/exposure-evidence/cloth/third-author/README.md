# Purple girl 衣料迁移首测

dcatcherex 创作的红裙与腰带为独立角色。原画在 Openclipart 声明为公有领域。下载的 65,999 字节原稿保留作者和许可元数据。[作者页面](https://openclipart.org/detail/100411/purple-girl) · [原始 SVG](Purple-girl.svg)

先在提交 c193b92 登记源文件、动作、相机、评分区与固定指标。原作者又以另一条路径描了完全相同的裙边，只在结尾多一个闭合指令；首次求解前，提交 92dcfa7 将描边位于相同遮挡圆内的弧段也从输入中剔除。画面其余部分与动作规则照旧。冻结的程序提交为 3a1ff96，五个运行文件同时以 SHA-256 校验。原作者完整填色与描边路径均未传入求解器。部件归属与接触范围由 Codex 观察原画、检查作者的分层后指定。[登记资料](freeze.json) · [实际剪缺的两条路径](damaged-paths.json)

|17 个姿态的峰值|显示超差面积|最大二值洞|最大软 alpha 欠绘连通区|
|---|---:|---:|---:|
|缺损输入|16.609%|183 px|190 px|
|相邻补片|51.422%|0 px|5 px|
|48 方向延续|16.609%|0 px|5 px|
|原生轮廓首测，拒判|16.609%|183 px|190 px|

实际衣纹几何给出一个两侧吻合的候选。4,899 个新增采样均位于登记区且由腰带在初态完全遮住。2,759 个实际缺色，2,010 个在腰带移开时一直由另一片衣物挡住。冻结版本要求至少 80% 的全部新增区域被观测为缺色，因而拒判。68 个相对完整图超出 8/255 的静止像素均在登记区以外，来自独立原描边剪开后的抗锯齿；登记区内静止时各通道逐像素相同。输入准备误差和拒判分开记录，比较结果包含这张失败样本。[独立结果](first-run/first-score.json) · [拒判诊断](first-run/diagnosis.json) · [回放](first-run/purple-skirt-motion.mp4) · [逐帧误差](first-run/purple-skirt-roi.json)

冻结测试与首测证据同在提交 ff94ca6。可用 `git archive -o frozen-cloth.zip ff94ca6` 将该版本导出至独立目录，在解压版的 studio 中执行下面两行。首测超出阈值时，程序先保存工程和回放，再以非零状态退出。

~~~sh
python test_cloth_transfer.py /path/to/frozen-output
python test_cloth_transfer_diagnosis.py /path/to/diagnosis.json
~~~

## 首测后的两项对照

两项对照继续使用原输入、动作、分辨率、ROI 和作者真值。改进后的衣纹证据按每一帧的前景覆盖分类，只在前件移开时始终被其他不透明物体盖住的格子，才从可观测分母扣除。至少一半的新增几何必须直接显露，可观测部分仍需 80% 实测支持。这个规则只适用于轮廓两侧吻合的曲线延续。单独补填色时把最大二值洞和软 alpha 欠绘连通区都降到了 0，整幅成品的登记区超差面积峰值仍为 16.609%，对应缺失的黑线。[只补裙面的回放和评分](visible-support/first-score.json)

另做一次有局部协助的实验。Codex 在面板填入独立黑描边对象 path5717。求解器检验两端附近已有的八个贝塞尔控制点，并在动作中核对局部坐标。原描边方向与填色相反，八个控制点的最大差为 0.000518 个材质单位。求解器将缺失弧段添加到原描边的同一条 SVG path 上。17 个姿态的显示超差峰值为 0.859375%，最大二值洞 0，最大软 alpha 欠绘连通区 0。原有其他描边、抗锯齿误差和拒判首测均保留。229×315 全图静止各通道相同，保存重开、移除和撤销可复现。观察者提供了共边归属；这是首测后的协助结果。[共享描边回放](shared-outline/purple-skirt-motion.mp4) · [工程](shared-outline/purple-skirt.svgrig.json) · [逐帧误差](shared-outline/purple-skirt-roi.json)

在当前版本的 studio 目录执行两项对照，第一条预期返回非零。

~~~sh
python test_cloth_transfer.py /path/to/visible-support --current
python test_cloth_transfer.py /path/to/shared-outline --current --outline
~~~
