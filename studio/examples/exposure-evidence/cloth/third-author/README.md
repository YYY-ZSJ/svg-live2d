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

在 studio 目录执行。冻结首测超出阈值时，程序先保存工程和回放，再以非零状态退出。新的运行时代码可使用 --current 并输出到另一个目录，以保留首测记录。

~~~sh
python test_cloth_transfer.py /path/to/frozen-output
python test_cloth_transfer_diagnosis.py /path/to/diagnosis.json
~~~
