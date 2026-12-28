import {neighbor64} from '../../bake-grid.mjs';

// 眼白、瞳孔、睫线和头发散在复合色片里。保留原稿，用带孔的眼睑露出原瞳孔。
const skin='#f7f0d4',shadow='#f5c6a4',ink='#000';
const mix=(p,r,k)=>p.map((x,i)=>+(x+(r[i]-x)*k).toFixed(2));
// top 与 shut 按起点、控制点、控制点、终点排列。lower 反向走两段，共用两端。
const near={
  top:[713.5,400,726,349.5,767,355,811,404],shut:[720,428,741,443,768,441,802,420],
  lower:[805,426,791,452,760,454.25,739,454.75,730,426]
};
const far={
  top:[586.5,444,590,403,612,395,638,425],shut:[591,459,605,477,624,478,648,464],
  lower:[649,453,650,478,631,490,616,494,597,471]
};
const plus=(x,y)=>+(x+y).toFixed(2);

// 在中点分割闭眼三次曲线并反向，给两段下眼线相同的闭合位置。
function lowerArc(shut){
  const [a,b,c,d,e,f,g,h]=shut;
  return [(g+e)/2,(h+f)/2,(g+2*e+c)/4,(h+2*f+d)/4,(a+3*c+3*e+g)/8,(b+3*d+3*f+h)/8,
    (e+2*c+a)/4,(f+2*d+b)/4,(c+a)/2,(d+b)/2];
}

const trace=(x,y,row,scale=1)=>'M'+row.map((v,i)=>plus(i%2?y:x,v*scale))+'Z';

// 外睫用上眼线末端切向和法向，保留三束尖端。
function nearWing(x,y,u,v){
  const length=Math.hypot(x-u,y-v),c=(x-u)/length,s=(y-v)/length;
  const tip=[[-11,-.2],[5.2,-2.4],[.25,.4],[6.4,.85],[-1,2.25],[1.5,3.6],[-8,3.25]];
  return trace(x,y,tip.flatMap(([a,b])=>[c*a-s*b,s*a+c*b]));
}
const farWing=[2,-6,7,-3,5,4,0,7,1,4,-1,5,0,1];
const nearUnder=[-24.6,-3.25,-24,-4.5,-10,-4,-5,-8,14,-8,28,-14,22,-8,30,-5.5,20,-3,18,-1,25,2,14,.5,9,.7,3,1.25,-6,1.5,-15,.3,-18,.75,-16,-.5,-21,-1.2,-19,-1.5];
const farUnder=[-16,-6,-11,-3,-4,-2,10,-8,17,-15,16,-9,12,-6,2,3,-2,6,-1,4,-6,6,-9,8,-5,4,-9,4,-7,2,-10,0,-11,-1,-13,-1];

function eye(shape,q){
  const close=q===1;
  // 初合时上眼线先动，下眼线稍迟抬起。
  const p=q*(.54+.46*q);
  const [x,y,u,v,w,z,X,Y]=mix(shape.top,shape.shut,p);
  const [a,b,c,d,m,n,e,f,g,h]=mix(shape.lower,lowerArc(shape.shut),p*(.48+.52*p));
  const top='M'+[x,y]+'C'+[u,v,w,z,X,Y];
  const bottom='C'+[a,b,c,d,m,n,e,f,g,h,x,y];
  const cut=close?'':top+bottom+'Z';
  const breadth=plus(6,5.7*(1-p));
  const edge=top+'C'+[w,plus(z,breadth),u,plus(v,breadth),x,y]+'Z';
  const thickness=plus(.7,4.9*(1-p));
  const under=close?'':'M'+[X,Y]+bottom+'C'+[g,h,e,plus(f,-thickness),m,plus(n,-thickness),c,plus(d,-thickness),a,b,X,Y]+'Z';
  const tip=shape===near?
    nearWing(X,Y,w,z):
    trace(x,y,mix(farWing,[-3,-3,3,2,7,5,5,5,1,4,-4,0,0,2],p));
  const lash=close?'':trace(m,n,shape===near?nearUnder:farUnder,1-p);
  return {cut,edge:edge+under+tip+lash,X,Y};
}

