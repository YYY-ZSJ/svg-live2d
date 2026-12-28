import {element} from './svg-dom.mjs';

// The curve stays editable at its native times. Batch dots only where the
// ordinary key handles would cover one another across most of the row.
const minBatch=512,diameter=8;
export function drawDots(body,points,selected,active,color){
  const first=points[0],last=points.at(-1);
  if(points.length<=minBatch||last.x-first.x>points.length*diameter/2)return points;
  const plain=[],chosen=[],markers=[];
  for(const p of points){
    if(p===first||p===last||p.index===active){
      markers.push(p);continue;
    }
    (selected.has(p.id)?chosen:plain).push('M'+p.x.toFixed(2)+' '+p.y.toFixed(2)+'h.01');
    p.dot=true;
  }
  for(const path of [plain,chosen])if(path.length){
    const hit=path===chosen;
    body.append(element('path',{d:path.join(''),stroke:hit?'#c86505':color,'stroke-width':hit?3:1.6,
      'stroke-linecap':'round',fill:'none','data-dots':'','pointer-events':'stroke',cursor:'grab'}));
  }
  return markers;
}

export function nearestDot(points,start){
  let pick,limit=(diameter/2+1)**2;
  for(const p of points){
    if(!p.dot)continue;
    const distance=(start.x-p.x)**2+(start.y-p.y)**2;
    if(distance<=limit){limit=distance;pick=p;}
  }
  return pick;
}
