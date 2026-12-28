export const assetHelp={
  usage:['asset formats [import|export]','asset help 格式 [import|export]',
    'asset 文件 [主题]','asset plan 工程 外部文件 [选项] [主题]',
    'asset plan-export 工程 格式 [选项] [主题]',
    'asset import 工程 外部文件 新工程 [选项]','asset export 工程 格式或auto 新文件 [选项]'],
  query:'主题为 params、textures、sequences、clips、events、issues，可接关键词或 -、条数、起点。默认 5 行，按 next 续查。plan 仅查 params 和 issues。',
  notes:'选项可为 JSON 文件、内联对象或 --stdin。路径相对工作目录。预演不写文件。issues 含全部提示数。设 requireClean:true 可在有提示时拒写。正式写入仅限新文件并回读。auto 按输出扩展名识别。',
  examples:['asset actor.atlas textures 袖口 2','asset plan face.json look.motion3.json issues','asset plan-export edit.json motion3 issues']
};

const common=['motion3','exp3','cdi3','physics3','pose3','bindings'];
const available=['spine',...common,'zip'];
const files={spine:'.spine.json',zip:'.zip',model3:'.model3.json',atlas:'.atlas',studio:'.json'};
const binary=['moc3','cmo3','skel'];
const codes={spine:'spine-4.2',zip:'cubism-assets',model3:'cubism-model3',atlas:'spine-atlas'};
const names=[...available,'model3','atlas','studio',...binary];
const code=key=>codes[key]??(common.includes(key)?'cubism-'+key:key);
const suffix=key=>files[key]??(common.includes(key)?'.'+key+'.json':'.'+key);

const directions={
  import:[...available,'model3'],export:available,inspectOnly:['atlas','studio'],unsupported:binary
};
function direction(name){
  if(name!=='import'&&name!=='export')throw Error('方向可选 import 或 export');
  return name;
}

export function assetFormats(side){
  return side?{[direction(side)]:directions[side]}:{...directions,help:'asset help 格式 [import|export]'};
}

function keyOf(value,bySuffix=false){
  const name=value.toLowerCase();
  if(!bySuffix){
    const exact=names.find(k=>name===k||name===code(k));
    if(exact)return exact;
  }
  if(name.endsWith('.atlas.txt'))return 'atlas';
  return names.find(k=>k!=='studio'&&name.endsWith(suffix(k)));
}

export function outputFormat(value,bySuffix=true){
  const key=keyOf(value,bySuffix);
  if(available.includes(key))return code(key);
  const error=Error(key?key+' 不支持导出':'无法判断导出格式。请使用 .spine.json、.motion3.json、.exp3.json、.cdi3.json、.pose3.json、.physics3.json、.bindings.json 或 .zip');
  error.at='asset.format';error.hint=key?'请查 asset help '+key:'请查 asset formats export';
  throw error;
}

