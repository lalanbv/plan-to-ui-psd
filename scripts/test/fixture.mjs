import {dependency} from '../dependencies.mjs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';
const { GlobalFonts }=dependency('@napi-rs/canvas');
import { init, read, json } from '../src/model.mjs';
import { savePng } from '../src/render.mjs';
import { run } from '../src/cli.mjs';

/// <summary>用可辨別四角、半透明邊緣的像素校準圖測試縮放和切片，不依賴任何遊戲題材。</summary>
export function pattern(w, h, seed, opaque = false) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      data[i] = (x + seed * 27) % 256;
      data[i + 1] = (y + seed * 42) % 256;
      data[i + 2] = (x + y + seed * 31) % 256;
      data[i + 3] = opaque ? 255 : Math.min(255, Math.min(x,y,w-1-x,h-1-y) * 63);
    }
  }
  return { width: w, height: h, data };
}

/// <summary>建立跨方向、跨狀態的合約測試資料。預設不下載字型。</summary>
export function fixture(path) {
  mkdirSync(path, { recursive: true });
  const file = join(path, '原始測試.txt');
  writeFileSync(file, '檢查跨版面元件\n檢查文字和不同狀態\n不呈現的項目\n');
  const dir = join(path, 'job');
  init(dir, [file]);
  const spec = read(join(dir, 'ui.json'));
  const ids = ['wide','tall','alert'];
  const family = ['Heiti TC','Arial','DejaVu Sans'].find((name) => GlobalFonts.has(name));
  const postscript = { 'Heiti TC':'STHeitiTC-Medium', 'Arial':'ArialMT', 'DejaVu Sans':'DejaVuSans' }[family];
  Object.assign(spec, {
    title:'介面合約測試', direction:'幾何校準', maxAtlas:128, assumptions:['僅測試格式，未指定遊戲題材。'],
    requirements:[
      {id:'regions', source:'s1',at:'L1',quote:'檢查跨版面元件',need:'多尺寸',kind:'ui',views:ids},
      {id:'copy', source:'s1',at:'L2',need:'多語系和狀態',kind:'ui',views:ids},
      {id:'internal', source:'s1',at:'L3',need:'不呈現',kind:'excluded',reason:'無介面影響'}
    ],
    fonts:[{id:'label',family,postscript,size:20,color:'#d4eeee',align:'center',leading:27}],
    assets:[
      {id:'base',size:[32,32],pack:null,border:[8,8,8,8],alpha:'opaque',prompt:'底層'},
      {id:'alpha',size:[84,84],pack:'shared',alpha:'transparent',prompt:'校準圖一'},
      {id:'beta',size:[96,96],pack:'shared',alpha:'transparent',prompt:'校準圖二'},
      {id:'gamma',size:[24,24],pack:'extra',alpha:'transparent',prompt:'校準圖三'}
    ],
    views:ids.map((id,i)=>{
      const [w,h] = i===1 ? [280,500] : [500,280];
      return {
        id, size:[w,h], screen:'介面檢查', state:['橫向','直向','提示'][i],locale:i===2?'en':'zh-Hant',
        layers:[
          {id:'back',group:'底層',req:['regions'],rect:[0,0,w,h],asset:'base'},
          {id:'icon',group:'內容',req:['regions'],rect:[32,28,96,96],asset:i===1?'beta':'alpha'},
          {id:'mark',group:'內容',req:['regions'],rect:[w-56,30,24,24],asset:'gamma'},
          {id:'caption',group:'內容',req:['copy'],rect:[20,h-120,w-40,82],text:i===2?'Status': '繁體文字\nAa 123',font:'label',binding:'test.title'}
        ],
        controls:[{group:'內容',background:'icon',type:'button'}],
        actions:[{from:'icon',event:'點擊',to:ids[i+1]??'@exit',effect:'切換狀態'}]
      };
    })
  });
  for (const [i,a] of spec.assets.entries()) {
    savePng(join(dir,'art',a.id+'.png'),pattern(...a.size,i+1,a.alpha==='opaque'));
  }
  json(join(dir,'ui.json'),spec);
  return { dir, spec, file };
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const { dir }=fixture(resolve(process.argv[2]));
  console.log(run(dir,'build').dir);
}
