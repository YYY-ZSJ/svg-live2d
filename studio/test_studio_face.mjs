import {test} from 'node:test';
import assert from 'node:assert/strict';
import {faceTracker,faceMapping} from './face-tracking.mjs';
import {autoRoutes,defaultRoute,routeValue} from './face-response.mjs';
import {streamSettings,checkedSettings} from './stream-settings.mjs';
import {localEndpoint,testPattern} from './stream-link.mjs';

const deg={min:-30,max:30,default:0},open={min:0,max:1,default:1},amount={min:0,max:1,default:0};
const params={yaw:deg,ParamAngleY:deg,ParamEyeLOpen:open,ParamEyeROpen:open,open:amount,blink:amount};
const raw={mirror:false,smoothing:0};

test('X04 · 角度、左右、闭眼反向、口型增益、过期输入',()=>{
  const t=faceTracker(params);
  assert.equal(t.updateFace({yaw:80,pitch:36,blinkL:1,mouth:.2},0),true);
  t.updateVoice(.42,0);
  assert.deepEqual(t.frame(0,{...raw,volume:2}).pose,{yaw:30,ParamAngleY:-30,ParamEyeLOpen:1,ParamEyeROpen:0,open:.84,blink:.5});
  const f=t.frame(.01,{smoothing:0});
  assert.equal(f.pose.yaw,-30);assert.equal(f.pose.ParamEyeROpen,1);assert.equal(f.pose.ParamEyeLOpen,0);
  assert.equal(t.updateFace({yaw:5},-.1),false);
  assert.equal(t.updateFace({yaw:'30',pitch:NaN},.15),false);
  assert.equal(t.updateVoice(Infinity,.07),false);
  assert.equal(t.frame(.25).hasFace,false);
  assert.ok(Math.abs(t.frame(1.5).pose.yaw)<.01);
});

test('X04 · 中立校准剔除眨眼与离群点，输入断开后连续回中，重新连接保留校准',()=>{
  const t=faceTracker(params);
  t.calibrate();
  for(let i=0;i<22;i++)t.updateFace({yaw:i<8?23:8,mouth:.1,blink:i<6?1:0},i/60);
  const f=t.frame(.41,raw);
  assert.equal(f.calibrating,false);assert.equal(f.pose.yaw,0);assert.equal(f.pose.open,0);
  t.updateFace({yaw:38,blink:1},.5);assert.equal(t.frame(.5,raw).pose.yaw,30);
  t.disconnectFace();t.updateVoice(.73,.53);
  const out=t.frame(.54,raw);
  assert.equal(out.hasFace,false);assert.ok(out.pose.yaw>18&&out.pose.yaw<29);assert.equal(out.pose.open,.73);
  t.disconnectVoice();assert.ok(t.frame(2).pose.open<.001);
  t.updateFace({yaw:8},3);assert.equal(t.frame(3,raw).pose.yaw,0);
});

test('X04 · 自定义通道、禁用和重复校验，连接限定本机端口',()=>{
  assert.deepEqual(faceMapping({turn:deg,open:amount},{yaw:'turn',mouth:''}),{yaw:'turn'});
  assert.throws(()=>faceMapping(params,{pitch:'yaw'}),/重复/);
  assert.throws(()=>faceTracker({}),/映射/);
  assert.equal(localEndpoint(17890),'ws://127.0.0.1:17890');
  for(const arg of ['https://external.com',80,65536,'18888/test',null,2.2])assert.throws(()=>localEndpoint(arg));
  const t=faceTracker(params);
  for(let i=0;i<6000;i++){
    const time=i*.1,s=testPattern(time);t.updateFace(s,time);t.updateVoice(s.level,time);
    const {pose}=t.frame(time);
    for(const [name,x] of Object.entries(pose)){
      const {min,max}=params[name];assert.ok(x>=min&&x<=max);
    }
  }
});

test('X04 · 改变通道保留中立位置和上次信号，校准超时不污染下次输入',()=>{
  const t=faceTracker(params);
  t.calibrate();
  for(let i=0;i<16;i++)t.updateFace({yaw:10},i/60);
  t.remap({pitch:''});
  assert.equal(t.frame(.3,raw).pose.yaw,0);
  assert.ok(!t.map.pitch);
  assert.throws(()=>t.remap({pitch:'yaw'}),/重复/);
  assert.ok(!t.map.pitch);
  t.calibrate();
  for(let i=0;i<12;i++)t.updateFace({blink:1,yaw:16},.4+i*.2);
  assert.equal(t.frame(3,raw).calibrating,true);
  assert.equal(t.frame(5.4,raw).calibrationExpired,true);
  t.updateFace({yaw:10},5.45);
  const f=t.frame(5.45,raw);
  assert.ok(!f.calibrationExpired&&!f.calibrating);
  assert.equal(f.pose.yaw,0);
});