const guide={
  spine:{
    import:{options:{origin:[320,420],animation:false,skin:'default',attachments:{headSlot:{face:'mask'}}},
      note:'4.2 骨架 JSON。自动关联同名图集，atlas 可填相对骨架的文件名或 false。animation:false 保留已有主轴，片段按名导入。'},
    export:{options:{origin:[320,420],animation:'turn'},mixed:{animation:'take',bake:{events:true,slots:['sleeve'],orders:true,bones:['arm'],deforms:['blue'],fps:30,boneTolerance:.01,tolerance:.001}},
      note:'骨架 JSON，单根骨，meshBounds。bake 合入主轴 events 事件、slots 附件与双色/透明度、orders 绘序、bones 骨、deforms 修形。bones:true 合入混合骨与滑块姿态，保留直轨，数组点选。fps 用于骨和修形。boneTolerance 为世界骨轴画布距离，tolerance 为修形局部偏移。snapSteps:true 允许单精度对齐。clips 查秒数和键数、sequences 查换图和色键、events 查同刻触发。'},
    losses:'图集、图片、声音另备。issues 查重名，原激活动作由同名主轴回写。末段可补保持键，纯事件或复位需真实尾键。绘序需完整槽组，换装用基础附件名。sRGB 8 位，独立透明度。滑块换装或连续重叠换装先转直轨。'
  },
  motion3:{
    import:{options:{id:'turn',map:{ParamAngleX:{target:'yaw',source:[-30,30],range:[-1,1]}},layer:'look',start:0},
      note:'省略 layer 只建片段。groups 可给 EyeBlink、LipSync 成员。共用 blink 时列出两眼 ID。plan 的 params 查 effect 叠加、fromEffect 取组值及 other 对侧。find 的 tracks 查 member，motion-key 指定 member 可单改一眼。map 条目用 false 跳过。'},
    export:{options:{id:'turn',map:{yaw:'ParamAngleX'},splitEffects:true},
      mixed:{bake:{from:0,to:2,channels:['blink','open'],fps:60,tolerance:.001,face:true}},
      note:'选片段 id、main:true 主轴直轨或 bake:true 完整混合。bake 可用 mixed 示例选区，face 按已知量程反算标准 ID。map 只改 ID。'},
    losses:'主轴直轨不含混合层和物理。bake 仅写最终参数与事件文本，按有限采样校验。共用眼轴烘焙后失去分侧差异，交还两眼请导出命名片段。骨属性、原声另备。'
  },
  exp3:{
    import:{options:{id:'smile',duration:1,map:{ParamSmile:'smile'}},note:'表情生成片段。按需设置 layer、start、fadeIn、fadeOut。'},
    export:{options:{id:'smile',time:.4},note:'按片段秒数采样。指定 main:true 并去掉 id 改取主轴直轨。'},
    losses:'仅写静态表情值，时间曲线和事件不随表情导出。'
  },
  cdi3:{
    import:{options:{parameters:{ParamAngleX:{min:-30,max:30,default:0}}},note:'同名或用 map 对应。缺范围的条目用 plan 的 params 查找。'},
    export:{note:'输出参数、分组和部件的显示信息。'},
    losses:'显示信息未提供真实控制范围、网格和关键形。只补有依据的范围。'
  },
  physics3:{
    import:{options:{prefix:'hair_'},note:'将可转换的物理设置映射为二维摆链。'},
    export:{options:{ids:['sway']},note:'用 ai 工程 find {"kind":"pendulums"} 核对二维摆链 ID。'},
    losses:'按小角度频率和阻尼近似。单轴弹簧、大角度及外力响应需要复查。'
  },
  pose3:{
    import:{options:{map:{PartA:'open'},parts:{PartA:'palm'}},note:'map 指向参数，parts 指向 SVG 部件。'},
    export:{options:{map:{open:'PartA'},poseFade:.4},note:'导出部件组与跟随关系。'},
    losses:'核对未绑定的部件和不同组的过渡时长。'
  },
  bindings:{
    import:{options:{applyPose:true,label:'原始姿态'},note:'可用 bookmark:false 取消书签。'},
    export:{note:'写出 Studio 参数快照，包含已知范围和当前值。'},
    losses:'只含控制信息，不包含原画网格与变形器。'
  },
  model3:{
    import:{options:{prefix:'take_'},note:'使用清单和同目录内允许读取的 JSON。可指定 map、groups 和 parameters。'},
    losses:'二进制模型、纹理和音频只登记引用。需要可编辑的动作、表情和参数时，导出请选择 zip。'
  },
  zip:{
    import:{options:{prefix:'take_'},note:'读取 Studio 的可读 JSON 迁移包。用 issues 查 physics3 外改，默认保留原生链。按组采用标准近似可选 physics3:["Ring"]。'},
    export:{options:{ids:['turn','smile']},note:'按需限制片段。包含可迁移的显示信息、动作、表情、姿态与物理。'},
    losses:'包内仅含 Studio 约定的 JSON。专有模型本体、原画和声音需另备。'
  },
  atlas:{note:'仅可查 textures、sequences 或 issues。导入选 Spine 4.2 骨架 JSON，用 atlas 指定图集。'},
  studio:{note:'作为 plan、import 和 export 的工程参数。直接查 params、clips、events、textures 或 sequences。events 的 first 是主轴首次命中的秒数。'}
};

export function assetGuide(name,side){
  if(!name)return assetHelp;
  const key=keyOf(name);
  if(!key)throw Error('未识别的格式。用 asset formats 查看方向');
  if(side)direction(side);
  const row=guide[key]??{note:'不直接读取或写出专有二进制。请提供已有的可读 JSON 或参数快照。'};
  const result={format:key,file:suffix(key)};
  for(const mode of side?[side]:['import','export'])result[mode]=row[mode]??false;
  if(row.losses)result.losses=row.losses;
  if(row.note)result.note=row.note;
  return result;
}
