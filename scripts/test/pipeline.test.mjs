import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtempSync, writeFileSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { Script } from 'node:vm';
import { fixture, pattern } from './fixture.mjs';
import { run, verify } from '../src/cli.mjs';
import { root, inspect, read, json, status, init } from '../src/model.mjs';
import { schema } from '../src/schema.mjs';
import { savePng, decode } from '../src/render.mjs';

/// <summary>隔離每次測試，失敗時也只清理解譯器自行建立的暫存檔。</summary>
function setup(t) {
  const path = mkdtempSync(join(tmpdir(),'ui-contract-'));
  t.after(()=>{ rmSync(path,{recursive:true,force:true}); });
  const data = fixture(path);
  return { ...data, save:()=>json(join(data.dir,'ui.json'),data.spec) };
}

test('編輯器規格和實際驗證一致',()=>{
  assert.deepEqual(read(join(root,'ui.schema.json')),schema);
});

test('切換長寬、狀態、語言、多頁分包、九宮格、獨立背景與文字讀回',(t)=>{
  const {dir}=setup(t);
  const plan=run(dir,'plan');
  const preview=run(dir,'preview');
  const build=run(dir,'build',preview.digest);
  assert.notEqual(plan.digest,preview.digest);
  assert.equal(build.psdLayers,12);
  assert.equal(build.atlasPages,3);
  assert.equal(build.covered,2);
  assert.equal(verify(build.dir).verified,true);
  const atlas=read(join(build.dir,'atlas.json'));
  assert.deepEqual(atlas.loose,['base']);
  assert.equal(read(join(build.dir,'text.json')).length,3);
  assert.equal(read(join(plan.dir,'orders.json'))[0].uses.length,3);
  assert.equal(read(join(build.dir,'trace.json'))[0].layers.length,9);
  const back=decode(readFileSync(join(build.dir,'views/wide.png'))).data;
  const src=pattern(32,32,1,true).data;
  assert.deepEqual(back.subarray(0,4),src.subarray(0,4));
  assert.deepEqual(back.subarray(-4),src.subarray(-4));
  const html=readFileSync(build.review,'utf8');
  new Script(html.split('<script>')[1].split('</script>')[0]);
  writeFileSync(join(build.dir,'UGUI/Wide.psd'),'手改');
  const next=run(dir,'build');
  assert.notEqual(next.dir,build.dir);
  assert.throws(()=>verify(build.dir),/已變更/);
  assert.equal(readFileSync(join(build.dir,'UGUI/Wide.psd'),'utf8'),'手改');
});

test('缺圖可先產線框，待釐清可看預覽，禁止當成已完成交付',(t)=>{
  const {dir,spec,save}=setup(t);
  spec.requirements[2].kind='open';
  save();
  assert.equal(run(dir,'preview').open,1);
  assert.throws(()=>run(dir,'build'),/待釐清/);
  rmSync(join(dir,'art/base.png'));
  assert.equal(run(dir,'plan').open,1);
  assert.throws(()=>run(dir,'preview'),/base.png/);
});

test('原文、指紋和交付版本可追溯',(t)=>{
  const {dir,spec,save,file}=setup(t);
  const before=run(dir,'preview');
  spec.views[0].layers[3].text='改版';
  save();
  assert.throws(()=>run(dir,'build',before.digest),/指紋不同/);
  assert.equal(readdirSync(join(dir,'out')).length,1);
  spec.requirements[0].quote='不在原文';
  assert.throws(()=>inspect(dir,spec),/引文/);
  writeFileSync(file,'changed');
  assert.equal(status(dir,spec)[0].changed,true);
  assert.throws(()=>run(dir,'plan'),/已變更/);
});

test('純文字視圖與無圖集交付，不要求固定的畫面類型',(t)=>{
  const {dir,spec,save}=setup(t);
  spec.assets=[];
  spec.requirements.shift();
  for(const v of spec.views){v.layers=[v.layers.at(-1)];v.actions=[];v.controls=[];}
  save();
  const output=run(dir,'build');
  assert.equal(output.atlasPages,0);
  assert.equal(output.psdLayers,3);
});

