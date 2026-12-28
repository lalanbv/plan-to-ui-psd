import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtempSync,rmSync,readdirSync,realpathSync,readFileSync,writeFileSync} from 'node:fs';
import {fixture} from './fixture.mjs';
import {planNames} from '../src/names/plan.mjs';
import {read,json,sha} from '../src/model.mjs';
import {run,verify,deliver} from '../src/cli.mjs';

/// <summary>所有反例只改寫測試建立的規格，結束時移除當次測試資料夾。</summary>
function setup(t){
  const tmp=mkdtempSync(join(tmpdir(),'ugui-single-'));
  t.after(()=>{rmSync(tmp,{recursive:true,force:true});});
  return fixture(tmp);
}

test('預覽零份，交付每畫面一份，重試沿用同一資料夾，附件及額外原稿均受核對',t=>{
  const {dir,spec}=setup(t);
  const preview=run(dir,'preview');
  const psds=folder=>readdirSync(folder,{recursive:true}).filter(p=>/\.ps[db]$/i.test(p)).sort();
  assert.deepEqual(psds(preview.dir),[]);
  const built=deliver(preview.dir),folder=join(built.dir,'UGUI');
  const next=deliver(preview.dir);
  const m=read(join(folder,'manifest.json'));
  assert.equal(m.formatVersion,2);
  assert.equal(m.views.length,spec.views.length);
  assert.ok(next.reused);
  assert.equal(realpathSync(next.dir),realpathSync(built.dir));
  assert.deepEqual(psds(built.dir),m.views.map(v=>'UGUI/'+v.file).sort());
  assert.ok(m.views.every(v=>v.entries.some(e=>e.name.endsWith('.btn'))));
  assert.equal(sha(readFileSync(join(folder,'manifest.json'))),readFileSync(join(folder,'manifest.sha256'),'utf8').trim());
  for(const f of m.fontFiles){assert.equal(f.sha256,sha(readFileSync(join(folder,'fonts',f.file))));}
  assert.throws(()=>run(dir,'build',preview.digest,built.dir),/已存在/);
  writeFileSync(join(built.dir,'views','extra.psd'),'tampered');
  assert.throws(()=>verify(built.dir),/已變更/);
});

test('只改審稿名稱也使原指紋失效，取消建置不留下中間稿',t=>{
  const {dir,spec}=setup(t);
  const first=run(dir,'preview'),names=read(join(first.dir,'naming.json'));
  const id=spec.views[0].id;
  names.views[id].name='RevisedScreen';
  json(join(dir,'naming.json'),names);
  const second=run(dir,'preview');
  assert.notEqual(first.digest,second.digest);
  assert.deepEqual(read(join(first.dir,'report.json')).previews,read(join(second.dir,'report.json')).previews);
  assert.throws(()=>run(dir,'build',first.digest),/重新審稿/);
  assert.equal(readdirSync(join(dir,'out')).length,2);
  const built=run(dir,'build',second.digest);
  assert.ok(read(join(built.dir,'UGUI/manifest.json')).views.some(v=>v.file==='RevisedScreen.psd'));
});

test('明確穩定鍵允許改文案，禁止跨案套表、重複編號、改角色和同級重名',()=>{
  const v={id:'test',screen:'盤點',actions:[],layers:[
    {group:'測試',id:'a',sourceKey:'title',text:'原文'},
    {group:'測試',id:'b',sourceKey:'note',text:'附註'}]};
  const spec={title:'示例',views:[v]},first=planNames('.',spec,{});
  assert.equal(first.views.test.groups['測試'].status,'neutral');
  v.layers[0].text='修改';
  v.layers.reverse();
  assert.deepEqual(planNames('.',spec,first),first);
  assert.throws(()=>planNames('.',{...spec,title:'他案'},first),/專案不符/);
  for(const [key,error] of [['id',/編號衝突/],['base',/同級名稱重複/],['tag',/角色改變/]]){
    const copy=structuredClone(first),rows=copy.views.test.layers;
    rows.note[key]=key==='tag'?'img':rows.title[key];
    assert.throws(()=>planNames('.',spec,copy),error);
  }
});
