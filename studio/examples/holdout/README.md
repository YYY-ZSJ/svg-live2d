# 封存样本 Animegirl

角色由 j4p4n 创作，来源为 Open Clip Art Library，授权为 CC0。保存的是 Commons 2018-06-27 的原始 SVG，字节 SHA-256 为 `666e96bafaa3e694ffac808faff72364b24b4fa8895f33066a05bdd60ad32377`。2026-12-05 在实现本轮自动 SVG 结构候选算法之前登记。使用完整角色测试；本轮算法开发使用鼠耳、粉发和水晶精灵，不用此图调参。[来源与许可](https://commons.wikimedia.org/wiki/File:Animegirl.svg)

评价应分别报告可见归属、置信度/拒判和运动。单张 SVG 中缺乏依据的隐藏轮廓维持未知；如依据本次观察修改算法，下次用新角色做独立检验。

## 首轮回放与下一张封存图

对 Animegirl 取 33 个从原始可见部位判读的点，首版 17 个一致、16 个拒判。另有 3 条手部细线被判作背景，点集没有覆盖这些错误。95 个可绘对象中 73 个为 unknown。指定动作后，自动候选选到了下方裙片，自动轴与局部指定的腰部轴不同，两者姿态 ROI 在 49 帧中单帧最多相差 1178 个像素（通道差大于 2）。同一确认轴上的旧刚性控制和新骨/蒙皮最多相差 1 个通道值。未测量人工修正时间。[同幅回放](first-pass/A-B-C.mp4) · [极限局部](first-pass/A-B-C.png) · [逐点评分](first-pass/results.json)

首版诊断后，Animegirl 转入开发/回归集。为检验粗材质投票能否弥补具体人体部位拒判，先登记 asrafil 的不同角色 Icecat anime girl，字节 SHA-256 为 `9ccb9d81f9fbefa31922b3f26895793f9007f0b42ffe2f9e26aaea89cdd491d6`。其许可为 Open Clip Art Library 的 CC0，测试前未查看本项目模型在此图的输出。[来源与许可](https://commons.wikimedia.org/wiki/File:Icecat_anime_girl.svg)
