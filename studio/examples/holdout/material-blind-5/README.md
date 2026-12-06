# 五位新作者的可见材质盲测

这组输入供 G02 首测。Codex 对作者原图上的 323 个像素位置作了静止判读。每个角色保留下载的原始 SVG、完整白底相机渲染和参考点。画面左上为像素原点，动作框按左、上、右、下登记。所有作品均以 Openclipart 的 CC0 条款随附，作者和具体来源列在下表。[平台许可](https://openclipart.org/share) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

| 作者与作品 | 画幅与点数 | 判读范围及登记动作 |
|---|---:|---|
| Lovelylovely22，《Chibi Alien Girl》 | 640×611，54 点 | 绿色脸和四肢、粉发、紫色连衣裙；裙摆轻摆。三角侧片可能是发束或蝴蝶结，列为未知。[作者作品页](https://openclipart.org/detail/351293/chibi-alien-girl) |
| Peileppe，《Sorcerer Chibi》 | 447×640，60 点 | 发梢遮脸、黑袍与双手、鞋尖；衣领轻摆。法术辉光覆盖的指尖留作歧义。[作者作品页](https://openclipart.org/detail/20092/sorcerer-chibi) |
| cirenovy，《Girl with black pigtails》 | 404×640，71 点 | 黑辫、粉发带、衣身和外露的手与腿；左发带轻摆。胸前玩偶形状的归属未确认。[作者作品页](https://openclipart.org/detail/262240/girl-with-black-pigtails) |
| Mahua_Sarkar，《anime 1》 | 640×640，72 点 | 原视角可见蓝长发分叉和手臂压住头发，另含领结、衣裙、腿与鞋；右侧发束轻摆。原 SVG 含 9,339 个可渲染对象。[作者作品页](https://openclipart.org/detail/281058/anime-1) |
| argumento，《Chibi Zapatista》 | 453×640，66 点 | 帽檐遮发、头巾遮脸、袖口、手与靴；演示动作只作用于左侧靴子。躯干前的道具未参与材质计分。[作者作品页](https://openclipart.org/detail/285838/chibi-zapatista) |

筛选时核对仓库中已有的作品编号、原画、作者、研究记录和专门的发束及衣料案例。已用于发束研究的 paulliu、既有样本作者 asrafil、snoopingasusual、doodleguy、oksmith、DG-RA、ftolosa 等均排除。所选五幅为不同角色的完整原稿。登记依据是完整原画、带坐标的视图和原生绘制对象命中。图像内未提供归属的重叠、隐藏形状、真人复核与人工用时均保留未知。

自动材质指标采用角色等权，正确至少 80%，错误至多 8%，并且每名角色正确至少 65%。局部确认每人最多四处，扣除直接确认的对象后要求正确至少 85%、错误至多 5%。每位角色还保存了可判的前后顺序、原生绘制目标、动作根点与端点。动作统一为 2 秒、正负 6°。自然源 SVG 中的部件命名稀少，给定语义标签的表现需要有明确作者标注的其他样本单独评估。匿名覆盖图和仅 RGB 的输入方式各自计算。[冻结规约](../../../../docs/结构验收.md) · [各作者的输入、标注与相机摘要](freeze.json)

融合实现及七位既有作者的训练结果先由另一条工作线封存在提交 `9781c1255bb7fb463d35d5868a293edfa64e0324`，权重 SHA-256 为 `a134abde2be500f9fd6794f2cf0c46d50e5b77f5cdfae7694b46d3c685132782`，阈值 0.58。登记者在冻结前未运行或查阅任何融合预测。每次修订须保留首次结果，并将本次五位作者转为后续开发回归使用。

从仓库根目录重新核验原始字节、所有参考点、每位确认点的绘图身份、原图重渲染和 RGB 摘要。此命令不会加载识别模型。

```powershell
python -B -X utf8 studio/examples/holdout/material-blind-5/verify_inputs.py --render
```
