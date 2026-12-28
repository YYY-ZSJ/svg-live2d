export const psdHelp={
  usage:'node studio/cli.mjs psd 分层.psd [筛选JSON|文件|-] --assets 解码目录 [--base 已绑定工程] [--out 新工程] [--sheet 编号.png] [--report 详情.json]',
  read:'已有 PSD 工程可直接 psd 工程.json [筛选] --sheet 编号.png。省略 --out 只试放。输出用新文件。支持 RGB 8 位 PSD。',
  select:'region:[左,上,宽,高]、inside、owner、ids、bound、q、status、cursor、limit≤24。编号图将静止整图与单层原料分开，按 ID 绑定。筛选不改变导入范围。',
  update:'--base 默认保留几何、层序和显隐。可选 keep、remap、geometry、order、style。status=changed 查看变动。新稿缺失的层仍保留。用 ai 工程 see 或 do 核对动作。',
  examples:[{region:[20,50,180,110],limit:8},{remap:{'psd-9':'psd-8'},keep:['psd-6']}]
};
