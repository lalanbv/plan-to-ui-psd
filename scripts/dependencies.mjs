import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {existsSync,readFileSync,mkdirSync,mkdtempSync,copyFileSync,renameSync,rmSync} from 'node:fs';
import {homedir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';

const root=dirname(fileURLToPath(import.meta.url));
const key=createHash('sha256').update(readFileSync(join(root,'package-lock.json'))).digest('hex').slice(0,16);
const parent=resolve(process.env.PLAN_UI_CACHE||join(homedir(),'.cache','plan-to-ui-psd'));
export const cache=join(parent,[process.platform,process.arch,process.versions.modules,key].join('-'));
const local=join(root,'node_modules');
const from=existsSync(local)?root:cache;
const load=createRequire(join(from,'package.json'));

/// <summary>只解析技能固定的依賴，與策劃或輸出專案的依賴隔離。</summary>
export function dependency(name){
  if(!existsSync(join(from,'node_modules'))){throw new Error('首次使用請執行 node "'+join(root,'ui.mjs')+'" setup');}
  return load(name);
}

/// <summary>鎖檔、平台與 Node 版本決定快取。裝好並驗證後才發布，失敗只清理本次建立的暫存目錄。</summary>
export function setup(offline=false){
  if(Number(process.versions.node.split('.')[0])<22){throw new Error('需要 Node.js 22 或更新版本');}
  if(!existsSync(join(from,'node_modules'))){
    mkdirSync(parent,{recursive:true});
    const tmp=mkdtempSync(join(parent,'.install-'));
    try{
      for(const name of ['package.json','package-lock.json']){copyFileSync(join(root,name),join(tmp,name));}
      const args=['ci','--ignore-scripts','--no-fund','--no-audit',offline?'--offline':'--prefer-offline'];
      execFileSync(process.platform==='win32'?'npm.cmd':'npm',args,{cwd:tmp,stdio:'inherit',shell:process.platform==='win32'});
      const test=createRequire(join(tmp,'package.json'));
      for(const name of ['@napi-rs/canvas','ag-psd','pngjs','ajv','fontkit']){test(name);}
      renameSync(tmp,cache);
    }finally{rmSync(tmp,{force:true,recursive:true});}
  }
  for(const name of ['@napi-rs/canvas','ag-psd','pngjs','ajv','fontkit']){dependency(name);}
  console.log('依賴可用',from);
}
