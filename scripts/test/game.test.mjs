import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {json,read,init} from '../src/model.mjs';
import {run,deliver} from '../src/cli.mjs';
import {project} from '../src/design.mjs';
import {audit} from '../src/audit.mjs';
import {showcase,pair} from '../src/showcase.mjs';
import {dependency} from '../dependencies.mjs';

/// <summary>只使用文字及基本幾何素材，令跨類型測試能在沒有案例、沒有引擎的環境執行。</summary>
function scene(t,size=[480,270]){
  const base=mkdtempSync(join(tmpdir(),'game-layout-'));
  t.after(()=>{rmSync(base,{recursive:true,force:true});});
  const file=join(base,'plan.md'),dir=join(base,'artwork');
  writeFileSync(file,'呈現指定選項，點擊後前往另一狀態。');
  init(dir,[file],true);
  const path=join(dir,'design.json'),data=read(path);
  const d={...data,projectId:'InterfaceTest',title:'試作',direction:'清晰、明暗分明',size,
    requirements:[{id:'r',source:'s1',at:'L1',need:'操作與顯示'}],
    paints:{bg:'#123445',paper:'#F8ECE0',text:'#FFCC22',dark:'#051728',
      star:{box:16,paths:[{d:'M8 0 L16 8 L8 16 L0 8 Z',fill:'#FFCC22'}]}},
    fonts:{label:{size:17,align:'center',color:'#152531'}},views:[]};
  const save=()=>{json(path,d);};
  return {dir,d,base,save};
}
/// <summary>建立完整的單一狀態。</summary>
function page(id,layout){return {id,layout,screen:id,state:'展示',req:'r'};}

test('直式背包與商店使用同一格模板，奇數像素捨入、不滿一列與重排後穩定身份',t=>{
  const {d,dir,save}=scene(t,[377,607]);
  d.parts.slot={id:'slot',paint:'paper',children:[{id:'icon',paint:'star'},{id:'qty',font:'label',text:'1',span:35}]};
  const cells=['food','gem','coin','map','key'].map(scope=>({use:'slot',scope}));
  const v=page('bag',{id:'base',columns:3,flow:'grid',pad:7,gap:5,children:cells});
  v.patch={coin_qty:{text:'999+'}};
  d.views=[v];save();
  const preview=run(dir,'preview');
  const layers=read(join(preview.dir,'spec.json')).views[0].layers;
  assert.equal(layers.find(x=>x.id==='coin_qty').text,'999+');
  assert.deepEqual(layers.find(x=>x.id==='coin_slot').rect,[252,7,118,294]);
  assert.deepEqual(layers.find(x=>x.id==='map_slot').rect,[7,306,118,294]);
  const names=read(join(preview.dir,'naming.json'));
  cells.reverse();save();
  const next=run(dir,'preview');
  const updated=read(join(next.dir,'naming.json'));
  assert.equal(names.views.bag.layers.coin_qty.id,updated.views.bag.layers.coin_qty.id);
  assert.equal(deliver(next.dir).views,1);
});

test('戰鬥、競速與音遊儀表依每個設計畫布貼右下，中心採相對錨點，極端比例越界中止',t=>{
  const {dir,d,save}=scene(t);
  d.parts.hud={id:'screen',paint:'bg',flow:'overlay',pad:10,children:[
    {id:'reticle',paint:'star',anchor:[.5,.5],rect:[0,0,32,32]},
    {id:'cooldown',paint:'paper',anchor:[1,1],rect:[-4,-7,96,30]}]};
  d.views=[[840,360],[270,480],[320,320]].map((size,i)=>({...page('v'+i,{use:'hud'}),size}));save();
  const spec=project(dir,'plan').spec;
  for(const v of spec.views){
    const [w,h]=v.size;
    assert.deepEqual(v.layers[1].rect,[w/2-16,h/2-16,32,32]);
    assert.deepEqual(v.layers[2].rect,[w-110,h-47,96,30]);
  }
  assert.equal(deliver(run(dir,'preview').dir).views,3);
  d.parts.hud.children[1].rect[0]=3;save();
  assert.throws(()=>project(dir,'plan'),/超出父容器/);
});

