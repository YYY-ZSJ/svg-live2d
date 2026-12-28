# 一次写完一排接缝

给[袖带返修](ribbon.md)的 `tail.json` 复查 13 个穿口点和 3 个带尾点。把[长声明](ribbon-audit.json)换成[两组坐标](ribbon-audit-short.json)，不必改工程。以下命令在仓库根目录执行。

```powershell
$e='studio/examples/find-unmatte'
node studio/cli.mjs ai tail.json see --audit "$e/ribbon-audit-short.json" --report check.json --brief
'{"id":"seam6","at":0.5}' | node studio/cli.mjs ai check.json issues -
```

在 `contacts` 里，单个接触点照旧写。共用两端的多个点可写成一组。

```json
{"id":"tip","a":{"target":"ribbon"},"b":{"bone":"tie"},"points":[[184,163,-22,72],[208,148,2,57],[232,163,26,72]]}
```

- 每行 `[x,y]` 表示两端使用相同数值，每行 `[ax,ay,bx,by]` 则分别给 a 和 b。每组统一行宽。`target` 在源图元局部取点，`bone` 在骨局部取点，`{"world":true}` 表示静止的舞台坐标。同一数值在不同坐标系里未必重合。
- 此处生成 `tip0`、`tip1`、`tip2`。编号从零起，按行序，不去重。单点名、组名、生成名都不能相撞。组内共用可选的 `tolerance`，仍以 SVG 单位计。需要不同名字或逐点容差时保留单点写法。
- 旧版 Studio 继续用长声明。新版的 `see`、`do` 和浏览器内的 `studio.auditMotion` 都接受这两种写法。

## 验收和首次输入成本

`node --test studio/test_audit_contacts.mjs` 直接对照两份脚本。另用离线 Chrome 159.0.8154.113 实跑，37 帧 × 16 点逐项一致。成功时成稿、审片报告、双底图逐字节相同。将返修中笔半径改为 25，两版都检出 94 项并拒绝写入，失败图和报告也逐字节相同。按 `{"id":"tip2","at":"peak"}` 查询均定位到 0.5 秒，误差 23.95031584，两端为绶带局部 [232,163] 和骨局部 [26,72]。故意漏掉这一行最后一列，CLI 在出图前指出 `audit.contacts[1].points[2]`，无文件写出。

| 首次提交 | 长写输入 B / token | 短写输入 B / token | 两版回执 B / token |
| --- | ---: | ---: | ---: |
| 审片 JSON 本身 | 1599 / 548 | 366 / 145 | — |
| 只查 `see --audit - --brief` | 1665 / 570 | 432 / 167 | 106 / 37 |
| 内联返修 `do` 并交付双底图、报告和工程 | 2605 / 884 | 1372 / 481 | 462 / 162 |
| 笔半径 25 的失败返修 | 2609 / 884 | 1376 / 481 | 1331 / 467 |

使用 `verify_cli_cost.py` 的 `Calls`，按 UTF-8 和 o200k_base 实测。首次提交均将紧凑的审片 JSON 从 `--audit -` 送入标准输入。`do` 的返修请求内联，其他参数相同。每一行独立计量，包含完整坐标，不计读文件的便利、图像识别和选点思考。
