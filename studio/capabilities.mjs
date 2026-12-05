import {modelingCollections} from './modeling-check.mjs';

// The catalog describes the public operation and its input, not the document's current selection.
const groups=[
  ['工程','project.set: title?, view?','batch: commands[]','undo','redo','pose: values','surface-depth: id value','track: name keys'],
  ['矢量','create: tag id parent? attrs? text? before?','delete: id','duplicate: id newId?','group: members id','ungroup: id','reorder: id before?','reparent: id parent before? keepLocal?',
    'point: id index x y','arc: id segment rx ry rotation large sweep','attr: id name value','transform: id value','text: id value','style: id name value','stylesheet: id value','gradient.set: id type units? spread? coords? transform? href? stops? target? paint?','gradient-stop: id index action offset? color? opacity?'],
  ['布局','selection.move: ids dx dy','selection.align: ids edge relativeTo?','selection.distribute: ids axis','transform.pivot: id x? y? space? clear?','transform.around: id angle? scaleX? scaleY? dx? dy? space?'],
  ['裁剪与蒙版','stencil.set: id kind units? maskType? region? clip? shape? target?','stencil.apply: id target'],
  ['路径拓扑','path.split: id segment t?','path.deleteNode: id segment','path.open: id segment','path.close: id segment','path.break: id segment','path.join: id segment otherSegment','path.boolean: ids operation tolerance? fillRules?'],
  ['参数映射','driver.set: target source keys','driver.remove: target'],
  ['绑定','param.set: id value initial?','param.remove: id','binding.fitEye: value','binding.set: kind value','binding.rebind: kind id rest?','binding.remove: kind id'],
  ['建模',...Object.keys(modelingCollections).flatMap(name=>[name+'.set: value',name+'.remove: id']),
    'deformer.key: id at value','deformer.reparent: id parent keepWorld?','deformer.bind: id target bounds? cols? rows?','skeleton.reparent: id parent keepWorld?','constraint.move: id index','form.key: id at value','form.transfer: id source from at mirror? weight? vertices? vertexMap?','skin.auto: value bounds','skin.weight: id bone weight vertex?',
    'skin.topology: id action triangle? edge? weights? t? vertex? to? posed?','skin.rebind: id bounds? reweight?','skin.brush: id bone path radius weight mode? strength? falloff?','skin.lock: id bone locked vertices?','curve.fromSpine: value','slot.select: id choice','outfit.use: ids'],
  ['时间轴','motion-settings: duration? loop?','motion-key: name time value curve? clip?','motion-key-move: name time to clip?','motion-key-remove: name time clip?',
    'motion-clip: id duration? label? tracks? events?','motion-clip-remove: id','motion-layer: id clip start? end? offset? rate? weight? mode? fadeIn? fadeOut? loop? enabled? eventMinWeight?','motion-layer-move: id to','motion-layer-remove: id',
    'motion-event: id time name? payload? clip?','motion-event-remove: id clip?','expression-set: id values label?','lip-sync: id parameter uri settings? closed? open? sha256?'],
  ['惯性','physics-group: id inputs? label? enabled? strength? strengthParameter?','physics-group-remove: id',
    'physics-set: id target? driver? group? weight? root? tip? kind? gain? frequency? damping? limit? initial? anchor?','physics-remove: id'],
  ['材质动画','material-set: id owner value clip?','material-key: id owner at value clip?','material-remove: id owner clip?'],
  ['骨与附件属性帧','property-set: id value clip?','property-key: id time value? curve? remove? clip?','property-remove: id clip?'],
  ['结构和显露','structure.analyze','structure.import: value','structure.part: id targets kind axis? owner? note?','structure.confirm: id value note?','structure.reject: id note?','structure.connection: id status note?',
    'structure.bind: id parameter? control?','exposure.apply: candidate note','exposure.remove: id','view.apply: id reference parent parameter limit pairs maxError note mode? before? expectReferenceFingerprint?','view.remove: id keepRange?'],
  ['资源和交换','resource-set: uri mime data sha256?','resource-remove: uri','resource-attach: id uri','interop.meta: format value']
];
const sessionOps={'selection.set':'ids point? expectSelectionSequence?','transport':'time playing mode?'};
const visionOps={'structure.vision':'','structure.fromRaster':'title data maxSide?','structure.reviewPaint':''};
export function capabilities(mode='file',op) {
  if(!['file','editor','player','live'].includes(mode))throw Error('未知运行模式');
  const commands=groups.flatMap(([group,...specs])=>specs.map(spec=>{
    const [name,args='']=spec.split(': ');
    return {op:name,group,fields:args?args.split(' '):[],scope:'document',entry:mode==='file'?'apply':mode==='live'?'/api/command':'studio.dispatch'};
  }));
  for(const [name,args] of Object.entries(sessionOps)){
    if(name==='transport'&&mode!=='live')continue;
    commands.push({op:name,group:'工作区',fields:args.split(' '),scope:'workspace',entry:mode==='live'?'/api/command':mode==='file'?'apply':'studio.dispatch'});
  }
  if(mode==='live')for(const [name,args] of Object.entries(visionOps))commands.push({op:name,group:'视觉候选',fields:args?args.split(' '):[],scope:'analysis',entry:'/api/command',requires:'本地 Python、模型权重与 Chrome'});
  if(op!==undefined){
    const match=commands.find(c=>c.op===op);
    if(!match)throw Error('当前模式未提供命令 '+op);
    return match;
  }
  return {apiVersion:1,projectVersions:[1,2],mode,commands,queries:mode==='live'?['/api/state','/api/project','/api/object?id=','/api/layers','/api/selection','/api/recovery','/api/events','/api/properties?time=','/api/physics?time=','/api/diagnostics','/api/review-structure?id=','/api/capabilities']:
    mode==='file'?['info','inspect','layers','selection','box-selection','points','resources','sample','properties','physics','events','fingerprint','observe','export-media','review-structure','diagnostics','capabilities']:
    ['snapshot','inspect','layers','getSelection','boxSelection','resources','reviewStructure','exposure','forecastView','eventsBetween','propertiesAt','physicsAt','observe','benchmark','exportMedia','audioState','assessment','diagnostics','capabilities']};
}
