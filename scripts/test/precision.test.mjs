import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtempSync,rmSync,writeFileSync,readFileSync,readdirSync,existsSync,mkdirSync} from 'node:fs';
import {init,read,json} from '../src/model.mjs';
import {run,deliver,verify} from '../src/cli.mjs';
import {audit} from '../src/audit.mjs';
import {sample} from '../src/sample.mjs';
import {compareScreens,difference} from '../src/compare.mjs';
import {decode,savePng} from '../src/render.mjs';

/// <summary>在含空格與中文的獨立路徑產生測例，所有核對值由測試指定。</summary>
function job(t){
  const root=mkdtempSync(join(tmpdir(),'樣本 precision '));
  t.after(()=>{rmSync(root,{recursive:true,force:true});});
  const dir=join(root,'job'),file=join(dir,'design.json'),src=join(root,'plan.md');
  writeFileSync(src,'玩家出發後要重新計時。');
  init(dir,[src],true);
  const d=read(file);
  Object.assign(d,{projectId:'SmallCase',title:'字色與操作',size:[340,126],direction:'對比',requirements:[
    {id:'r',source:'s1',at:'L1',need:'出發'}],paints:{bg:'#16132A',veil:'#FFFFFEDA'},fonts:{main:{color:'#F5EFE7',size:26,align:'center'}},
    views:[{id:'home',screen:'出發',state:'準備',req:'r',layout:{id:'body',paint:'bg',flow:'overlay',children:[
      {id:'title',font:'main',text:'出發',binding:'caption',rect:[20,10,300,55]},
      {id:'hold',paint:'bg',rect:[20,65,300,50],button:{enabled:false}}]}}]});
  const save=()=>{json(file,d);};save();
  return {root,dir,d,save};
}

test('核定標籤、座標及禁用狀態可鎖定，偏移一像素仍可審稿但不能交付',t=>{
  const {dir,d,save}=job(t);
  const path=join(dir,'locks.json');
  const locks=[{view:'home',id:'hold',enabled:false},{view:'home',id:'title',rect:[20,10,300,55],binding:'caption',text:'出發'}];
  json(path,locks);
  const p=run(dir,'preview');
  assert.equal(read(join(p.dir,'locks.json')).checks,4);
  d.views[0].layout.children[0].rect[0]=19;save();
  const draft=run(dir,'preview');
  assert.equal(audit(draft.dir).warnings[0].key,'rect');
  assert.throws(()=>deliver(draft.dir),/核定資料已偏移/);
  locks[1].rect[0]=19;json(path,locks);
  assert.throws(()=>deliver(draft.dir),/預覽指紋/);
  assert.equal(deliver(run(dir,'preview').dir).views,1);
  json(path,[{view:'home',id:'title',colour:'blue'}]);assert.throws(()=>run(dir,'plan'),/未知鎖定欄位/);
});

test('有後備字型仍以交付字型檢查缺字，絕不悄悄轉成圖片',t=>{
  const {dir,d,save}=job(t);
  d.views[0].layout.children[0].text=String.fromCodePoint(0x10ffff);save();
  const p=run(dir,'preview');
  assert.equal(read(join(p.dir,'glyphs.json')).missing[0].id,'title');
  assert.throws(()=>deliver(p.dir),/交付字型缺字/);
});

test('以筆畫像素測量遮擋，半透明覆蓋與不透明的彈窗分開',t=>{
  const {dir,d,save}=job(t);
  d.views[0].layout.children.push({id:'mask',rect:[0,0,340,65],paint:'veil'});save();
  const [veil]=audit(run(dir,'preview').dir).warnings;
  assert.equal(veil.hidden,0);
  assert.equal(veil.dimmed,veil.pixels);
  assert.match(veil.issue,/半透明/);
  d.paints.veil='#00000044';save();
  assert.deepEqual(audit(run(dir,'preview').dir).warnings,[]);
  d.paints.veil='#000000';save();
  const [issue]=audit(run(dir,'preview').dir).warnings;
  assert.ok(issue.hidden>0&&issue.pixels===issue.hidden&&issue.id==='title');
});

