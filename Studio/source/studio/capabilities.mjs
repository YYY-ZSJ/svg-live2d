import {bindingTypes} from './rig-check.mjs';
import {modelingCollections} from './modeling-check.mjs';

// The catalog describes the public operation and its input, not the document's current selection.
const groups=[
  ['参数管理','param.rename: map','param.group: id label? members? remove?','param.bookmark: id label? values? remove?'],
  ['工程','project.set: title? view?','batch: commands[]','undo','redo','pose: values','surface-depth: id value','track: name keys'],
  ['矢量','identify: parent? at[] tag id','create: tag id parent? attrs? text? before?','delete: id','duplicate: id newId?','group: members id splitRuns?','ungroup: id','reorder: id before?','reparent: id parent before? keepLocal?',
    'point: id index x y','arc: id segment rx ry rotation large sweep','attr: id name value','transform: id value','text: id value','style: id name value','stylesheet: id value','gradient.set: id type units? spread? coords? transform? href? stops? target? paint?','gradient-stop: id index action offset? color? opacity?'],
  ['布局','selection.move: ids dx dy','selection.align: ids edge relativeTo?','selection.distribute: ids axis','transform.pivot: id x? y? space? clear?','transform.around: id angle? scaleX? scaleY? dx? dy? space?'],
  ['裁剪与蒙版','stencil.set: id kind units? maskType? region? clip? shape? target?','stencil.apply: id target'],
  ['路径拓扑','path.split: id segment t?','path.deleteNode: id segment','path.open: id segment','path.close: id segment','path.break: id segment','path.join: id segment otherSegment','path.boolean: ids operation tolerance? fillRules?'],
  ['参数映射','driver.set: target source keys','driver.remove: target'],
  ['绑定','param.set: id value initial?','param.remove: id','binding.fitEye: value? id?','binding.set: kind value','binding.rebind: kind id rest? sourceIds?','binding.remove: kind id'],
  ['建模',...Object.keys(modelingCollections).flatMap(name=>[name+'.set: value',name+'.remove: id']),
    'deformer.grow: id left? right? top? bottom?','deformer.brush: id at center? path? radius mode? delta? strength?','deformer.key: id at value','deformer.reparent: id parent keepWorld?','deformer.bind: id target bounds? cols? rows?','skeleton.reparent: id parent keepWorld?','skeleton.chain: ids points parent?','constraint.move: id index','form.key: id at value','outline.key: id at value','source.reimport: svg remap? regroup? skip? accept? keepSpace? name?','form.corners: ids refresh? lock? unlock?','form.influence: id parameter range','form.transfer: id source from at mirror? weight? vertices? vertexMap? material? maxDistance?','skin.auto: value bounds mesh? localToRoot? bones? influences? falloff? cols? rows?','skin.weight: id bone weight vertex?',
    'skin.topology: id action triangle? edge? weights? t? vertex? to? posed? bounds?','skin.retopology: id mesh maxDistance? maxError? preserveMotion?', 'skin.rebind: id bounds? reweight? localToRoot? bones? influences? falloff?','skin.bindRegions: id target fixedBone regions note frame? replace? expectSourceFingerprint? render?','skin.brush: id bone path radius weight mode? strength? falloff? feather? pressures? keepPins?','skin.lock: id bone locked vertices?','curve.fromSpine: value spineSource? fit? fitTargets? localToRoot?','slot.select: id choice','outfit.use: ids'],
  ['时间轴','motion-settings: duration? loop? reset?','motion-key: name time value curve? clip? member?','motion-key-move: name time to clip? member?','motion-key-remove: name time clip? member?','motion-bake: id frames? channels? bones? springs? space? fps? from? to? tolerance? boneTolerance? label?','viseme-bake: id cues channels? duration? label? transition?','motion-range: from to end start? clip? rows? items? resize? copy? reverse? mirror? fit? targetClip? target? targets? replace? curve? maxDistance? bones?','motion-keys-shift: items dt dv? clip?',
    'motion-keys-remove: items clip?', 'motion-keys-paste: block time clip? replace?',
    'motion-clip: id propertyTracks? duration? label? tracks? events? mix? performance? baked?','motion-clip-remove: id','motion-layer: id clip start? end? offset? rate? weight? mode? fadeIn? fadeOut? fadeCurve? loop? enabled? eventMinWeight? volume? pan? muted? drivePendulums?','motion-layer-move: id to','motion-layer-remove: id',
    'motion-event: id time name? payload? clip?','motion-event-remove: id clip?','expression-set: id values label?','audio-clip: id uri label? sha256?','lip-sync: id parameter uri settings? closed? open? sha256?'],
  ['惯性','physics-group: id inputs? label? enabled? strength? strengthParameter?','physics-group-remove: id',
    'physics-set: id target? driver? group? weight? root? tip? kind? gain? frequency? damping? limit? initial? anchor?','physics-remove: id'],
  ['材质动画','material-set: id owner value clip?','material-key: id owner at value clip?','material-remove: id owner clip?'],
  ['骨与附件属性帧','property-set: id value clip? vertex?','property-key: id time value? curve? remove? clip? vertex?','property-remove: id clip?'],
  ['结构和显露','structure.analyze','structure.strokeImport: value','structure.bindSourceStroke: id target root parameter? gain?','structure.import: value','structure.applyPaintSuggestions: value parts','structure.paintWitness: value? sample? kind note? id?','structure.nativeImport: value','structure.nativeReview: id status note? basis?','structure.bindOrder: id basis value','crossing.coverage: id value','structure.part: id targets kind axis? owner? note? reviewer?','structure.confirm: id value note? reviewer?','structure.reject: id note? reviewer?','structure.connection: id status note? reviewer?','structure.bindContact: id target replace binding note owner?',
    'structure.nativePairImport: value','structure.ridgeReview: value? id? decision note','structure.ridgePaintImport: value','structure.spanReview: value? id? decision? note? remove?','structure.pairMaterials: id evidence targets note',
    'structure.limbImport: value','structure.limbJoint: name xy note?','structure.bindLimb: target replace note segment? kind? bone? parameter? part? reviewAlternative? pin?','structure.bindFootRegions: id note target? roots?','structure.bindFootStack: side parts note parameter?','structure.attachFootStack: side parts seam depth note shared?',
    'structure.bind: id parameter? control? parentBone? gain? spine? widths? caps?','structure.bindInk: evidence selections note','structure.unbindInk: id','structure.bindConnection: id root? parameter? tolerance? gain? materialsOnly? axis? axisNote?','structure.addContinuation: ends note handles?','exposure.apply: candidate note','exposure.remove: id','exposure.saveStudy: rule','exposure.removeStudy: id','view.key: id at value surface? axes? pivot?','view.apply: id reference parent parameter limit pairs maxError note mode? before? expectReferenceFingerprint?','view.remove: id keepRange?'],
  ['资源和交换','resource-set: uri mime data sha256?','resource-remove: uri','resource-attach: id uri','interop.meta: format value']
];
const sessionOps={'selection.set':'ids point? clipInstance? expectSelectionSequence?','transport':'time playing mode?'};
const visionOps={'structure.ridgePaint':'review','structure.surfaceSpan':'points pixelSize?','structure.rgbPairs':'pixelSize? point? method?','structure.measurePairMaterials':'connection pixelSize?', 'structure.nativePairs':'foreground? whole? pixelSize? view? authoredOutlines?',
  'structure.motionTargets':'kind region limit?','structure.sampleSource':'points pixelSize? islands?','crossing.measureCoverage':'rule width height','structure.footwearReview':'','structure.limbMeasure':'terminals? points? localSpan? visibleOverlap?','structure.vision':'hairMode?','structure.animeVision':'hairMode?','structure.animeRefine':'withoutExpert? fusion? part? region? direction?','structure.inkMeasure':'owner polygon? targets? side? useDrawnRegion?','structure.fromRaster':'title data maxSide? fusion?','structure.reviewPaint':'method?','structure.nativeMeasure':'materials? borderDepth? side?'};
