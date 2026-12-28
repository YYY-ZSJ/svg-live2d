# 改一个表情，守住前后画面

导演希望小狐在第 30 帧睁眼，只给第 20 到 40 帧留调整空间。原片把两路眼睛映射到同一个 `blink`，片段名为 `wink`。改哪个成员、是否动到相邻画面，都要实际确认。

在仓库根目录执行下面的脚本。目标文件夹应为新目录，生成的小狐工程、练习动作、拒写记录、修订稿和编辑器均留在本机。使用项目既有的 Node、Python 和离线浏览器环境。已配置 `tiktoken` 和本机 `o200k_base` 词表时可加 `--tokens`，平时只计字节。

```powershell
python -B -X utf8 studio/examples/check-local-repair.py .out/fox-proof
```

## 用三步找到该改的地方

1. `node studio/cli.mjs ai help --find "没动+窗外误改+保护前后"` 同时找像素检查和曲线保护。用 `--keys` 先只取入口也可以。
2. 用下面第一行查实际轨道，读取返回的 `revision` 和 `member`。`ai` 以后的相对路径以当前目录为准。本例是脚本生成的 `.out/fox-proof` 里的文件。第二行只读取一次越界最重的时刻和相关参数。
3. 确认目标成员后给现有轨道补两个边界。另存并在相同取景下比较画面，最后用 `issues` 抽查发生变化的峰值。

```powershell
'{"kind":"tracks","clip":"wink","q":"ParamEyeROpen","at":0.5}' | node studio/cli.mjs ai .out/fox-proof/work.json find -
'{"code":"change-spill","at":"peak","params":["blink"]}' | node studio/cli.mjs ai .out/fox-proof/spill.json issues -
'{"kind":"change","at":"peak","params":["blink"]}' | node studio/cli.mjs ai .out/fox-proof/check.json issues -
```

## 一份修改和一份独立的检查

下面的 `do` 请求省略了工作稿的修订号。实际提交请带上刚查到的 `revision`。完整命令由[练习脚本](check-local-repair.py)执行。

```json
{
  "region": [90, 140, 220, 105],
  "keys": {
    "fps": 60, "guard": [19, 41], "clip": "wink", "member": "ParamEyeROpen",
    "params": {"blink": [[30, 0]]}
  },
  "expect": [{"at": 0.5, "values": {"blink": 0.465}}]
}
```

另给 `--audit` 一份 JSON。`keys` 中的时间属于正在编辑的主轴或片段，`--audit` 和 `expect` 以成品主轴为准。片段若有变速、循环或混合，先换算出会受影响的实际出场时间。`expect.at` 和 `do.times` 始终写秒。

```json
{"frames":[0,60],"fps":60,"change":{"only":[20,40],"minPeak":1000,"maxOutside":0}}
```

| 本机结果 | 观察 | 处理 |
| --- | --- | --- |
| 改为 0.15，先看 3 帧 | 数值变化，但指定眼部区域没有达到阈值的画面变化 | `change-missing` 拒写 |
| 改为 0，逐帧看 61 帧 | 第 16–19 帧和第 41–44 帧也变了。第 18 帧影响 8,166 像素 | `change-spill` 拒写。查看 `spill.png` 和报告的局部框 |
| 保持 0，加 `guard` | 只有 27–33 帧产生可测变化，第 30 帧为 6,897 像素。窗外 40 帧均为 0 | 另存 `fixed.json`、`studio.html` 和 `fixed.png` |
| 重开、撤销、重做、交换 | 分别核对两版工程数据。自制 motion3 导出后重新导入，61 帧都未测出差异 | 详见 `again-proof.json`。官方专有模型文件另行验收 |

## 判据与适用范围

- `guard` 是要保住的两个时刻，改键须严格在它们之间。带 `keys.fps` 时按帧，省略按秒。只处理已有非循环数值参数和骨骼 x、y、angle 轨。原曲线跨过边界时在该处求值并保留外侧曲线。用[贝塞尔分段](https://pages.mtu.edu/~shene/COURSES/cs3621/NOTES/spline/Bezier/bezier-sub.html)和[时间曲线](https://www.w3.org/TR/css-easing-1/#cubic-bezier-easing-functions)恢复外侧控制柄。单精度采样轨的边界向改动区间内侧取到可表示时刻。共轴的另一成员、乘法和加法混合轨按原始秒数截取。若其边界和另一把旧键共享单精度时刻，或原曲线无法用单段时间柄表示，会拒绝整批。改用已有键的原始秒数再试。
- `frames` 与 `only` 都含首尾，后者表示允许变化的主轴帧。`minPeak` 规定至少一张窗内画面的变化量，`maxPixels` 限制窗内每一帧，`maxOutside` 限制窗外每一帧，默认 0。整段应保持原样时可写 `{"frames":[0,60],"fps":60,"change":{"maxPixels":0}}`。观看成品时用 `see --compare 旧工程` 并检查 `audit.passed`。修改时用 `do --audit`，失败会阻止写入工程，按要求保留报告和校样。
- 原生校样和 `change` 使用同一取景。省略 `region` 和 `focus` 就保留全幅显示。显式取景只计取景框内的完整像素，哪怕给出的框与工程画幅相同。`watch` 仍独立检查绘片，局部校样不改变它的观测范围。
- `change.pixels` 可指定对比尺寸。这里是局部 420 × 200，框坐标是该图上的像素。比较使用[预乘颜色和透明度](https://www.w3.org/TR/compositing-1/#simplealphacompositing)，任一通道绝对差至少 4 才计入。0 表示在此取景、尺寸、帧率和阈值下未检出变化。几何检查会补查关键时刻和跳变两侧，像素检查只比较指定的整数帧。复核交付物还需看整片、窗外其他区域和目标分辨率。
- 省略 `--sheet` 也能对比，`--report` 才会留下可供 `issues` 取样的完整明细。原生画面按等比居中后的完整像素裁切。开 `change` 时先在透明底比较，再按校样设置合成底色。白色部件消失也能计入。使用本机专属画面页时，两版共用同一份可信 `--stage`，各起独立页面。几何仍按工程本身求值，画面按该页实际输出比较。
- `result.json` 保留 12 次 CLI 操作，包含两次故意失败、查错、保存、撤销、重做与动作交换复验。该次命令及输入 2,167 字节、回执 4,096 字节，以 `o200k_base` 分别为 696 和 1,402 个词元。成功保存那一次为 184 和 285。练习初始化、脚本开发、原理查阅、看图和本机生成的媒体不计入该口径。复跑过程无需界面操作或回传 SVG 路径。
