import {dependency} from '../dependencies.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
const psd=dependency('ag-psd');
import {fixture} from './fixture.mjs';
import {inspect,json} from '../src/model.mjs';
import {loadAssets,screen} from '../src/render.mjs';
import {run,deliver} from '../src/cli.mjs';
import {exportPsd} from '../src/export.mjs';
import {adapt,checkControls,restore} from '../sm/direct.mjs';

/// <summary>每組獨立建立常規規格，測試未安裝外掛時仍能執行的轉換前檢查。</summary>
function setup(t){
  const path=mkdtempSync(join(tmpdir(),'sm-check-'));
  t.after(()=>{rmSync(path,{recursive:true,force:true});});
  const d=fixture(path);
  for(const v of d.spec.views){
    v.controls=[{group:'內容',background:'icon',type:'button'}];
  }
  json(join(d.dir,'ui.json'),d.spec);
  return {...d,v:d.spec.views[0]};
}

test('禁止丟失互動、同組重複綁定及禁用按鈕仍有動作',t=>{
  const {spec,v,dir}=setup(t);
  checkControls(spec);
  const [c]=v.controls;
  v.controls=[];
  assert.throws(()=>checkControls(spec),/未對應/);
  v.controls=[c,c];
  assert.throws(()=>inspect(dir,spec),/重複/);
  v.controls=[c];
  c.enabled=false;
  assert.throws(()=>inspect(dir,spec),/矛盾/);
  v.actions=[];
  inspect(dir,spec);
  checkControls(spec);
  spec.assets[0].border=[0,0,0,0];
  assert.throws(()=>checkControls(spec),/全零/);
});

test('水平量表核對絕對起點、填充像素、跨組誤綁和唯讀性',t=>{
  const {spec,v,dir}=setup(t);
  const c={group:'內容',background:'icon',fill:'mark',type:'slider',value:0.5};
  v.controls=[c];
  v.layers[2].rect=[32,28,48,96];
  spec.assets[3].border=[1,1,1,1];
  assert.throws(()=>inspect(dir,spec),/唯讀/);
  v.actions=[];
  inspect(dir,spec);
  c.value=0.51;
  assert.throws(()=>inspect(dir,spec),/填充/);
  c.value=0.5;
  v.layers[2].rect[0]++;
  assert.throws(()=>inspect(dir,spec),/填充/);
  c.fill='back';
  assert.throws(()=>inspect(dir,spec),/唯讀/);
});

test('正整數圖層編號穩定，重排序不改身分，組與圖層碰撞會中止',t=>{
  const {spec,v,dir}=setup(t);
  const open=()=>psd.readPsd(readFileSync(join(run(dir,'build').dir,'UGUI/Wide.psd')),{useImageData:true});
  const first=open();
  const byName=doc=>new Map(doc.children.flatMap(g=>[g,...g.children]).map(l=>[l.name,l.id]));
  const ids=byName(first);
  assert.ok([...ids.values()].every(n=>Number.isInteger(n)&&n>0));
  assert.equal(new Set(ids.values()).size,6);
  [v.layers[1],v.layers[2]]=[v.layers[2],v.layers[1]];
  json(join(dir,'ui.json'),spec);
  assert.deepEqual(byName(open()),ids);
  first.children[0].id=first.children[1].children[0].id;
  assert.throws(()=>exportPsd(join(dir,'collision.psd'),first,true),/衝突/);
});

test('展開圖片共享取決於尺寸、像素和邊距，保留文字及按鈕角色',t=>{
  const {spec,v,dir}=setup(t);
  const raw=screen(v,inspect(dir,spec),loadAssets(dir,spec).images);
  const convert=()=>adapt(spec,v,raw,new Map([['base',2],['alpha',2]])).entries;
  const first=convert();
  assert.ok(first.some(e=>e.name.endsWith('.bt')));
  assert.match(first.find(e=>e.source==='icon').name,/^ref u_alpha_96x96_.*\.bg$/);
  assert.match(first.find(e=>e.source==='caption').name,/\.txt$/);
  const frame=()=>convert().find(e=>e.source==='back').name;
  const a=frame();
  spec.assets[0].border[1]--;
  const b=frame();
  assert.notEqual(a,b);
  raw.children[0].children[0].imageData.data[0]^=1;
  assert.notEqual(b,frame());
});

test('只能補回透明外框，移位、背景覆蓋或丟失內容必須失敗',()=>{
  const pixel=Buffer.from([160,43,10,240]);
  const data=Buffer.alloc(36);
  data[0]=36;
  pixel.copy(data,16);
  const target={name:'透明按鈕',left:10,top:30,imageData:{width:3,height:3,data}};
  const got={left:11,top:31,imageData:{width:1,height:1,data:pixel}};
  assert.deepEqual(restore(target,got),target.imageData);
  assert.throws(()=>restore(target,{...got,left:9}),/越界/);
  assert.throws(()=>restore(target,{...got,top:30}),/像素改變/);
  data[3]=1;
  assert.throws(()=>restore(target,got),/像素改變/);
});

test('交付入口拒收線框與審稿後變動，即使尚未安裝原生工具',t=>{
  const {dir,spec}=setup(t);
  assert.throws(()=>deliver(run(dir,'plan').dir),/美術預覽/);
  const preview=run(dir,'preview');
  spec.title+='已改';
  json(join(dir,'ui.json'),spec);
  assert.throws(()=>deliver(preview.dir),/預覽指紋/);
});
