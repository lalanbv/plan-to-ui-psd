import {dependency} from '../dependencies.mjs';
import {join,dirname,resolve} from 'node:path';
import {isDeepStrictEqual as same} from 'node:util';
import {readFileSync,existsSync} from 'node:fs';
const {GlobalFonts}=dependency('@napi-rs/canvas');
import {read,sha,requireThat} from './model.mjs';

const loaded=new Map();
/// <summary>未啟用共用庫時，沿用單案素材位置。</summary>
export function artRoot(dir,spec){
  return join(spec.library?dirname(resolve(dir,spec.library.file)):dir,'art');
}
/// <summary>產生鎖定記錄時只對素材和字型讀檔，不隱式覆寫已審版本。線框階段允許待生圖項目。</summary>
export function fingerprint(base,book,draft=false){
  const hashes={};
  for(const a of book.assets){
    const file=join(base,'art',a.id+'.png');
    hashes[a.id]=draft&&!existsSync(file)?null:sha(readFileSync(file));
  }
  const faces=book.faces.map(face=>({...face,sha256:sha(readFileSync(join(base,'fonts',face.postscript+'.ttf')))}));
  return {...book,faces,hashes};
}
/// <summary>從共用庫挑取實際使用的定義。由名稱解析一次，避免每個畫面各自複製尺寸和顏色。</summary>
export function attachLibrary(dir,spec,file){
  const path=resolve(dir,file),book=read(path);
  const layers=spec.views.flatMap(v=>v.layers);
  spec.library={file,sha256:sha(readFileSync(path))};
  for(const [field,key] of [['assets','asset'],['fonts','font']]){
    const ids=new Set(layers.map(l=>l[key]).filter(Boolean));
    spec[field]=book[field].filter(x=>ids.delete(x.id));
    requireThat(!ids.size,'未登記的共用項目 '+[...ids].join(','));
  }
}
/// <summary>檢查字型來源、素材版本、固定區域和元件角色。每次建置還會查原圖雜湊，拒絕未核對的改圖。</summary>
export function checkLibrary(dir,spec,verifyImages=false){
  const path=resolve(dir,spec.library.file),book=read(path);
  requireThat(sha(readFileSync(path))===spec.library.sha256,'共用庫版本改變，請重新評估影響範圍');
  for(const key of ['assets','fonts','faces']){
    const index=new Map(book[key].map(a=>[a.id??a.postscript,a]));
    requireThat(index.size===book[key].length,key+' 共用識別碼重複');
    for(const x of spec[key]??[]){
      requireThat(same(x,index.get(x.id)),'偏離共用定義 '+x.id);
    }
  }
  for(const f of book.faces){
    requireThat(/^[a-zA-Z0-9_-]+$/.test(f.postscript),'字型檔名不合法');
    const filename=join(dirname(path),'fonts',f.postscript+'.ttf');
    requireThat(sha(readFileSync(filename))===f.sha256,f.postscript+' 字型版本錯誤');
    if(!loaded.has(f.family)){
      requireThat(GlobalFonts.registerFromPath(filename,f.family),'字型註冊失敗 '+f.family);
      loaded.set(f.family,f.sha256);
    }
    requireThat(loaded.get(f.family)===f.sha256,'同名異版字型，請另起一個建置程序');
  }
  for(const f of spec.fonts){
    requireThat(book.faces.some(v=>v.family===f.family&&v.postscript===f.postscript)&&Object.values(book.palette).includes(f.color),f.id+' 字型或顏色未登記');
  }
  if(verifyImages){
    for(const a of spec.assets){
      requireThat(book.hashes[a.id]===sha(readFileSync(join(artRoot(dir,spec),a.id+'.png'))),a.id+' 素材指紋不符，請先分析變更再發布新版');
    }
  }
  for(const v of spec.views){
    const map=new Map(v.layers.map(l=>[l.id,l]));
    for(const [id,rule] of Object.entries(book.fixed??{})){
      const l=map.get(id);
      if(!l&&rule.optional){continue;}
      requireThat(l&&(!rule.rect||same(l.rect,rule.rect))&&(!rule.styles||rule.styles.includes(l.font??l.asset)),v.id+'/'+id+' 固定元件位置或樣式不符');
    }
    for(const l of v.layers){
      if(l.asset){
        const sizes=book.sizes?.[l.asset];
        requireThat(!sizes||sizes.some(size=>same(size,l.rect.slice(2))),v.id+'/'+l.id+' 尺寸偏離元件規範');
      }
    }
    for(const c of v.controls??[]){
      const options=book.roles?.[c.type==='button'&&c.enabled===false?'disabled':c.type];
      requireThat(!options||options.includes(map.get(c.background).asset),v.id+'/'+c.group+' 控件外觀與狀態矛盾');
    }
  }
  return book;
}
/// <summary>列出每個素材和文字樣式的直接使用位置，同時列出牽涉的策劃條款。</summary>
export function dependencies(spec){
  const result={};
  for(const v of spec.views){
    for(const l of v.layers){
      const key=l.asset?'art/'+l.asset:'font/'+l.font;
      const node=result[key]??={views:[],uses:[],requirements:[]};
      if(!node.views.includes(v.id)){node.views.push(v.id);}
      node.uses.push(v.id+'/'+l.id);
      for(const id of l.req){if(!node.requirements.includes(id)){node.requirements.push(id);}}
    }
  }
  return result;
}
