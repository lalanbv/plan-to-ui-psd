#!/usr/bin/env node
import {resolve,join,dirname,sep} from 'node:path';
import {existsSync,realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {setup} from './dependencies.mjs';

const usage=`node scripts/ui.mjs setup [--offline]
node scripts/ui.mjs split <透明 PNG> <新輸出目錄> <每行格數> <素材編號…>
node scripts/ui.mjs sample <新的範例目錄>
node scripts/ui.mjs init <新工作目錄> <策劃案> [參考檔…] [--full]
node scripts/ui.mjs status|plan|preview <工作目錄>
node scripts/ui.mjs build <美術預覽目錄> [--atlas]
node scripts/ui.mjs verify <輸出目錄>
node scripts/ui.mjs audit <預覽或建置目錄> [最小點按像素 安全邊像素 文字對比門檻]
node scripts/ui.mjs compare <預覽或建置目錄> --reference|--unity <參考 PNG 或驗收目錄> <新比較目錄> [容許色差]
node scripts/ui.mjs pair <左建置目錄> <右建置目錄> <新檔.html> [左驗收目錄 右驗收目錄]
node scripts/ui.mjs showcase <建置目錄> <新 HTML 檔> [Unity 驗收目錄]
node scripts/ui.mjs unity <建置目錄> <Unity 版本> <新驗收目錄>`;

/// <summary>簡短列出可直接開啟的結果和驗收範圍，完整細節保留在報告。</summary>
function summary(r){
  const {dir,review,stage,views,open,digest,psdLayers,nativeChecked,reused=false}=r;
  const result={stage,dir,review,views,open,digest};
  if(stage==='build'){Object.assign(result,{delivery:join(dir,'UGUI'),psdLayers,nativeChecked,reused});}
  return result;
}

/// <summary>單一入口。工作檔跟隨使用者指定的目錄，預覽不寫 PSD，僅允許從已核對的預覽建置。</summary>
async function main([command,path,...args]){
  if(!command||command==='--help'){console.log(usage);return;}
  if(command==='setup'){
    if(args.length||(path&&path!=='--offline')){throw new Error(usage);}
    setup(path==='--offline');return;
  }
  if(!path){throw new Error(usage);}
  const dir=resolve(path);
  const {read,init,requireThat:ok,status}=await import('./src/model.mjs');
  const {verify,run,deliver}=await import('./src/cli.mjs');
  if(command==='split'){
    ok(args.length>=3,usage);
    const {splitSheet}=await import('./src/sheet.mjs');
    return splitSheet(dir,resolve(args[0]),Number(args[1]),args.slice(2));
  }
  if(command==='sample'){
    ok(args.length===0,usage);
    const {sample}=await import('./src/sample.mjs');
    return sample(dir);
  }
  if(command==='init'){
    const full=args.at(-1)==='--full';
    if(full){args.pop();}
    ok(args.length>0,'至少提供一份來源文件');
    const parent=dirname(dirname(realpathSync(fileURLToPath(import.meta.url))));
    ok(dir!==parent&&!dir.startsWith(parent+sep),'請把工作目錄放在技能之外');
    init(dir,args,!full);
    return {design:join(dir,full?'ui.json':'design.json'),coverage:join(dir,'coverage.md')};
  }
  if(command==='build'){
    ok(!args.length||(args.length===1&&args[0]==='--atlas'),usage);
    return summary(deliver(dir,args.length===1));
  }
  if(command==='compare'){
    ok(args.length===3||args.length===4,usage);
    const {compareScreens}=await import('./src/compare.mjs');
    return compareScreens(dir,args[0],args[1],args[2],args.length===4?Number(args[3]):0);
  }
  if(command==='audit'){
    ok(args.length===0||args.length===3,usage);
    const {audit}=await import('./src/audit.mjs');
    const [minTarget,safe,contrast]=args.map(Number);
    return audit(dir,{minTarget,safe,contrast});
  }
  if(command==='pair'){
    ok(args.length===2||args.length===4,usage);
    const {pair}=await import('./src/showcase.mjs');
    return pair(dir,...args);
  }
  if(command==='showcase'){
    ok(args.length===1||args.length===2,usage);
    const {showcase}=await import('./src/showcase.mjs');
    return showcase(dir,args[0],args[1]);
  }
  if(command==='unity'){
    ok(args.length===2&&verify(dir).stage==='build','請指定完整建置目錄、版本和新驗收目錄');
    const {runUnity}=await import('./sm/unity.mjs');
    runUnity([args[0],args[1],join(dir,'UGUI')]);
    return {evidence:resolve(args[1],'verified.json')};
  }
  ok(!args.length,usage);
  if(command==='verify'){return verify(dir);}
  if(command==='status'){return status(dir,read(join(dir,existsSync(join(dir,'design.json'))?'design.json':'ui.json')));}
  ok(['plan','preview'].includes(command),usage);
  return summary(run(dir,command));
}

try{
  const result=await main(process.argv.slice(2));
  if(result){console.log(JSON.stringify(result,null,2));}
}catch(error){console.error(error.message);process.exitCode=1;}
