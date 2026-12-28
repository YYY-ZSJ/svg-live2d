const sizes = {M:2, L:2, H:1, V:1, C:6, S:4, Q:4, T:2, A:7, Z:0};
const numberPattern = /[-+]?(?:\d+\.\d*|\.\d+|\d+)(?:[eE][-+]?\d+)?/y;
const separator = /[\t\n\r ,]/;
const reflected = (origin, control) => control.map((n,i) => 2*origin[i]-n);

export function pathSegments(d,{sourceCommands=false}={}) {
  if (typeof d !== 'string') throw Error('路径数据必须是字符串');
  if(/(?:^|[mlhvcsqtaz])\s*,|,\s*(?:,|$|[mlhvcsqtaz])/i.test(d))throw Error('路径逗号位置无效');
  const segments = [];
  let i=0, command='', pen=[0,0], start=pen;
  function skip() {while (i<d.length && separator.test(d[i])) i++;}
  function read(flag) {
    skip();
    if (flag) {
      if (d[i]!=='0' && d[i]!=='1') throw Error('椭圆弧标志必须是 0 或 1');
      return +d[i++];
    }
    numberPattern.lastIndex=i;
    const match=numberPattern.exec(d);
    if (!match || !Number.isFinite(+match[0])) throw Error('路径坐标无效，位置 '+i);
    i=numberPattern.lastIndex;
    return +match[0];
  }
  while (true) {
    skip(); if (i>=d.length) break;
    const commandStart=i;
    if (Object.hasOwn(sizes,d[i].toUpperCase())) command=d[i++];
    const valuesStart=i;
    if (!command) throw Error('路径缺少命令，位置 '+i);
    const type=command.toUpperCase(), rel=command!==type;
    if (!segments.length && type!=='M') throw Error('路径必须从 M 或 m 开始');
    const values=Array.from({length:sizes[type]},(_,k)=>read(type==='A' && (k===3 || k===4)));
    if (type==='A' && (values[0]<0 || values[1]<0)) throw Error('椭圆弧半径不能为负');
    const pair=k=>[values[k]+(rel?pen[0]:0),values[k+1]+(rel?pen[1]:0)];
    const previous=segments.at(-1);
    const s={command,type,from:pen,end:null};
    if(sourceCommands)s.raw=command+d.slice(valuesStart,i);
    if(sourceCommands&&type==='M'){s.sourceStart=commandStart;s.sourceEnd=i;}
    switch(type) {
      case 'Z': s.end=start; break;
      case 'H': s.end=[values[0]+(rel?pen[0]:0),pen[1]]; break;
      case 'V': s.end=[pen[0],values[0]+(rel?pen[1]:0)]; break;
      case 'A': s.arc=values.slice(0,5); s.end=pair(5); break;
      case 'C': s.c1=pair(0); s.c2=pair(2); s.end=pair(4); break;
      case 'S': s.c1=previous?.c2?reflected(pen,previous.c2):pen; s.c2=pair(0); s.end=pair(2); break;
      case 'Q': s.q=pair(0); s.end=pair(2); break;
      case 'T': s.q=previous?.q?reflected(pen,previous.q):pen; s.end=pair(0); break;
      default: s.end=pair(0);
    }
    segments.push(s); pen=s.end;
    if (type==='M') { start=pen; command=rel?'l':'L'; }
    if (type==='Z') command='';
  }
  return segments;
}

export function pointList(segments) {
  const original=[], extra=[];
  segments.forEach((s,segment)=>{
    if (s.type==='Z') return;
    for (const role of ['c1','c2','q','end']) {
      if (!s[role]) continue;
      const implicit=(s.type==='S'&&role==='c1') || (s.type==='T'&&role==='q');
      const old=s.command===s.type && !['H','V'].includes(s.type) && !implicit;
      const [x,y]=s[role];
      (old?original:extra).push({x,y,cmd:s.command,kind:role==='end'?'point':'handle',segment,role});
    }
  });
  return original.concat(extra);
}

// Original absolute coordinate pairs keep their v1 indices. Other handles also have a segment/role address.
export function pointsOf(d) {return pointList(pathSegments(d));}

// Preserve the source coordinate mode unless subtraction would change a
// control point when the relative coordinates are read back.
function canOffset(s,pen){
  for(const p of [s.end,s.c1,s.c2,s.q]){
    if(p&&(pen[0]+(p[0]-pen[0])!==p[0]||pen[1]+(p[1]-pen[1])!==p[1]))return false;
  }
  return true;
}

export function segmentText(s,pen,previous,preserveSmooth) {
  let type=s.type;
  let values=[];
  const relative=s.command!==s.type&&(!preserveSmooth||type==='Z'||canOffset(s,pen));
  const pair=p=>p.map((n,k)=>relative?n-pen[k]:n);
  if(preserveSmooth&&(type==='S'||type==='T')){
    const control=type==='S'?previous?.c2:previous?.q,expected=control?reflected(pen,control):pen;
    const original=type==='S'?s.c1:s.q;
    if(original.some((n,i)=>n!==expected[i]))type=type==='S'?'C':'Q';
  }
  if ((type==='H' && s.end[1]!==pen[1]) || (type==='V' && s.end[0]!==pen[0])) type='L';
  switch(type) {
    case 'Z': break;
    case 'H': values=[pair(s.end)[0]]; break;
    case 'V': values=[pair(s.end)[1]]; break;
    case 'A': values=[...s.arc,...pair(s.end)]; break;
    case 'C': values=[...pair(s.c1),...pair(s.c2),...pair(s.end)]; break;
    case 'S': values=[...pair(s.c2),...pair(s.end)]; break;
    case 'Q': values=[...pair(s.q),...pair(s.end)]; break;
    default: values=pair(s.end);
  }
  if(!values.every(Number.isFinite))throw Error('路径坐标超出可表示范围');
  return (relative?type.toLowerCase():type)+values.join(' ');
}

export function serializeSegments(segments,preserveSmooth=false) {
  let pen=[0,0],start=pen,previous=null;
  return segments.map(s=>{
    const text=segmentText(s,pen,previous,preserveSmooth);
    if(s.type==='M')start=s.end;
    pen=s.type==='Z'?start:s.end;
    previous=s;
    return text;
  }).join(' ');
}

export function editPath(d,cmd) {
  const segments=pathSegments(d);
  if (cmd.op==='arc') {
    const s=segments[cmd.segment], {rx,ry,rotation,large,sweep}=cmd;
    if (s?.type!=='A' || ![rx,ry,rotation].every(Number.isFinite) || rx<0 || ry<0 ||
        ![0,1].includes(large) || ![0,1].includes(sweep)) throw Error('弧段或半径、旋转、标志无效');
    s.arc=[rx,ry,rotation,large,sweep];
  } else {
    const points=pointList(segments);
    const p=Number.isInteger(cmd.segment)?points.find(v=>v.segment===cmd.segment && v.role===cmd.role):points[cmd.index];
    if (!p || !Number.isFinite(cmd.x) || !Number.isFinite(cmd.y)) throw Error('控制点或坐标无效');
    if (p.x===cmd.x && p.y===cmd.y) return d;
    const s=segments[p.segment], relative=s.command!==s.type;
    if (s.type==='S' && p.role==='c1') s.type='C';
    if (s.type==='T' && p.role==='q') s.type='Q';
    s.command=relative?s.type.toLowerCase():s.type;
    s[p.role]=[cmd.x,cmd.y];
  }
  return serializeSegments(segments);
}
