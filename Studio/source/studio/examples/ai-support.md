# 脚跟没滑，鞋尖却穿过了地面

![第 236、238、238.25、240 帧的鞋尖局部，上排为早版，下排为修订版](../roadmap-evidence/ai-sole.png)

[接力机器人](artist-run/README.md)跑到尽头抬脚时，鞋底中心已经离地。圆角鞋尖的大外沿还在接近地面。按 30 fps 的第 238.25 帧取样，B 鞋外沿到达 y = 448.85723，超过两只鞋共用的 448.65 地面。差值只有 0.20723 个 SVG 单位，按本片 2 倍输出约为 0.414 像素。

## 两种判断要分开

- **不穿地**用 `b:{"maxY":448.65}`。测量的是当前点到允许范围的最短距离，离开地面没有误差。还可用 `minX`、`maxX`、`minY` 或它们的组合检查墙面、天花板与矩形边界。SVG 画布向下为正。原理可参考 [Blender 的地面约束](https://docs.blender.org/manual/id/5.0/animation/constraints/relationship/floor.html)。Studio 此处只作诊断，不会改动动作。
- **不滑动**用 `b:{"fps":30,"hold":[[0,4],[16,20]]}`。每次落地以该段第一刻为新的原点，两端都检查。空中不要求保持静止。省略 `b.fps` 时区间按秒写。外层 `fps` 指检查频率，两者独立。检查区间需要覆盖整段支撑。若前一刻无法求解，不能拿上一步的位置补。
- 点的选取来自观察原画。`a` 可以是骨局部点、绘片局部点或原稿点。`space:"svg"` 读静止原稿坐标。点组只给每点一个 `[x,y]`，编号从 0 起。`tolerance` 用画布单位，作用于两种距离。边界检查含镜头外的点。

## 本片如何定参照

第 120 帧两只鞋同时站稳。沿外轮廓按等弧长取 4096 份，用当前矩阵将圆角描边向下的半径也计入。两只鞋实测最低处为 448.636736 和 448.646730。取共同地面 448.65，容差 0.05。把站稳、镜外起步和抬脚姿态的最低外沿点反算到原稿，得到[五点和十八段站脚](artist-run/support.json)。镜外也查，防止移动镜头后才露出错误。平台不同、鞋子换型或倾角大幅改变后应重新看轮廓。有限点组不保证整条连续曲线从不越界。

## 复现、返修、交付

按例稿生成 `relay-run/early.json`，在仓库根目录用新的文件名执行以下 PowerShell 7 命令。需要帮助用 `ai help --find 分段锁足`。

```powershell
$dir = 'studio/examples/artist-run'
$rules = "$dir/support.json"
node studio/cli.mjs ai relay-run/early.json see --audit $rules --brief --report before.json
node studio/cli.mjs ai before.json issues '{"id":"toeB2","at":7.941666666666666}'
node studio/cli.mjs ai relay-run/early.json do "$dir/lift.json" --out lifted-copy.json --brief
node studio/cli.mjs ai lifted-copy.json do "$dir/start.json" --out fixed.json --audit $rules --brief --report fixed-report.json
node studio/cli.mjs ai fixed-report.json issues '{"kind":"contacts","limit":8}'
node studio/cli.mjs ai fixed.json see '{"region":[523,412,136,61],"times":[7.866666666666666,7.933333333333334,7.941666666666666,8]}' --compare relay-run/early.json --sheet soles.png --brief
```

`contact-bound` 指超出边界。`contact-slide` 指站定段发生位移，用 `since` 回到这段起点。每秒采样 120 次，含片尾共 1201 刻。A 脚站定 10 段 746 次、B 脚 8 段 780 次，两版均无滑动。旧版 3 个点共越界 20 次，分布在 7 个时刻。只抬第 240 帧仍会漏掉镜外起步，实测加 `--audit` 时拒绝写入。改完第 0 帧后两类检查都通过，生成工程与成片工程逐字节相同。

两次修改分开执行以保留中间帧的原有切线。试算还做过一次故意漏修的写入，共 7 次调用。以 `o200k_base` 对紧凑内联规则、短文件名和工具回执实测，请求 1,185、回执 907 个词元，图像另计。实际制作时优先复用上面的本地规则文件。