test('自訂縮放策略與混合透明度',(t)=>{
  const {dir,spec,save}=setup(t);
  spec.assets[1].fit='contain';
  spec.assets[0].fit='cover';
  savePng(join(dir,'art/alpha.png'),pattern(42,21,1));
  savePng(join(dir,'art/base.png'),pattern(48,64,3,true));
  save();
  assert.equal(run(dir,'build').psdLayers,12);
  savePng(join(dir,'art/beta.png'),pattern(96,96,1,true));
  assert.throws(()=>run(dir,'build'),/缺少完全透明/);
  savePng(join(dir,'art/beta.png'),pattern(90,90,1));
  assert.throws(()=>run(dir,'build'),/尺寸應為/);
});

test('多種圖層錯誤應在輸出前發現',(t)=>{
  const {dir,spec,save}=setup(t);
  const cases=[
    [s=>{s.views[0].actions[0].to='missing';},/操作目標/],
    [s=>{s.views[0].layers[0].rect[0]=30;},/越界/],
    [s=>{s.views[1].layers.pop();},/缺少對應圖層/],
    [s=>{s.views[1].layers[3].group='底層';},/同組/],
    [s=>{s.assets[0].border=[18,18,18,18];},/九宮格/],
    [s=>{s.assets[2].size=[125,125];},/圖集上限/],
    [s=>{s.assets[1].id='base';},/重複/],
    [s=>{s.assets[1].id='../escape';},/pattern/],
    [s=>{s.views[0].layers[2].req=['other'];},/無對應需求/],
    [s=>{s.views[0].layers[2].rect[2]=42;},/比例/]
  ];
  for(const [edit,pattern] of cases){
    const copy=structuredClone(spec);
    edit(copy);
    assert.throws(()=>inspect(dir,copy),pattern);
  }
  spec.views[0].layers[3].text='超出'.repeat(80);
  save();
  assert.throws(()=>run(dir,'plan'),/寬度溢出/);
  assert.deepEqual(readdirSync(join(dir,'out')),[]);
});

test('每個來源都要登記用途，參考與策劃可各自追蹤',(t)=>{
  const {dir,spec}=setup(t);
  spec.sources.push({...spec.sources[0],id:'s2'});
  assert.throws(()=>inspect(dir,spec),/未引用來源/);
  spec.assets[0].refs=['s2'];
  assert.equal(inspect(dir,spec).trace.length,3);
});

test('一頁多張切圖、邊緣擴展及重複使用同一素材',(t)=>{
  const {dir,spec,save}=setup(t);
  spec.maxAtlas=256;
  spec.assets.at(-1).pack='shared';
  save();
  const build=run(dir,'build');
  assert.equal(build.atlasPages,1);
  const page=read(join(build.dir,'atlas.json')).pages[0];
  assert.equal(page.frames.length,3);
  const {width,data}=decode(readFileSync(join(build.dir,page.file+'.png')));
  for(const {rect:[x,y,w]} of page.frames){
    const p=(y*width+x)*4;
    assert.deepEqual(data.subarray(p-4,p),data.subarray(p,p+4));
    const end=p+w*4;
    assert.deepEqual(data.subarray(end-4,end),data.subarray(end,end+4));
  }
});

test('多份輸入可定位章節並保留原案，舊專案拒絕覆寫',(t)=>{
  const path=mkdtempSync(join(tmpdir(),'ui-input-'));
  t.after(()=>{rmSync(path,{recursive:true,force:true});});
  const source=join(path,'條款.md');
  const dir=join(path,'new');
  const other=join(path,"註記.txt");
  const original='# 入口\n本文\n## 條件 | 例外\n';
  writeFileSync(source,original);
  writeFileSync(other,"資料");
  init(dir,[source,other]);
  assert.equal(readFileSync(source,'utf8'),original);
  const check=readFileSync(join(dir,'coverage.md'),'utf8');
  assert.match(check,/L1 入口/);
  assert.match(check,/s2 .*按實際區段補列/);
  assert.match(check,/L3 條件 &#124; 例外/);
  assert.throws(()=>init(dir,[source]),/已存在/);
});
