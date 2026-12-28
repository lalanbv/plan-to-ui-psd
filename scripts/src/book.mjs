import {dirname,join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {writeFileSync} from 'node:fs';
import {read,inspect,requireThat} from './model.mjs';
import {attachLibrary,checkLibrary,fingerprint} from './library.mjs';

/// <summary>建立新庫或新規格草稿，不直接覆蓋已驗收版本。新檔與來源規格同目錄，保留相對路徑。</summary>
export function bookCommand([action,input,target,output]){
  requireThat(input&&target,'用法 npm run library -- publish 庫定義 新版檔名 或 bind 專案目錄 庫檔案 新規格檔名');
  if(action==='publish'){
    const spec=read(input);
    requireThat(spec.id&&spec.version&&Array.isArray(spec.faces)&&Array.isArray(spec.assets)&&Array.isArray(spec.fonts)&&spec.palette,'共用庫缺少必要欄位');
    const art=spec.assets.map(a=>a.id),fonts=spec.faces.map(f=>f.postscript);
    for(const ids of [art,fonts,spec.fonts.map(f=>f.id)]){
      requireThat(ids.every(id=>typeof id==='string'&&/^[a-zA-Z0-9_-]+$/.test(id))&&new Set(ids).size===ids.length,'庫內識別碼不合法或重複');
    }
    const base=dirname(resolve(input));
    requireThat(dirname(resolve(target))===base,'新庫需與原定義同目錄');
    const book=fingerprint(base,spec);
    writeFileSync(target,JSON.stringify(book,null,2)+'\n',{flag:'wx'});
    return {file:target,version:book.version,art:art.length,faces:fonts.length};
  }
  requireThat(action==='bind'&&output&&dirname(resolve(output))===resolve(input),'新規格請放在指定專案目錄');
  const spec=read(join(input,'ui.json'));
  attachLibrary(input,spec,relative(resolve(input),resolve(target)).replaceAll('\\','/'));
  inspect(input,spec);
  const book=checkLibrary(input,spec,true);
  writeFileSync(output,JSON.stringify(spec,null,2)+'\n',{flag:'wx'});
  return {file:output,version:book.version,art:spec.assets.length,roles:spec.fonts.length};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  console.log(bookCommand(process.argv.slice(2)));
}