const smile={min:0,max:1,default:.66};
const face={mouth:smile,jaw:smile,yaw:deg,iris:{min:-1,max:1,default:.1},lid:open};
const jaw={source:'mouth',target:'jaw',input:[.1,.9],output:[.05,.85]};
const iris={source:'yaw',target:'iris',input:[-.7,.4],output:[.95,.1,-.8]};
const lid={source:'blink',target:'lid',input:[.3,.8],output:[1,0]};

test('X04 · 保留旧设置的静止口型，新匹配能闭唇，声音和眨眼联动',()=>{
  const map=faceMapping(face),v1=streamSettings(face,{map});
  assert.deepEqual(checkedSettings(face,v1),v1);
  assert.equal(faceTracker(face,v1).frame(0).pose.mouth,.66);
  const links=[...autoRoutes(face,map),jaw,lid,iris],v2=streamSettings(face,{map,links,gain:.7});
  assert.deepEqual(checkedSettings(face,v2),v2);
  const t=faceTracker(face,v2);
  assert.equal(t.channels,3);
  assert.equal(t.frame(0).pose.mouth,0);
  t.updateVoice(.5,.1);t.updateFace({blink:.9,yaw:25},.1);
  const p=t.frame(.1,raw).pose;
  assert.equal(p.mouth,.5);
  assert.ok(Math.abs(p.jaw-.45)<1e-9);
  assert.equal(p.lid,0);assert.equal(p.iris,-.8);
  t.updateFace({blink:0,yaw:-30},.2);t.updateVoice(0,.2);
  assert.deepEqual(t.frame(.2,raw).pose,{yaw:-30,iris:.95,mouth:0,jaw:.05,lid:1});
});

test('X04 · 端点限幅与非对称零点，两侧斜率独立，允许反向',()=>{
  assert.equal(routeValue(iris,0),.1);
  assert.equal(routeValue(iris,-1),.95);
  assert.ok(Math.abs(routeValue(iris,-.35)-.525)<1e-9);
  assert.ok(Math.abs(routeValue(iris,.2)+.35)<1e-9);
  assert.equal(routeValue(jaw,.01),.05);assert.equal(routeValue(jaw,1),.85);
  assert.deepEqual(defaultRoute({eye:{...open,channel:'ParamEyeLOpen'}},'blinkL','eye').output,[1,0]);
  assert.deepEqual(defaultRoute(face,'yaw','iris').output,[-1,.1,1]);
});

test('X04 · 配置校验与原子重映射，拒绝重复、非数、截断、越界和跨角色参数',()=>{
  const v=streamSettings(face,{map:faceMapping(face),links:[jaw,iris]});
  const t=faceTracker(face,v);t.updateVoice(.5,.1);
  const baseline=t.frame(.1,raw).pose;
  for(const links of [[jaw,jaw],[{...jaw,target:'yaw'}],[{...jaw,target:'absent'}],
    [{...jaw,source:['mouth']}],[{...jaw,input:[-.1,1]}],[{...jaw,output:[0,1.1]}],
    [{...jaw,output:[0,null]}],[{...jaw,input:[.1,.1]}],[{...iris,input:[0,.8]}],
    [{...iris,output:[0,1]}],[{...iris,output:[1,NaN,-1]}],null,{}]){
    assert.throws(()=>checkedSettings(face,{...v,links}));
    assert.throws(()=>t.remap(v.map,links));
    assert.deepEqual(t.frame(.1,raw).pose,baseline);
  }
  for(const patch of [{format:'svg-live2d.stream/v1'},{smoothMs:2},{gain:.51},{gain:4},{mirror:0},{map:{}}])
    assert.throws(()=>checkedSettings(face,{...v,...patch}));
  const blank=Object.fromEntries(Object.keys(v.map).map(k=>[k,'']));
  t.remap(blank,[jaw]);
  assert.deepEqual(Object.keys(t.frame(.1,raw).pose),['jaw']);
  t.remap(blank);assert.deepEqual(t.frame(.1,raw).pose,{});
});