function lids(draw,q){
  const a=eye(near,q),b=eye(far,q);
  const coat='M709 392L723 376 732 368Q749 362 776 367L801 377 816 396 810 420Q802 448 790 459L741 461 728 443 710 402Z '+
    'M585 443L591 419 601 406 611 405 627 409 640 426 644 443 649 470 653 481 628 503 611 501 600 481 597.5 480.5Q594 478.5 592.65 478 Q592.4 474 591.4 470 Q588.75 458 585 443Z';
  if(q<=3/8)draw('underbang','#ccc','M717 386L731.45 389 Q732.4 394.5 734.3 400 Q724.6 401.4 720.8 403.5L716 398Z');
  draw('skin',skin,coat+a.cut+b.cut,{'fill-rule':'evenodd'});
  draw('shade',shadow,'M790 373Q802 396 '+[a.X,a.Y]+' C798 439 794 449 787.9 467L794 461 814 419 816 395Z');
  draw('edge',ink,a.edge+b.edge);
  if(q>.68)draw('wrinkle',shadow,'M718 420Q746 389 788 402Q747 394 718 420 M596 454Q609 426 635 443Q609 432 596 454');
}

// 在眼睑最前面接回原稿中被肤色盖住的发尖。坐标按原图量取。
function fringe(draw){
  draw('temple',shadow,[
    'M789.75 372.5 L805 376.75 815.25 392.25 815 398 808.75 394.25 796.5 383.25Z',
    'M768.5 365 Q771.25 371.5 772.75 375 L771 364Z',
    'M745 364.5L750 371 749 364Z'
  ].join(' '));
  draw('wisps',ink,[
    'M585.5 439 Q588.25 426.75 590.5 417.75 Q589.25 437.75 594.25 457.5 Q588.5 447.25 585.5 439Z',
    'M600.5 404.25 Q606.25 411.5 613.5 418.25 Q611.5 414.5 608 404.25Z',
    'M616.5 404.75 Q624 415.75 636.25 426.25 Q631.5 415.25 626.75 408Z',
    'M709 388.75 Q719.75 396.25 728.5 400.5 Q726.5 398.75 714 384.75Z',
    'M717.5 372.5 Q727.75 379.5 736.25 383.25 Q732.25 378.5 725.75 370Z',
    'M728.25 368.5 Q738.25 375 747.75 379.25 Q740.25 366.25 739.25 364.25Z',
    'M743.25 363.75 L746.75 370.25 744.5 363.75Z',
    'M752 364 Q755.75 369.75 759.5 374 L755.25 363.75Z',
    'M762 363.75 Q763.5 367.25 764.75 373.25 Q764.75 369.5 763.5 363.75Z',
    'M769.25 364 Q771.75 369.5 774.25 377 Q773.75 372 775.25 365Z',
    'M778.75 366.75 Q778.5 373 775 380 Q780 375.25 781 366.75Z',
    'M789 371.5 Q790.25 380.5 785.75 389.5 Q793.25 383.5 797 373.5Z',
    'M815 392.25 Q814.75 412.25 805.25 433.75 Q818.25 411.75 818.5 395.5Z'
  ].join(' '));
  draw('strands','#333333',[
    'M586 436.25 Q587.5 432.5 589 424.5 Q588.25 436.75 592.75 453.5 Q587.5 446 586 436.25Z',
    'M601.75 404 Q605.75 409.75 611.75 416 Q609.5 411.5 605.75 403Z',
    'M617.75 404 Q624.5 414.5 634 423.5 Q626.75 411.25 621.25 404.75Z',
    'M707.75 385.75 Q713.5 391.75 725 398.25 Q717.5 390.75 710.25 385.5Z',
    'M720.25 373.75 Q729.25 379.25 733.25 381 Q725.75 373 723 371Z',
    'M730 366.75 Q739.5 374 745.5 377 Q740.25 369.25 735.5 365.25Z',
    'M753 363.5 L757.5 371 754.75 363.25Z',
    'M771.5 363.25 Q772 368.5 773.5 373.25 L774.5 364.25Z',
    'M790.75 370 Q790.75 380.75 787.5 387 Q793.5 376.25 794.75 370.5Z'
  ].join(' '));
  draw('temper','#1a1a1a',[
    'M588 426.25 Q588.25 442 592.25 453 Q588.25 435.75 589 423Z',
    'M603.5 404.5 Q606.25 409.5 611.5 416 L605 404Z',
    'M619.5 403 Q626.5 414.5 633.75 423.25 Q629.25 413 622 403.5Z',
    'M729.25 367 Q740.25 374.25 745.25 377 L736.5 365.25Z',
    'M792.25 369.75 Q791.25 380 787.75 387 Q794.5 379.25 796 370.25Z'
  ].join(' '));
}

