import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtempSync,rmSync,existsSync,writeFileSync,readFileSync} from 'node:fs';
import {atlasUsage} from '../src/audit.mjs';
import {splitSheet} from '../src/sheet.mjs';
import {dependency} from '../dependencies.mjs';
import {read,sha} from '../src/model.mjs';
const {PNG}=dependency('pngjs');

/// <summary>用非整除的透明圖表核對每個圖格的位置及透明邊界。</summary>
function source(t){
  const base=mkdtempSync(join(tmpdir(),'icon sheet '));
  t.after(()=>{rmSync(base,{recursive:true,force:true});});
  const input=join(base,'圖表.png'),out=join(base,'分件');
  const png=new PNG({width:15,height:13});
  png.data.fill(0);
  for(const [i,[x,y]] of [[4,3],[11,3],[4,10],[11,10]].entries()){
    png.data.set([i+1,255,33,248],(y*15+x)*4);
  }
  const save=()=>{writeFileSync(input,PNG.sync.write(png));};
  save();
  return {input,out,png,save};
}
test('四格分件以閱讀順序輸出，含座標、摘要、透明度與奇數餘數',t=>{
  const {input,out,png,save}=source(t);
  png.data[3]=1;save();
  const ids=['oil','coin','glass','lamp'],r=splitSheet(input,out,2,ids);
  assert.deepEqual(read(join(out,'sheet.json')),r);
  assert.equal(r.source,sha(readFileSync(input)));
  assert.deepEqual(r.tiles.map(a=>a.rect),[[0,0,8,7],[8,0,7,7],[0,7,8,6],[8,7,7,6]]);
  assert.equal(r.tiles[0].edge,1);
  const back=new PNG({width:15,height:13});
  for(const [i,a] of r.tiles.entries()){
    const bytes=readFileSync(join(out,ids[i]+'.png'));
    assert.equal(sha(bytes),a.sha256);
    const [x,y,w,h]=a.rect;
    PNG.bitblt(PNG.sync.read(bytes),back,0,0,w,h,x,y);
  }
  assert.deepEqual(back.data,png.data);
  assert.throws(()=>splitSheet(input,out,2,ids),/已存在/);
  assert.deepEqual(read(join(out,'sheet.json')),r);
});

test('空格、跨格、殘缺行與重複鍵均不能留下半套道具',t=>{
  const {input,out,png,save}=source(t);
  const ids=['a','b','c','d'];
  for(const [n,keys] of [[0,ids],[3,ids],[2,['a','a']],[1,['../a']],[1,['shape_1']]]){
    assert.throws(()=>splitSheet(input,out,n,keys));
    assert.ok(!existsSync(out));
  }
  png.data[(10*15+11)*4+3]=0;save();
  assert.throws(()=>splitSheet(input,out,2,ids),/圖格為空/);
  assert.ok(!existsSync(out));
  png.data[(10*15+8)*4+3]=8;save();
  assert.throws(()=>splitSheet(input,out,2,ids),/邊界/);
  assert.ok(!existsSync(out));
});

test('圖集把內容、留邊及空白分開計算，四張道具含留邊可省去四分之三空間',()=>{
  const report=atlasUsage({padding:2,pages:[512,508].map(n=>({
    file:'atlas/oil',width:2048,height:n===512?2048:512,
    frames:Array.from({length:4},(_,i)=>({rect:[2+(i%(n===512?3:4))*(n+4),2+(i===3&&n===512?516:0),n,n]}))
  }))});
  assert.equal(report[0].usage,.25);
  assert.equal(report[0].rgba8Bytes,4*report[1].rgba8Bytes);
  assert.equal(report[1].unusedPixels,0);
  assert.equal(report[1].paddingPixels,4*(512**2-508**2));
  assert.equal(report[1].contentPixels,4*508**2);
});
