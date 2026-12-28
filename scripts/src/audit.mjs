import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {read,requireThat as ok} from './model.mjs';
import {verify} from './cli.mjs';

/// <summary>按排入的矩形計算圖集使用率，單獨列出間隔及未壓縮 RGBA8 面積，避免誤作裝置實際用量。</summary>
export function atlasUsage({pages,padding}){
  return pages.map(({file,width,height,frames})=>{
    let content=0,occupied=0;
    for(const {rect:[,,w,h]} of frames){
      content+=w*h;
      occupied+=(w+padding*2)*(h+padding*2);
    }
    const pixels=width*height;
    return {file,width,height,frames:frames.length,contentPixels:content,paddingPixels:occupied-content,
      unusedPixels:pixels-occupied,usage:content/pixels,rgba8Bytes:4*pixels};
  });
}

/// <summary>用已登記的畫面像素檢查點擊熱區及內容留白。只標出需要複核之處，不替使用者決定設計規格。</summary>
export function audit(folder,{minTarget=0,safe=0,contrast=0}={}){
  const {stage}=verify(folder);
  ok(stage==='preview'||stage==='build','請提供美術預覽或交付目錄');
  ok([minTarget,safe].every(n=>Number.isSafeInteger(n)&&n>=0)&&Number.isFinite(contrast)&&contrast>=0&&contrast<=21,'點按尺寸、安全邊及對比門檻無效');
  const spec=read(join(folder,'spec.json'));
  const path=join(folder,'contrast.json');
  const scores=existsSync(path)?Object.values(read(path)).flat():[];
  const warnings=[],external=[],views=[];
  for(const v of spec.views){
    const layers=new Map(v.layers.map(l=>[l.id,l]));
    const buttons=(v.controls??[]).filter(c=>c.type==='button');
    const hits=buttons.filter(c=>c.enabled!==false).map(c=>layers.get(c.background));
    const [w,h]=v.size;
    // 只檢查需要完整可見的內容，允許插畫和裝飾滿版。禁用按鈕仍需讓玩家看清狀態。
    const controls=new Map((v.controls??[]).map(c=>[c.background,c.type]));
    for(const l of v.layers){
      const kind=l.font?'文字':controls.get(l.id)==='slider'?'量表':controls.has(l.id)?'按鈕':'';
      if(!kind){continue;}
      const [x,y,width,height]=l.rect;
      const inset=Math.min(x,y,w-x-width,h-y-height);
      if(inset<safe){warnings.push({view:v.id,id:l.id,issue:kind+'進入安全邊',inset,rect:l.rect});}
    }
    for(const a of v.actions){
      if(a.to.startsWith('@')){external.push({view:v.id,from:a.from,event:a.to});}
    }
    for(const [i,l] of hits.entries()){
      const [x,y,width,height]=l.rect;
      if(Math.min(width,height)<minTarget){warnings.push({view:v.id,id:l.id,issue:'點按區過小',rect:l.rect});}
      for(const other of hits.slice(i+1)){
        const [a,b,c,d]=other.rect;
        const dx=Math.min(x+width,a+c)-Math.max(x,a);
        const dy=Math.min(y+height,b+d)-Math.max(y,b);
        if(dx>0&&dy>0){warnings.push({view:v.id,id:l.id,other:other.id,issue:'兩個可用按鈕重疊',area:dx*dy});}
      }
    }
    views.push({id:v.id,enabled:hits.length,disabled:buttons.length-hits.length,meters:(v.controls??[]).filter(c=>c.type==='slider').map(c=>c.value)});
  }
  const glyphs=join(folder,'glyphs.json'),locks=join(folder,'locks.json');
  if(existsSync(glyphs)){
    const data=read(glyphs);
    for(const item of data.missing){warnings.push({...item,issue:'交付字型缺字'});}
    for(const item of data.mismatches){warnings.push({...item,issue:'字型內部名稱不符'});}
  }
  if(existsSync(locks)){
    for(const item of read(locks).issues){warnings.push({...item,issue:'核定資料已偏移'});}
  }
  for(const s of scores){
    if(s.hidden>0){warnings.push({...s,issue:'文字筆畫遭後方繪製的圖層遮擋'});}
    // 與完全遮擋分開統計，讓設計者判斷是否屬於刻意淡出的底頁。
    if(s.dimmed>0&&s.dimmed>=s.pixels*0.05){warnings.push({...s,issue:'文字上方有半透明遮罩'});}
  }
  if(contrast>0){
    if(!existsSync(path)){warnings.push({issue:'無文字對比資料'});}
    for(const s of scores){
      if(!s.pixels||s.p05<contrast){warnings.push({...s,issue:s.pixels?'文字對比偏低':'字形筆畫不足以取樣'});}
    }
  }
  const atlas=join(folder,'atlas.json');
  const atlases=existsSync(atlas)?atlasUsage(read(atlas)):[];
  return {stage,atlases,thresholds:{minTarget,safe,contrast},views,external,measured:scores.length,
    minContrast:scores.length?Math.min(...scores.map(s=>s.p05)):null,warnings};
}
