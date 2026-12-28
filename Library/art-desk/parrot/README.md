# 枝头侧听

[进入练习](../index.html#parrot) · [原画](base.svg) · [完整配方](answer.json) · [编辑工程](editor.html) · [工程文件](project.svgrig.json)

看 0.38 秒的眼圈和 1.73 秒收翼时的枝条，检查停栖点。

原画为 j4p4n 的 [Parrot Colour](https://openclipart.org/detail/302549)，来自 [Openclipart CC0 1.0](https://openclipart.org/share)。原画 SHA-256 为 `741ec355536c1eba84a3d8e099b766eec5e07d5ba4695de42bea27f160090f4a`。

## 从原画复做

在套件的 Library 目录执行下列命令。原画已附在目录内，无需联网。输出文件名请保持空闲。

```powershell
node ../Studio/source/studio/cli.mjs ai art-desk/parrot/base.svg do art-desk/parrot/answer.json --out parrot-start.svgrig.json --html parrot-edit.html --brief
```

## 只改一处

[改前](project.svgrig.json) · [改后](variant.svgrig.json) · [局部查询](query.json) · [修订配方](repair.json)

改前稿是 `project.svgrig.json`。原画重建产生 `project.svgrig.json`。人像的重建配方已带睫线修订，其他四例重建后停在改前状态。

```powershell
node ../Studio/source/studio/cli.mjs ai art-desk/parrot/project.svgrig.json find art-desk/parrot/query.json
node ../Studio/source/studio/cli.mjs ai art-desk/parrot/project.svgrig.json do art-desk/parrot/repair.json --out parrot-fixed.svgrig.json --brief
```

[制作记录与原始试验说明](../../../Studio/source/studio/examples/artist-parrot/README.md)保留原作者的工作目录约定。本页的命令按套件布局编写。
