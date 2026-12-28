import assert from 'node:assert/strict';
import test from 'node:test';
import {assetCommand,assetHelp} from './interop-asset.mjs';
import {queryAsset} from './interop-asset-query.mjs';
import {briefReport} from './interop-asset-report.mjs';
import {readExchangeZip} from './cubism-files.mjs';

test('资产摘要不回传资源或原始键值，按实际容纳的行数续查',async()=>{
  const body='image-bytes'.repeat(100000);
  const rig={parameters:{blink:{min:0,max:1,default:.1}}};
  const resources={'silk.png':{mime:'image/png',data:body}};
  const asset={format:'studio',data:{rig,resources,animation:{clips:[]}}};
  assert.deepEqual(queryAsset('',asset,['textures']).rows,[{id:'silk.png',mime:'image/png'}]);
  const curves=Array.from({length:50},(_,i)=>({Id:'手'+i+'衣'.repeat(500),Target:'Parameter',Segments:[0,.3,0,1,.8]}));
  const motion={format:'cubism-motion3',data:{Curves:curves}};
  const ids=[];
  let next=0;
  do{
    const result=queryAsset('',motion,['params','衣','20',String(next)]);
    assert.equal(result.matched,50);
    assert.ok(Buffer.byteLength(JSON.stringify(result))<3400);
    ids.push(...result.rows.map(r=>r.id.split('衣')[0]));
    next=result.next;
  }while(next!=null);
  assert.deepEqual(ids,curves.map((_,i)=>'手'+i));
  assert.deepEqual(await assetCommand(['--help']),assetHelp);
  assert.ok(Buffer.byteLength(JSON.stringify(assetHelp))<1024);
});

test('预检支持嵌套片段、缺失范围与定向映射查询',()=>{
  const report={clips:[{id:'smile',mappings:[{id:'Voice',name:'开口',gain:.5,origin:.25}],losses:['口形冲突']}],
    display:{bindings:{Eye:'blink'},requiresRanges:['未定'],losses:['缺少范围']},losses:[]};
  assert.equal(briefReport(report).issues,2);
  assert.deepEqual(briefReport(report,['issues','smile']).rows,[{at:'smile',issue:'口形冲突'}]);
  assert.equal(briefReport(report,['params','未定']).rows[0].issue,'需提供参数范围');
  assert.equal(briefReport(report,['params','voice']).rows[0].gain,.5);
  assert.throws(()=>briefReport(report,['params','-',99]),/条数/);
});

test('读取迁移 ZIP 先检查整体字节上限',async()=>{
  await assert.rejects(readExchangeZip(new Blob(['12345678']),7),/超出读取上限/);
});

test('格式帮助按方向给出真实后缀和单次示例，不把专有二进制报成 JSON 迁移',async()=>{
  const dirs=await assetCommand(['formats']);
  const {outputFormat}=await import('./interop-asset-file.mjs');
  for(const mode of ['import','export']){
    assert.deepEqual(await assetCommand(['formats',mode]),{[mode]:dirs[mode]});
    for(const key of dirs[mode]){
      const help=await assetCommand(['help',key,mode]);
      assert.ok(help[mode]?.note,key);
      assert.ok(Buffer.byteLength(JSON.stringify(help))<1024,key);
      if(mode==='export'){
        const code=outputFormat(key,false);
        assert.equal(outputFormat('file'+help.file),code);
        assert.equal((await assetCommand(['help',code])).format,key);
      }
    }
  }
  for(const key of ['atlas','moc3','cmo3','skel','studio','model3']){
    assert.equal((await assetCommand(['help',key,'export'])).export,false);
    assert.throws(()=>outputFormat(key,false),err=>err.at==='asset.format'&&err.hint.includes(key));
  }
  assert.equal((await assetCommand(['help','mask.atlas.txt'])).format,'atlas');
  assert.throws(()=>outputFormat('out.json'),/格式/);
  await assert.rejects(assetCommand(['formats','wrong']),/方向/);
});

test('导出参数查到物理出入、跟随部件和 ZIP 所在文件，不暴露曲线和链条',()=>{
  const body={assets:[
    {name:'hair.physics3.json',data:{PhysicsSettings:[{Id:'hair',
      Input:[{Source:{Id:'Turn'},Type:'X'}],Output:[{Destination:{Id:'Bend'},Type:'Angle'}]}]}},
    {name:'eyes.pose3.json',data:{Groups:[[{Id:'Iris',Link:['Glint']}]]}}
  ],losses:[],external:[]};
  const rows=queryAsset('',{format:'cubism-model3',data:body},['params']).rows;
  assert.deepEqual(rows,[
    {id:'Turn',file:'hair.physics3.json',role:'Input',chain:'hair',type:'X'},
    {id:'Bend',file:'hair.physics3.json',role:'Output',chain:'hair',type:'Angle'},
    {id:'Iris',file:'eyes.pose3.json',role:'Part'},
    {id:'Glint',file:'eyes.pose3.json',role:'Link',part:'Iris'}
  ]);
});