const browserQueries=['snapshot','inspect','source','layers','getSelection','boxSelection','clipContours','resources','replay','replayIdentity','auditMotion','reviewStructure','sourceStroke','exposure','forecastView',
  'eventsBetween','propertiesAt','physicsAt','observe','benchmark','rendererState','screenMatrix','toScreen','toLocal','attachment','hitTest','clipTest','exportMedia','audioState','assessment','diagnostics','capabilities'];
const fileQueries=['info','inspect','layers','selection','box-selection','points','resources','sample','properties','physics','events','fingerprint','review-identity','material-input','crossing-coverage',
  'observe','export-media','replay','audit-motion','review-structure','diagnostics','capabilities'];
const httpQueries=['/api/state','/api/project','/api/object?id=','/api/layers','/api/selection','/api/resources','/api/fingerprint','/api/recovery',
  '/api/events','/api/properties?time=','/api/physics?time=','/api/diagnostics','/api/review-structure?id=','/api/capabilities'];
const bindingKinds=Object.keys(bindingTypes);
const operationDetails={
  'structure.bindFootRegions':{requires:'当前源画的独立双侧鞋区与踝点证据，填写复核意见，可指定祖先绘图组或修正的 left/right 静止 SVG 踝点'},
  'structure.bindFootStack':{requires:'同一侧的鞋面候选与已确认踝点，parts 列出明确采用的源部件 ID'},
  'structure.attachFootStack':{requires:'已有同侧踝轴，指定原画固定边、带宽和经核对的共享轮廓'},
  'identify':{requires:'以 find.parts 的父组和 at 定位匿名绘片。只数元素，从 0 开始。核对 tag 与当前修订，根节点省略 parent。'},
  'binding.fitEye':{requires:'传 value 新建眼窗，或只传 id 按当前轮廓重算，替换手工静止线。眼白可用 path、ellipse、circle。'},
  'skin.auto':{requires:'cols、rows 可各用 1 到 32 的格数，或 1 到 31 条严格递增的局部内部分割线。切线不能与 mesh 混用。'},
  'binding.set':{kinds:bindingKinds,requires:'value 使用对应种类的结构；引用的源对象及参数须在该事务中存在'},
  'structure.applyPaintSuggestions':{requires:'当前源画和修订对应的局部归属建议，parts 为核对后采用的部件 ID 列表'},
  'binding.remove':{kinds:bindingKinds,requires:'解除仍依赖该绑定的部件'},
  'binding.rebind':{kinds:['eye','strand'],requires:'已有绑定 ID 和可定位的源静止几何'},
  'form.influence':{requires:'已有修正形与参数轴；range 为 [起点,峰值,终点]，用 null 撤去该轴的限制'},
  'view.key':{requires:'已有表面及参数轴；首次写入指定 surface 和 axes'},
  'motion-range':{requires:'rows 或 items 指定轨道或精确选键，跨片段需 copy，覆盖同帧需 replace'},
  'motion-keys-remove':{requires:'items 精确指定现有键，事件包含 event ID，联动轨禁止留空'},
  'motion-keys-paste':{requires:'block 提供 tracks、propertyTracks、materials 或 events 的原生时间轴片段，首键放置到 time'},
  'motion-keys-shift':{requires:'items 引用所选片段或主轨中现有的参数关键帧'},
  'structure.addContinuation':{requires:'两段已定位的可见发丝端点与局部判断依据，可手工指定两枚 SVG 坐标控制柄'},
  'structure.bindConnection':{requires:'已局部确认的两段发束、可追踪端点及发根侧；按原稿共同拟合材料'},
  'structure.bind':{requires:'已存候选、可用附件轴及源图形'},
  'structure.bindContact':{requires:'已确认当前源部件并列出需替换的蒙皮和曲线 ID，多锚使用材料网格顶点与骨权重'},
  'exposure.apply':{requires:'候选来自当前源指纹，并注明补全依据'},
  'skin.weight':{requires:'已存在的蒙皮与骨 ID'},
  'constraint.move':{requires:'已存在的约束与有效求值位置'},
  'batch':{requires:'非空文档编辑命令列表；历史、工作区和二级 batch 单独调用'}
};