test('空能量、部分生命、滿進度都保留可編輯原圖和有效控件，零值合成不露出填充',t=>{
  const {dir,d,save}=scene(t,[260,90]);
  d.views=[page('energy',{id:'root',children:[0,.35,1].map((value,i)=>({id:'bar'+i,paint:'bg',meter:{fill:'text',value}}))})];save();
  const b=deliver(run(dir,'preview').dir);
  const m=read(join(b.dir,'UGUI/manifest.json'));
  assert.deepEqual(m.views[0].controls.map(c=>c.value),[0,.35,1]);
  const doc=dependency('ag-psd').readPsd(readFileSync(join(b.dir,'UGUI',m.views[0].file)),{useImageData:true});
  const fill=doc.children[0].children[1];
  assert.equal(fill.opacity,0);assert.equal(fill.imageData.width,260);
  assert.equal(fill.imageData.data[0],255);
  assert.equal(doc.imageData.data[0],18);
  assert.equal(doc.imageData.data[260*60*4],255);
});

test('圖文選項歸入同個按鈕，分支對話有返回與外部事件，獨立展示不執行外部內容',t=>{
  const {dir,d,base,save}=scene(t);
  d.entry='talk';d.title='文字</script><script>bad()</script>';
  d.views=[page('talk',{id:'yes',paint:'paper',pad:12,flow:'row',button:{to:'map',effect:'進入世界地圖'},children:[
    {id:'mark',paint:'star',span:64},{id:'title',text:'前往',font:'label'}]}),
    page('map',{id:'nav',children:[{id:'back',paint:'bg',button:{to:'talk',effect:'返回'}},{id:'save',paint:'text',button:{to:'@save',effect:'記錄存檔'}}]})];
  save();
  const b=deliver(run(dir,'preview').dir),routes=read(join(b.dir,'routes.json'));
  assert.equal(routes.paths.map[0].button,'yes');assert.equal(routes.external.length,1);
  const m=read(join(b.dir,'UGUI/manifest.json'));
  assert.deepEqual(m.views[0].entries.filter(e=>e.kind!=='Group').map(e=>e.tag),['bg','img','txt']);
  assert.equal(new Set(m.views[0].entries.slice(1).map(e=>e.parentId)).size,1);
  const path=join(base,'show.html');
  assert.equal(showcase(b.dir,path).enabled,3);
  assert.ok(!readFileSync(path,'utf8').includes('<script>bad()'));
  assert.throws(()=>showcase(b.dir,path),/EEXIST/);
  assert.throws(()=>showcase(b.dir,join(b.dir,'test.html')),/之外/);
  d.views[0].layout.button={to:'@external',effect:'外部'};save();
  assert.throws(()=>project(dir,'plan'),/無法到達 map/);
  d.views[0].layout.children[0].button={enabled:false};save();
  assert.throws(()=>project(dir,'plan'),/嵌套/);
});

test('策略地圖上重疊的點按區、工具列安全邊和低對比文字都能定位',t=>{
  const {d,dir,save}=scene(t);
  d.views=[page('map',{id:'canvas',flow:'overlay',paint:'bg',children:[
    {id:'first',rect:[0,0,32,32],paint:'text',button:{to:'@event',effect:'事件'}},
    {id:'second',rect:[26,23,72,72],paint:'paper',button:{to:'@event',effect:'事件'}},
    {id:'legend',rect:[112,130,172,85],text:'地圖資訊',font:'label'}]})];save();
  const result=audit(run(dir,'preview').dir,{minTarget:56,safe:16,contrast:4});
  assert.equal(result.warnings.length,4);
  assert.equal(result.warnings.find(w=>w.other).area,54);
  assert.equal(result.external.length,2);
});

