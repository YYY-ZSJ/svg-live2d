# DG-RA 披风的第四作者迁移首测

DG-RA 绘制的《Superheroine Cosplay – Anime Character》取自 Openclipart 公有领域图库，是作者自己的人偶换装系列。本案例此前没有参与算法调试。原始红披风在人体之后仍有完整的矢量形状。定位前件、后件和动作由 Codex 观察原图后登记。自动求解器只读取缺损工程、局部范围和时间点。直边和折角均属于同一个新角色。[作者页面](https://openclipart.org/detail/344311/superheroine-anime-character) · [原始文件](Superheroine-Cosplay.svg) · [冻结输入和哈希](freeze.json)

先筛查了 chanellelloyd1 的《Princess One》。绿色连衣裙与装饰大多沿边拼合，在 0.5 画幅单位的采样下，交叠区内切半径最多约 0.5 单位，无法取得与当前实验相当的完整隐藏衣片。这张图没有进入求解成绩。[原作和作者](https://openclipart.org/detail/293782/princess-one) · [筛查记录](eligibility/measurement.json)

提交 3b5feb0 在首次求解前封存了几何缺损、两个取景、人物和披风的相对平移、17 个姿态与验收阈值，两个部位均使用程序 f959461。面积分数表示登记区内预乘通道差大于 8/255 的峰值。列后的两个数依次是最大二值洞、最大软 alpha 欠绘连通区，单位为显示像素。

|条件|右靴下连续斜边|左靴下原画折角|
|---|---|---|
|缺损输入|17.322% / 1,296 / 1,296|18.150% / 1,358 / 1,358|
|原有相邻补片|50.374% / 0 / 2|47.781% / 0 / 3|
|48 方向延续|1.363% / 0 / 9|2.539% / 0 / 3|
|冻结的原生轮廓求解|0.02673% / 1 / 1，通过|18.150% / 1,358 / 1,358，拒判|

右侧源边由两侧保留段独立吻合，4,936 个新增采样中有 4,910 个实际显露。全图静止与同一个缺损输入逐像素相同，确认后保存重开、撤销与移除均已执行。左侧原画拐弯，仅向两边延伸同一条平顺曲线无法取得一致解。首次运行保留拒判与动作中的破绽。缺损副本和作者完整版在全图静止时，右侧仍有 4 个、左侧 3 个像素的通道差值超过 8/255；这个素材准备误差另行报告。[右侧源工程与回放](first-run/right-hem/right-hem-motion.mp4) · [右侧数值](first-run/right-hem/first-score.json) · [左侧失败回放](first-run/left-fold/left-fold-motion.mp4) · [左侧数值](first-run/left-fold/first-score.json)

在首测提交 7bba473 的 studio 目录执行下列命令。第二条会保存两处回放，因左侧超标返回非零状态。可用 --current 指定在另一输出目录上评估新求解器。

~~~sh
python test_cloth_eligibility.py /path/to/eligibility.json
python test_cloth_cape.py /path/to/both-contacts
~~~

## 局部确认折角

首测后另设一个条件。操作者在面板确认缺口内有一个直边折角，未提供顶点坐标。求解器使用破损 SVG 中保留的两截直边，在后件坐标系中检验前向射线能稳定相交，再将顶点写入同一填色路径。两侧的夹角为 9.5319°，推得顶点数值为 (340.50004, 1479.19198)。平行、近于平行、只能反向相交、存在曲线侧边或交点越出圈选范围时均不产生这个候选。

左侧 5,197 个新增材质格中有 5,166 个在动作中实际显露。17 个姿态的显示超差峰值为 0.01337%、最大二值洞和软 alpha 欠绘区均为 0。右侧未给折角提示，继续得到首次的 0.02673% / 1 / 1。512×1024 检查画幅与独立 960×1920 全画幅的静止画面对同一缺损输入逐像素一致。左侧的改善包含了操作者确认与首测后开发的算法。[左侧工程](assisted/left-fold/left-fold.svgrig.json) · [修复后回放](assisted/left-fold/left-fold-motion.mp4) · [数值](assisted/left-fold/first-score.json)

~~~sh
python test_cloth_cape.py /path/to/assisted-contacts --current --confirm-fold
~~~
