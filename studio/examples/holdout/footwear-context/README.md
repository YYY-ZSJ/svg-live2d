# 鞋、袜与赤足的独立首测登记

在运行任一参评模型前，只查看原始 SVG、640 像素长边的白底静帧、可见像素 ID 和颜色。登记人是 Codex。参考点由静止画面的位置和相邻边界确定。没有作者的隐藏分层或真人操作工时。四个作品共 125 点，其中四个蓝色鞋口无法确定是鞋边、袜口还是其他服饰，单列报告。

| 案例 | 观察条件与来源 |
| --- | --- |
| rdevries，26 点 | 黄色独立鞋面，裤脚与鞋面颜色相近，双腿交错。原作者在作品页和 SVG 元数据署名。[Dancing boy](https://openclipart.org/detail/179866/dancing-boy) |
| culturalibre，32 点 | 棕色双鞋填在同一 SVG 绘片中，蓝色鞋口与上衣共用源路径。作品页说明为作者手绘后用 Inkscape 矢量化。[Student](https://openclipart.org/detail/325545/student) |
| Arousaland，34 点 | 深色鞋、浅色鞋底、橙色短袜、窄裸露脚踝、蓝色裤脚。作者声明捐出本图。[Funny man](https://openclipart.org/detail/308238/funny-man) |
| liftarn / latinbooker，33 点 | 白色练功裤、黑带、双裸足、地面软阴影。Openclipart 页面署名 liftarn，文件内保留原作人 latinbooker 和《Chica karateca》信息。一张作品作为一个独立来源，不按两个作者重复计数。[Karate girl](https://openclipart.org/detail/324238/karate-girl) |

四件与本项目既有开发、盲测来源均独立。点表收录鞋面正例、袜口、赤足、脚踝、裤边、躯干衣物、背包、束带、软阴影和空白；仅报告实际包含的类别。Openclipart 声明素材按 CC0 共享，原 SVG 字节保存于各案例目录。[平台许可](https://openclipart.org/share)

## 方法、动作与评价

- 同一源件投票、原图相机和动作限制下对照原 19 类动漫加肢体复核、原取景 ATR 左右鞋合并、新的等比取景与镜像复核。第三项的可见范围、最低分和多数票门槛与已见开发记录一致。单独计每个作品、每个类别的正确、错误和待确认数，保留每个取样及全部原因。源图存在墨色且无法取得可靠 ID 时允许拒判。四个歧义点只展示输出。
- 旧方法的鞋依据为消费过的明确 footwear 多数票或旧复核的鞋判定。原 ATR 的单一画幅对照要求鞋合并概率均值至少 0.55、优势像素占 65%，均值不超过 0.15 归为其他。新的方法保留其他或待定，各点的 RGB、鞋 logit、原始排名、归属假设与单绘片得票可复查。
- 在 rdevries 和 Arousaland 的画面左鞋执行单绘片动作诊断。A 按旧方法从登记的鞋区选件，B 用登记的可见鞋面及其静止轴，C 按新方法选择有可用踝点轴的绘片。A、C 均不读 B 的目标路径或轴；待定时不施加动作。参考动画用于检查同一源绘片与转轴。独立鞋底、装饰与两脚重叠区域并未重绘。每幅 2 秒、24 fps、正负 6°、输出长边 1024 像素，逐帧比较 49 帧，含静止和循环接点。culturalibre 的双鞋共用同一填色，身份诊断保留；本次没有将共用填色当作一只可独立摆动的鞋。裸足参照只测材质，不预设鞋面运动。
- 用 Git 归档运行，首次模型分值缓存为空。各阶段耗时、原画摘要、每个拒判和反例均保存。后续依据这些结果的修改只能作为已见数据的改进。

```powershell
python -B -X utf8 studio/vision_footwear_study.py "$env:TEMP/footwear-first" --cache "$env:TEMP/footwear-first-cache"
```
