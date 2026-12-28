# 一次查几个制作步骤

在仓库根目录运行。先看字段表，再按需要取示例。已知字段时可直接用第二行或第四行。

```powershell
node studio/cli.mjs ai help find --keys + pin --keys + motion --keys + svg --keys
node studio/cli.mjs ai help find table compact parts + motion example timing + pin one parts + svg example note
node studio/cli.mjs ai help keys --keys + timeline --keys + forms --keys
node studio/cli.mjs ai help keys edit curves notes + timeline settings newTake + motion save fresh edit + find query region
```

`+` 两侧留空格。回执按主题分组，每组内容同单查。一个主题只写一次，需要多个字段就接在主题后面。也能混用原生命令和字段表，如 `ai help project.set example + see video + keys --keys`。有一组拼错就报错，修正后整条重试。

只有制作意图时，单用 `ai help --find 改标题` 取可直接试算的 `project.set` 请求，或 `ai help --find 导片` 取 MP4 命令与帧段说明。查帮助不会改动工程或导出文件。

## 已知字段重放

[《借一页月光》首次制作](artist-owl/README.md) 共查了 37 次帮助，请求 601、回执 3,739 词元。第 22、25 次搜骨骼关键帧和 `bone-key` 都没有结果。第 32 次在骨骼键入口上线前缺字段，第 37、41 次再次确认。第 52 次搜导片没有结果，第 55 次遇到模块切换，第 56 次搜标题也没有结果。改用英文 `title` 后还要另查命令。这些历史记录原样保留。

取首次制作第 4–11 和 13–19 次请求，用同一版本 CLI 将上面四行分别拆开、合并运行，逐个主题比较 JSON。仅比较这 15 个已知查询，不推算新的首访总成本。

| 方式 | 调用 | 请求词元 | 回执词元 | 合计 |
|---|---:|---:|---:|---:|
| 逐条 | 15 | 257 | 943 | 1,200 |
| 合查 | 4 | 147 | 974 | 1,121 |

逐项相同。少调用 11 次，请求少 110 词元，回执多 31 词元，合计少 79 词元，约 6.6%。

[计量脚本](../verify_cli_cost.py) 用 `o200k_base`，输入按紧凑参数数组加换行统计，输出取实际 CLI 字节。分组回执多出的主题名和括号也计入。可运行 `node --test studio/test_ai_help_visit.mjs` 验证逐项相等。

安装过 `tiktoken` 且已有对应分词缓存时，可在仓库根目录用 PowerShell 重新计量。帮助会随工具改动，重跑以当前版本为准。

```powershell
@'
from pathlib import Path
import sys, tiktoken
sys.path.insert(0, 'studio')
from verify_cli_cost import Calls
enc = tiktoken.get_encoding('o200k_base')
single, batch = Calls(Path.cwd(), enc), Calls(Path.cwd(), enc)
prefix = 'node studio/cli.mjs ai help '
for line in Path('studio/examples/ai-help-visit.md').read_text('utf-8').splitlines():
    if line.startswith(prefix):
        query = line[len(prefix):]
        expected = {q.split()[0]:single.call('ai','help',*q.split()) for q in query.split(' + ')}
        assert batch.call('ai','help',*query.split()) == expected
for run in (single, batch):
    counts = run.result()
    print(counts['calls'], counts['inputTokens'], counts['outputTokens'])
'@ | python -
```
