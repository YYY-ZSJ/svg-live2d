# 黄铜小钳

[进入练习](../index.html#robot) · [原画](base.svg) · [完整配方](answer.json) · [编辑工程](editor.html) · [工程文件](project.svgrig.json)

看第一次挥钳。上臂与钳口分开控制，局部修订只调整单柄。

原画为 anarres 的 [Friendly robot in yellow](https://openclipart.org/detail/289366)，来自 [Openclipart CC0 1.0](https://openclipart.org/share)。原画 SHA-256 为 `7688d6450ac1dad98b3f54f34217814e8cce567c089c9ebbe2fadfe1df6e85a0`。

## 从原画复做

在套件的 Library 目录执行下列命令。原画已附在目录内，无需联网。输出文件名请保持空闲。

```powershell
node ../Studio/source/studio/cli.mjs ai art-desk/robot/base.svg do art-desk/robot/answer.json --out robot-start.svgrig.json --html robot-edit.html --brief
```

## 只改一处

[改前](project.svgrig.json) · [改后](variant.svgrig.json) · [局部查询](query.json) · [修订配方](repair.json)

改前稿是 `project.svgrig.json`。原画重建产生 `project.svgrig.json`。人像的重建配方已带睫线修订，其他四例重建后停在改前状态。

```powershell
node ../Studio/source/studio/cli.mjs ai art-desk/robot/project.svgrig.json find art-desk/robot/query.json
node ../Studio/source/studio/cli.mjs ai art-desk/robot/project.svgrig.json do art-desk/robot/repair.json --out robot-fixed.svgrig.json --brief
```

[制作记录与原始试验说明](../../../Studio/source/studio/examples/artist-robot/README.md)保留原作者的工作目录约定。本页的命令按套件布局编写。