test('網格間距、錨點、向量圖示與元件範圍的錯誤均提早拒絕',t=>{
  const {dir,d,save}=scene(t);
  const node={id:'grid',flow:'grid',columns:0,children:[{id:'a',paint:'star'},{id:'b',paint:'bg'}]};
  d.views=[page('tiles',node)];save();
  assert.throws(()=>project(dir,'plan'),/欄數/);
  node.columns=2;node.gap=900;save();assert.throws(()=>project(dir,'plan'),/間距/);
  node.gap=1;node.children[0].anchor=[0,0];save();assert.throws(()=>project(dir,'plan'),/網格不可/);
  delete node.children[0].anchor;
  d.paints.star.paths[0].d='invalid';save();assert.throws(()=>project(dir,'plan'),/圖標/);
  node.scope='item';save();assert.throws(()=>project(dir,'plan'),/scope/);
});

test('棋盤和節奏遊戲沿用同一組符號，分別輸出 64 格、四條音軌，末格貼齊內框',t=>{
  const {d,dir,save}=scene(t,[512,512]);
  const cells=Array.from({length:64},(_,i)=>({id:'tile_'+i,paint:(i+Math.floor(i/8))%2?'star':'dark'}));
  const board=page('board',{id:'tiles',pad:8,gap:4,flow:'grid',columns:8,children:cells});
  const lanes=Array.from({length:4},(_,i)=>({id:'lane_'+i,flow:'overlay',paint:'bg',children:[
    {id:'beat_'+i,anchor:[.5,1],rect:[0,-i*128,48,48],paint:'star'}]}));
  const rhythm={...page('rhythm',{id:'track',pad:20,gap:4,flow:'row',children:lanes}),size:[360,800]};
  d.views=[board,rhythm];save();
  const b=deliver(run(dir,'preview').dir);
  const [tiles,track]=read(join(b.dir,'spec.json')).views;
  assert.equal(tiles.layers.length,64);
  const [x,y,w,h]=tiles.layers.at(-1).rect;
  assert.deepEqual([x+w,y+h],[504,504]);
  assert.deepEqual(track.layers.filter(l=>l.id.startsWith('beat_')).map(l=>l.rect[1]),[732,604,476,348]);
  assert.equal(b.views,2);
});

test('即使禁用狀態也檢查安全邊，展示頁拒收錯版證據與未重啟驗收',t=>{
  const {d,dir,base,save}=scene(t);
  d.views=[page('shop',{id:'card',paint:'dark',children:[
    {id:'cost',text:'150',font:'label'},
    {id:'buy',paint:'paper',button:{enabled:false}},
    {id:'progress',paint:'bg',meter:{fill:'text',value:.3}}]})];save();
  const b=deliver(run(dir,'preview').dir);
  assert.deepEqual(audit(b.dir,{safe:4}).warnings.map(row=>row.id),['cost','buy','progress']);
  const target=join(base,'offline.html'),file=join(base,'verified.json');
  const result={reopened:false,reports:[{id:'shop',psd:'older'}]};
  json(file,result);assert.throws(()=>showcase(b.dir,target,base),/重啟/);
  result.reopened=true;
  json(file,result);assert.throws(()=>showcase(b.dir,target,base),/相同 PSD/);
});

test('長方形視框等比置中，水平漸變可橫跨按鈕，路徑前可留白',t=>{
  const {d,dir,save}=scene(t,[120,80]);
  d.paints.ribbon={box:[60,20],paths:[{d:' M0 0 H60 V20 H0 Z ',fill:['#FF0000','#0000FF'],axis:'x'}]};
  d.views=[page('ribbon',{id:'action',paint:'ribbon',button:{enabled:false}})];
  save();
  const p=run(dir,'preview');
  const {PNG}=dependency('pngjs');
  const img=PNG.sync.read(readFileSync(join(p.dir,'views/ribbon.png')));
  const pixel=(x,y)=>{return [...img.data.subarray((120*y+x)*4,(120*y+x+1)*4)];};
  assert.equal(pixel(40,4)[3],0);
  assert.ok(pixel(3,25)[0]>230&&pixel(112,25)[2]>230);
  // 8 位元色階取整可差一級。沿整個寬度檢查方向、理論色值及垂直一致性。
  for(let x=1;x<119;x++){
    const upper=pixel(x,22),lower=pixel(x,57);
    const blue=Math.round(255*(x+.5)/120);
    for(const [channel,target] of [255-blue,0,blue,255].entries()){
      assert.ok(Math.abs(upper[channel]-target)<=1);
      assert.ok(Math.abs(lower[channel]-upper[channel])<=1);
    }
  }
  assert.equal(deliver(p.dir).views,1);
});