// 外组控制显隐，内组链接主网格，避免重画时改变鼻尖和眼眶的位置。
const parameter=id=>({op:'param.set',id,value:{min:0,max:1,default:0}});
function layer(ops,id,link,paint,form){
  const gate=form.target;
  ops.push({op:'create',tag:'g',id:gate},{op:'create',tag:'g',id,parent:gate});
  paint((name,fill,d,attrs={})=>ops.push({op:'create',tag:'path',id:name,parent:id,attrs:{fill,d,...attrs}}));
  ops.push({op:'meshLink.set',value:{id:link,source:'material-portrait',target:id,render:'path'}},
    {op:'form.set',value:form});
}

function smile(ops){
  function expression(id,axis,paths,fade,opacity){
    const keys=[{at:[0],value:{opacity:0}},{at:[fade],value:{opacity}}];
    layer(ops,id,'attach-'+id,draw=>paths.forEach(p=>draw(...p)),{
      id:'shape-'+id,target:id+'Gate',pivot:[700,495],axes:[{parameter:axis,keys:[0,fade]}],keys
    });
  }
  expression('mouth','part',[
    ['lip','#39171c','M683 506Q689 507 698 503Q710 501 716 497Q705 516 683 506Z'],
    ['tongue','#be6665','M688 507Q699 505 708 504Q701 511 688 507Z'],
    ['tooth','#fff8ee','M685 506Q693 507 702 503L714 499Q702 508 688 507Z'],
    ['mouthLine',ink,'M683 506Q690 507 698 503Q711 501 716 497Q709 503 699 504Q690 508 683 506Z']
  ],.25,1);
  ops.push(parameter('warm'));
  expression('flush','warm',[
    ['flushNear','#e88876','M736 473L740 463 739 468Z M741 475L748 462 746 469Z M748 472L754 462 752 467Z M754 472L760 464 758 468Z'],
    ['flushFar','#e88876','M610 503L612 498 612 501Z M615 504L618 498 617 502Z M620 505L623 499 622 502Z']
  ],1,.52);
}

export function paintCommands(){
  const ops=[parameter('blink')],count=8;
  // 第九组发尖只在合眼过程中显示。完全睁眼时只剩原画。
  for(let k=1;k<=count+1;k++){
    const id='lid'+k;
    const steps=k>count?[0,1/count]:[k-1,k,k+1].filter(n=>n<=count).map(n=>n/count);
    // 可见权重恰好一半也会显示。把右端点向前移一格浮点数，使两档正中间只显示后一档。
    if(k<count)steps[2]=neighbor64(steps[2],-1);
    const keys=steps.filter(x=>x!==steps[1]).map(x=>({at:[x],value:{visible:false}}));
    layer(ops,id,'on-'+id,paint=>{
      const draw=(label,...rest)=>paint(label+k,...rest);
      if(k>count)fringe(draw);
      else lids(draw,k/count);
    },{id:'hide-'+id,target:'lidGate'+k,pivot:[700,425],axes:[{parameter:'blink',keys:steps}],keys});
  }
  smile(ops);
  return ops;
}