test('更換主題保留身份和幾何，拒絕沿用舊預覽或修改未定義樣式',t=>{
  const {dir,d,save}=job(t);
  mkdirSync(join(dir,'themes'));d.theme='night';save();
  const f=join(dir,'themes/night.json');
  json(f,{paints:{bg:'#122446'}});
  const a=run(dir,'preview');
  json(f,{paints:{bg:'#210934'},fonts:{main:{color:'#AAFFCC'}}});
  assert.throws(()=>deliver(a.dir),/預覽指紋/);
  const b=run(dir,'preview');
  assert.notEqual(a.digest,b.digest);
  assert.deepEqual(read(join(a.dir,'naming.json')),read(join(b.dir,'naming.json')));
  assert.deepEqual(read(join(a.dir,'spec.json')).views[0].layers.map(l=>l.rect),read(join(b.dir,'spec.json')).views[0].layers.map(l=>l.rect));
  json(f,{paints:{unknown:'#122446'}});assert.throws(()=>run(dir,'plan'),/主題未知樣式/);
});

test('原尺寸比對定位改動，透明背景的隱藏色不計入，容許差值有邊界',t=>{
  const {dir,root}=job(t),p=run(dir,'preview'),ref=join(root,'ref');
  mkdirSync(ref);
  const data=decode(readFileSync(join(p.dir,'views/home.png')));
  data.data[0]+=21;data.data[4]+=16;data.data[(340*30+40)*4+2]^=255;
  savePng(join(ref,'home.png'),data);
  const out=join(root,'diff');
  const result=compareScreens(p.dir,'--reference',ref,out,16);
  assert.equal(result.views[0].changed,2);
  const v=read(join(out,'comparison.json')).views[0];
  assert.equal(v.nonText,1);assert.deepEqual(v.bounds,[0,0,41,31]);
  assert.equal(v.regions[0].id,'title');
  assert.throws(()=>compareScreens(p.dir,'--reference',ref,out),/新的比較目錄/);
  savePng(join(ref,'home.png'),{width:1,height:1,data:Buffer.alloc(4)});
  const wrong=join(root,'wrong');
  assert.throws(()=>compareScreens(p.dir,'--reference',ref,wrong),/尺寸不符/);
  assert.equal(existsSync(wrong),false);
  const one={size:[1,1],layers:[]},a={data:[0,0,0,0]},b={data:[0,255,0,0]};
  assert.equal(difference(a,b,one,0).stats.changed,0);
  b.data[3]=1;assert.equal(difference(a,b,one,0).stats.changed,1);
});

test('未經驗收的截圖不能充作 Unity 證據',t=>{
  const {dir,root}=job(t),b=deliver(run(dir,'preview').dir);
  const ref=join(root,'verified');
  mkdirSync(ref);mkdirSync(join(ref,'Evidence'));
  writeFileSync(join(ref,'Evidence/home.png'),readFileSync(join(b.dir,'views/home.png')));
  json(join(ref,'verified.json'),{reopened:true,reports:[{id:'home',screenshot:'old'}]});
  assert.throws(()=>compareScreens(b.dir,'--unity',ref,join(root,'diff')),/Unity 版本或截圖不符/);
});

test('六份跨風格示例實際生成六份分層 PSD，原圖比對零偏差',t=>{
  const {root}=job(t);
  const {dir}=sample(join(root,'demo'));
  assert.equal(run(dir,'plan').views,6);
  const p=run(dir,'preview'),b=deliver(p.dir);
  assert.ok(verify(b.dir).verified);
  assert.equal(readdirSync(b.dir,{recursive:true}).filter(f=>/\.ps[db]$/i.test(f)).length,6);
  const report=audit(b.dir,{minTarget:40,safe:20,contrast:3});
  assert.deepEqual(report.warnings,[]);assert.equal(report.measured,49);
  assert.equal(report.external.length,7);
  const c=compareScreens(b.dir,'--reference',join(p.dir,'views'),join(root,'evidence'));
  assert.ok(c.views.length===6&&c.views.every(v=>v.changed===0));
});
