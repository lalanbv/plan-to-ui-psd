import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtempSync,rmSync,existsSync,writeFileSync,readdirSync} from 'node:fs';
import {init,read,json} from '../src/model.mjs';
import {project} from '../src/design.mjs';
import {run,deliver,verify} from '../src/cli.mjs';
import {savePng} from '../src/render.mjs';

/// <summary>只使用測試自行建立的簡短需求和底圖，避免依賴舊專案、字型庫或圖集。</summary>
function task(t){
  const root=mkdtempSync(join(tmpdir(),'layout-'));
  t.after(()=>{rmSync(root,{recursive:true,force:true});});
  const dir=join(root,'job'),source=join(root,'來源.md');
  writeFileSync(source,'工作結束前可暫停。同步時禁用。');
  init(dir,[source],true);
  const file=join(dir,'design.json'),d=read(file);
  Object.assign(d,{title:'計時',projectId:'Clock',direction:'高對比的綠色介面',size:[403,212],
    requirements:[{id:'time',source:'s1',at:'L1',quote:'同步時禁用',need:'倒數與暫停'}],
    paints:{page:'#143425',button:{fill:'#B4FADE',radius:6,slice:8},bar:'#345443',value:'#58AB72'},
    fonts:{label:{size:18,color:'#113B2F',align:'center'}},
    parts:{main:{id:'base',paint:'page',pad:10,gap:8,children:[
      {id:'row',flow:'row',gap:4,children:[{id:'start',paint:'button'},{id:'end',paint:'button',flex:2}]},
      {id:'bar',span:12,paint:'bar',meter:{value:0.63,fill:'value'}},
      {id:'pause',text:'暫停',font:'label',span:48,paint:'button',button:{to:'locked',effect:'同步'}}]}},
    views:[{id:'desktop',screen:'計時',state:'運行',req:'time',layout:{use:'main'}},
      {id:'locked',screen:'計時',state:'同步',req:'time',size:[230,420],layout:{use:'main'},
        patch:{pause:{text:'同步中',button:{enabled:false}}}}]});
  const save=()=>{json(file,d);};
  save();
  return {dir,source,d,save};
}

test('橫豎版共用元件、比例捨入、九宮格、精確進度、文字及禁用資訊直接交付',t=>{
  const {dir}=task(t);
  const {spec}=project(dir,'plan');
  assert.deepEqual(spec.views[0].layers.slice(1,3).map(x=>x.rect),[[10,10,126,116],[140,10,253,116]]);
  assert.deepEqual(spec.requirements[0].views,['desktop','locked']);
  const plan=run(dir,'plan');
  assert.deepEqual(read(join(plan.dir,'orders.json')),[]);
  const preview=run(dir,'preview');
  const build=deliver(preview.dir),folder=join(build.dir,'UGUI'),m=read(join(folder,'manifest.json'));
  assert.equal(m.views.length,2);
  assert.equal(m.views[0].controls[0].value,0.63);
  assert.equal(m.views[1].controls[1].enabled,false);
  assert.equal(m.views[1].actions.length,0);
  assert.equal(m.views[1].entries.find(e=>e.kind==='Text').text,'同步中');
  assert.equal(m.slices.filter(s=>s.border[0]===8).length,1);
  assert.equal(readdirSync(join(dir,'out'),{recursive:true}).filter(x=>x.endsWith('.psd')).length,2);
  assert.deepEqual(readdirSync(join(dir,'art')),[]);
  assert.ok(!existsSync(join(build.dir,'slices'))&&!existsSync(join(build.dir,'atlas')));
  assert.ok(verify(build.dir).verified);
});
test('重複建置核對手修，不覆蓋，不產生第二份成品',t=>{
  const {dir}=task(t);
  const preview=run(dir,'preview'),built=deliver(preview.dir);
  writeFileSync(join(built.dir,'UGUI/manifest.json'),'手修');
  assert.throws(()=>deliver(preview.dir),/交付檔案已變更/);
  assert.equal(readdirSync(join(dir,'out')).length,2);
});
test('疊放座標相對於內框，缺圖時只產生外部素材工單',t=>{
  const {dir,d,save}=task(t);
  d.images={badge:{size:[16,16],prompt:'標誌'}};
  d.parts.main={id:'canvas',flow:'overlay',pad:[3,5,4,6],paint:'page',children:[{id:'icon',image:'badge',rect:[4,7,16,16]}]};
  d.views.length=1;save();
  const wire=run(dir,'plan');
  assert.deepEqual(read(join(wire.dir,'orders.json')).map(x=>x.id),['badge']);
  assert.deepEqual(read(join(wire.dir,'spec.json')).views[0].layers[1].rect,[7,12,16,16]);
  assert.throws(()=>run(dir,'preview'),/badge.png/);
  savePng(join(dir,'art/badge.png'),{width:16,height:16,data:Buffer.alloc(1024,255)});
  assert.equal(deliver(run(dir,'preview').dir).views,1);
});
test('禁止循環元件、錯誤覆寫、重複識別、越界和未知欄位',t=>{
  const {dir,d,save}=task(t),orig=structuredClone(d);
  for(const [patch,reason] of [
    [()=>{d.parts.main={use:'main'};},/循環/],
    [()=>{d.views[1].patch.xx={text:'無效'};},/未找到/],
    [()=>{d.parts.main.children[0].id='bar';},/重複/],
    [()=>{d.parts.main.children[1].span=300;},/超出可用空間/],
    [()=>{d.parts.main={id:'area',flow:'overlay',children:[{id:'plate',rect:[0,5,10,240],paint:'bar'}]};},/超出父容器/],
    [()=>{d.parts.main.children[2].button.enabled=false;},/禁用/],
    [()=>{d.parts.main.children[2].button=false;},/需要物件/],
    [()=>{d.parts.main.foo=123;},/未支援欄位/]
  ]){
    Object.assign(d,structuredClone(orig));patch();save();
    assert.throws(()=>project(dir,'plan'),reason);
  }
});
test('未覆蓋狀態、後改需求和兩種規格混用均拒絕',t=>{
  const {dir,d,save}=task(t);
  d.requirements.push({id:'future',need:'缺頁',at:'L1',source:'s1',views:['locked']});save();
  assert.throws(()=>run(dir,'plan'),/缺少對應/);
  d.requirements.pop();save();
  const preview=run(dir,'preview');
  d.direction='暖色';save();
  assert.throws(()=>deliver(preview.dir),/預覽指紋/);
  json(join(dir,'ui.json'),{});
  assert.throws(()=>project(dir,'plan'),/同時/);
});