export function capabilities(mode='file',op) {
  if(!['file','editor','player','live'].includes(mode))throw Error('未知运行模式');
  const live=mode==='live',file=mode==='file',entry=file?'apply':live?'/api/command':'studio.dispatch';
  const preview=file?'preview':live?'/api/preview':'studio.previewCommand';
  const commands=groups.flatMap(([group,...specs])=>specs.map(spec=>{
    const [name,args='']=spec.split(': '),history=name==='undo'||name==='redo';
    return {op:name,group,fields:args?args.split(' '):[],scope:'document',entry,preview,
      history:history?'move-cursor':'record',batchable:!history&&name!=='batch',...operationDetails[name]};
  }));
  for(const [name,args] of Object.entries(sessionOps)){
    if(name==='transport'&&!live)continue;
    commands.push({op:name,group:'工作区',fields:args.split(' '),scope:'workspace',entry,preview:null,history:'none',batchable:false});
  }
  if(live)for(const [name,args] of Object.entries(visionOps))commands.push({op:name,group:'视觉候选',fields:args?args.split(' '):[],scope:'analysis',
    entry,preview:null,history:'none',batchable:false,requires:name==='structure.footwearReview'?'当前 SVG 的结构候选、Chrome 及本地 ATR、RTMPose 研究权重':name==='structure.animeVision'?'See-through 19 类本地权重及 Python 环境，SVG 输入需 Chrome':name==='structure.animeRefine'?'当前 SVG 的动漫候选、Python 与 Chrome，可选本机独立解析器':name==='structure.nativeMeasure'?'Python 与 Chrome，深度选项另需本机 depth.onnx 权重':['structure.motionTargets','structure.sampleSource','structure.inkMeasure','structure.reviewPaint','structure.rgbPairs','structure.ridgePaint','structure.surfaceSpan','structure.nativePairs','structure.measurePairMaterials','crossing.measureCoverage'].includes(name)?'Python 与 Chrome 的 SVG 局部观察':'Python 视觉依赖与语义推理权重；SVG 输入还需 Chrome'});
  if(op!==undefined){
    const match=commands.find(c=>c.op===op);
    if(!match)throw Error('当前模式未提供命令 '+op);
    return match;
  }
  const catalog={apiVersion:1,projectVersions:[1,2],mode,commands,queries:file?fileQueries:live?httpQueries:browserQueries,
    guards:{revision:live?'required':'optional',sourceFingerprint:'expectSourceFingerprint',selectionRevision:'expectSelectionSequence'}};
  if(file)return {...catalog,guide:'node studio/cli.mjs ai',tools:['ai','interact','face-plan','scene-plan','asset','binding-brief','binding-plan','new','apply','undo','redo','preview','svg','pack','psd','psd-editor','exposure','sdk','stream','scene','scene-render','render','recover','analyze','analyze-anime','review-anime','review-footwear','review-paint','native-orders','native-pairs','rgb-pairs','ridge-paint','surface-span','pair-materials','limb-ownership','source-stroke','source-samples','motion-targets','ink-companions','serve','live']};
  if(live)return {...catalog,post:['/api/command','/api/preview'],browserQueries};
  return {...catalog,actions:['dispatch','previewCommand','discardPreview','preview','select','setSelection','load','seek','play','pause','setAcceleration']};
}
