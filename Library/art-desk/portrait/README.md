# 听见了

[进入练习](../index.html#portrait) · [原画](base.svg) · [完整配方](answer.json) · [编辑工程](editor.html) · [工程文件](project.svgrig.json)

放大 1.29 秒的闭眼线，检查上眼睑收合后的浅色缺口。

原画为 molumen 的 [Woman face](https://openclipart.org/detail/338832)，来自 [Openclipart CC0 1.0](https://openclipart.org/share)。原画 SHA-256 为 `fb01a02a3ddfdfdbf5a16169511bc0fc641f693b69750f2437b546471d4ffa8a`。

## 从原画复做

在套件的 Library 目录执行下列命令。原画已附在目录内，无需联网。输出文件名请保持空闲。

```powershell
node ../Studio/source/studio/cli.mjs ai art-desk/portrait/base.svg do art-desk/portrait/answer.json --out portrait-start.svgrig.json --html portrait-edit.html --brief
```

## 只改一处

[改前](variant.svgrig.json) · [改后](project.svgrig.json) · [局部查询](query.json) · [修订配方](repair.json)

改前稿是 `variant.svgrig.json`。原画重建产生 `project.svgrig.json`。人像的重建配方已带睫线修订，其他四例重建后停在改前状态。

```powershell
node ../Studio/source/studio/cli.mjs ai art-desk/portrait/variant.svgrig.json find art-desk/portrait/query.json
node ../Studio/source/studio/cli.mjs ai art-desk/portrait/variant.svgrig.json do art-desk/portrait/repair.json --out portrait-fixed.svgrig.json --brief
```

[制作记录与原始试验说明](../../../Studio/source/studio/examples/artist-portrait/README.md)保留原作者的工作目录约定。本页的命令按套件布局编写。
