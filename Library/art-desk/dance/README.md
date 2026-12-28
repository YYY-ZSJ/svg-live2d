# 踏风

[进入练习](../index.html#dance) · [原画](base.svg) · [完整配方](answer.json) · [编辑工程](editor.html) · [工程文件](project.svgrig.json)

看鞋底支撑与透明边缘。原片保留纸底，改稿可检查裙白和鞋白。

原画为 hotta 的 [A Girl Dancing](https://openclipart.org/detail/321883)，来自 [Openclipart CC0 1.0](https://openclipart.org/share)。原画 SHA-256 为 `c94d14d21205f4d78d2f72e18c3ff25061e2d276473dbb5d9f68ed88b014475c`。

## 从原画复做

在套件的 Library 目录执行下列命令。原画已附在目录内，无需联网。输出文件名请保持空闲。

```powershell
node ../Studio/source/studio/cli.mjs ai art-desk/dance/base.svg do art-desk/dance/answer.json --out dance-start.svgrig.json --html dance-edit.html --brief
```

## 只改一处

[改前](project.svgrig.json) · [改后](variant.svgrig.json) · [局部查询](query.json) · [修订配方](repair.json)

改前稿是 `project.svgrig.json`。原画重建产生 `project.svgrig.json`。人像的重建配方已带睫线修订，其他四例重建后停在改前状态。

```powershell
node ../Studio/source/studio/cli.mjs ai art-desk/dance/project.svgrig.json find art-desk/dance/query.json
node ../Studio/source/studio/cli.mjs ai art-desk/dance/project.svgrig.json do art-desk/dance/repair.json --out dance-fixed.svgrig.json --brief
```

[制作记录与原始试验说明](../../../Studio/source/studio/examples/artist-dance/README.md)保留原作者的工作目录约定。本页的命令按套件布局编写。
