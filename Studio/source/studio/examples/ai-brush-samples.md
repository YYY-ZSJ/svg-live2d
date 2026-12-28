# 快划过两处折角，保留笔迹和压力

上衣与裙身共用七个腰缝截点。把两端和中间的来源主导权提到 1，其他四点保留 0.5。快划时先离开腰缝，再回到正中，最后从另一侧绕出。按下和抬起之间的直线会漏掉中点。

## 同一笔的两种入口

在源码仓库根目录用 PowerShell 7 运行，输出文件请用新名字。试件来自[分片百褶裙](../test_modeling_seam_fixture.mjs)，坐标使用上衣的静止材料空间。

```powershell
node --input-type=module -e "import {seamFixture,seamRule} from './studio/test_modeling_seam_fixture.mjs';import {writeFileSync} from 'node:fs';const m=seamFixture();m.rig.sharedEdges=[seamRule];writeFileSync('waist.json',JSON.stringify(m),{flag:'wx'})"
node studio/cli.mjs ai waist.json do '{"weights":{"seam":{"id":"waist","brush":{"field":"priority","path":[[-36,2],[-24,-11],[0,-4],[24,-11],[36,1]],"radius":4,"value":1}}}}' --brief --out priority.json
```

只试算时去掉 `--out priority.json`。本次保存有 1 条命令，7 个截点中改了 3 个。91 个采样时刻的翻面、未解决项和缝隙均为 0。按 `o200k_base` 计，紧凑 JSON 请求 51 词元，`--brief` 回执 99 词元，不含命令行、换行和制备试件。重开后一次撤销还原整条旧接缝，重做恢复双向胶合。

在编辑器打开原试件，选建模类别「两片共享边」中的 `waist`，在「绑定两片表面的共享边」用胶合笔刷「本侧主导权」，半径 4、数值 1。依次经过来源网格顶点 14、8、17、12、20。检查「来源主导权」得到 `[1,0.5,0.5,1,0.5,0.5,1]`，再保存共享边。按住时按 Esc 会恢复落笔前的字段和双向开关。

## 输入与校样

- [W3C Pointer Events 的合并事件规则](https://www.w3.org/TR/pointerevents3/#coalesced-events)允许浏览器把多次采样合成一次移动。收到子采样时按序用整批坐标，每批只读一次画布变换。没有子采样时使用原事件。如果系统没有提供拐点，应用无法恢复它们。
- 本地用无 GPU 的 Chrome 和 CDP 虚拟笔在原生输入队列重放同一折线，主线程忙约 130 毫秒时，4 次移动合成 1 个含 4 份采样的移动事件。控制格快慢两笔的最大局部位移差从 8.04776 降到 0，格点 6 和 8 均命中。上述腰缝的七个值也完全一致。模拟触摸逐点移动，关闭合并事件接口前后格点差为 0。没有测试实体数位板或固定硬件刷新率。
- [三层袖片](../test_weight_stroke_browser.py)用虚拟笔从 0.875 降到 0 再升到 0.5，目标权重 0.8。笔尖接触中的零压用于收笔，抬笔归零时沿用最后一次接触的力度。较近的零压会清掉之前的高压预览。等距重描仍保留更强一笔。锁点 22 和固定点 32 不移，三层只产生一次历史。
- [浏览器回归](../test_brush_samples_browser.py)用真实鼠标 4 步、20 步和显式构造的一批移动对照，避免依赖机器负载。推拉、膨胀、平滑的最大格点偏差均小于 0.0001，另检查取消、接缝下载、复开与撤销重做。

```powershell
Set-Location studio
python -B -X utf8 -m unittest test_brush_samples_browser test_weight_stroke_browser test_warp_browser
```