test('拒絕錯誤視框、未知漸層方向、顏色與長度',t=>{
  const {d,dir,save}=scene(t);
  const path={d:'M0 0H16V16Z',fill:['#F1F1F1','#223344']};
  d.views=[page('button',{id:'node',paint:'art'})];
  for(const art of [{box:[16],paths:[path]},{box:[16,0],paths:[path]},
    {box:16,paths:[{...path,axis:'z'}]},{box:16,paths:[{...path,fill:['#123456']}]},
    {box:16,paths:[{...path,fill:['red','black']}]},{axis:'x',fill:'#121212'}]){
    d.paints.art=art;save();
    assert.throws(()=>run(dir,'plan'),/圖標|漸層/);
  }
});

test('兩色簡寫套用到不同長度的量表，填充切圖各自保留尺寸',t=>{
  const {d,dir,save}=scene(t,[400,100]);
  d.paints.bright=['#FFE6BB','#AB7722'];
  d.views=[page('gauges',{id:'base',children:[0,.4,1].map((value,i)=>({
    id:'meter'+i,paint:'dark',span:20,meter:{value,fill:'bright'}
  }))})];save();
  const p=run(dir,'preview'),spec=read(join(p.dir,'spec.json'));
  const bars=spec.views[0].layers.filter(x=>x.id.endsWith('_fill'));
  assert.deepEqual(bars.map(x=>spec.assets.find(a=>a.id===x.asset).size[0]),[400,160,400]);
  assert.equal(deliver(p.dir).views,1);
});

test('雙稿按畫面鍵同步，重排與不同按鈕可共存，資料字串保持原樣',t=>{
  const {d,dir,base,save}=scene(t);
  d.entry='harbor';d.title='甲</script> $&';
  d.views=[page('harbor',{id:'start',paint:'paper',button:{to:'sea',effect:'出港'}}),
    page('sea',{id:'stop',paint:'bg',button:{enabled:false}})];
  save();
  const a=deliver(run(dir,'preview').dir).dir;
  d.views.reverse();d.title='乙';
  d.views[0].layout.button={to:'harbor',effect:'回港'};save();
  const b=deliver(run(dir,'preview').dir).dir,path=join(base,'pair.html');
  const result=pair(a,b,path);
  assert.equal(result.rendered,false);assert.equal(result.views,2);
  assert.deepEqual(result.enabled,[1,2]);assert.deepEqual(result.disabled,[1,0]);
  const html=readFileSync(path,'utf8');
  const data=JSON.parse(html.match(/^const data=(.+);$/m)[1]);
  assert.ok(!html.includes('甲</script>'));
  assert.equal(data[0].title,'甲</script> $&');
  assert.deepEqual(data.map(x=>x.pages[0].id),['harbor','sea']);
  assert.throws(()=>pair(a,b,path),/EEXIST/);
  assert.throws(()=>pair(a,b,join(b,'pair.html')),/之外/);
  assert.throws(()=>pair(a,b,path,base),/兩份引擎/);
});

test('雙稿拒收改過尺寸、缺頁或入口不同的版本',t=>{
  const {d,dir,base,save}=scene(t);
  const build=()=>{save();return deliver(run(dir,'preview').dir).dir;};
  d.views=[page('home',{id:'start',paint:'paper',button:{to:'sea',effect:'出港'}}),
    page('sea',{id:'stop',paint:'bg',button:{to:'home',effect:'回港'}})];
  d.entry='home';
  const a=build(),path=join(base,'pair.html');
  d.entry='sea';assert.throws(()=>pair(a,build(),path),/入口/);
  d.entry='home';d.views[1].size=[400,240];assert.throws(()=>pair(a,build(),path),/尺寸/);
  d.views.pop();d.views[0].layout.button={enabled:false};
  assert.throws(()=>pair(a,build(),path),/畫面數/);
});
