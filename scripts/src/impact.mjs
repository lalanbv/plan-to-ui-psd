import {join} from 'node:path';
import {read,requireThat} from './model.mjs';
import {dependencies} from './library.mjs';

// 變更前後都能查詢。此處只讀使用位置，版本是否可交付由正式建置另驗。
const [key,...dirs]=process.argv.slice(2);
requireThat(key&&dirs.length,'用法 npm run impact -- art/素材編號 專案目錄 [其他專案目錄…]，字型用 font/樣式編號');
for(const dir of dirs){
  const spec=read(join(dir,'ui.json')),result=dependencies(spec)[key];
  const clauses=spec.requirements.filter(r=>result?.requirements.includes(r.id)).map(({source,at,id})=>({source,at,id}));
  console.log(JSON.stringify({dir,title:spec.title,library:spec.library,key,count:result?.uses.length??0,...result,clauses},null,2));
}
