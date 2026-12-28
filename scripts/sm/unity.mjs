import {spawnSync,execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {cpSync,mkdirSync,mkdtempSync,existsSync,writeFileSync,readFileSync,rmSync,realpathSync,readdirSync} from 'node:fs';
import {json,read,requireThat,sha} from '../src/model.mjs';
import {toolRoot} from './direct.mjs';
import {decode,resize} from '../src/render.mjs';

/// <summary>建立全新隔離工程，沿用使用者工具的實際外掛與模板，不更動既有遊戲或共用資產。</summary>
export function prepare(project,version,folders){
  const assets=join(project,'Assets');
  const dest=join(assets,'Plugins/PSD2UIForSM');
  // 測試輸入由清單明確列出，排除外掛示例，以免交付後把同一套 PSD 再匯入第二次。
  // 預設驗收使用者拿到的外掛壓縮包。只有明確指定本機原始碼位置才改用該版本。
  if(process.env.PSD2UI_HOME){
    const plugin=join(toolRoot,'PSD2UIForSM');
    cpSync(plugin,dest,{recursive:true,filter:p=>!p.endsWith('.DS_Store')&&p!==join(plugin,'Examples')&&p!==join(plugin,'Examples.meta')});
  }else{
    const archive=fileURLToPath(new URL('../../assets/PSD2UIForSM-UGUI.zip',import.meta.url));
    const folder=join(assets,'Plugins');
    mkdirSync(folder,{recursive:true});
    if(process.platform==='win32'){execFileSync('tar',['-xf',archive,'-C',folder]);}
    else{execFileSync('unzip',['-q',archive,'-d',folder]);}
    requireThat(existsSync(join(dest,'Editor/PsdDelivery.cs')),'缺少交付包匯入器');
  }
  cpSync(fileURLToPath(new URL('./UnityProbe.cs',import.meta.url)),join(dest,'Editor/UnityProbe.cs'));
  cpSync(fileURLToPath(new URL('./PreviewFlow.cs',import.meta.url)),join(dest,'Editor/PreviewFlow.cs'));
  cpSync(fileURLToPath(new URL('./RenderProbe.cs',import.meta.url)),join(dest,'Editor/RenderProbe.cs'));
  mkdirSync(join(assets,'Input'));
  // 可選用專案授權的中文字型，測試預設沿用模板設定，不複製系統字型。
  const direct=read(join(folders[0],'manifest.json')).formatVersion===2;
  requireThat(!direct||folders.length===1,'第二版交付包請按專案分開執行');
  const font=direct?null:process.env.PSD2UI_FONT;
  if(font){
    requireThat(/\.ttf$/i.test(font)&&existsSync(font),'請指定可用的 TTF 字型');
    mkdirSync(join(assets,'Delivery'));
    cpSync(font,join(assets,'Delivery/ProjectFont.ttf'));
  }
  mkdirSync(join(project,'ProjectSettings'));
  writeFileSync(join(project,'.workflow-probe'),'');
  writeFileSync(join(project,'ProjectSettings/ProjectVersion.txt'),'m_EditorVersion: '+version+'\n');
  mkdirSync(join(project,'Packages'));
  const [major,minor]=version.split('.').map(Number);
  const modern=major>2023||(major===2023&&minor>=2);
  const dependencies={'com.unity.ugui':modern?'2.0.0':'1.0.0','com.unity.modules.uielements':'1.0.0',
    'com.unity.modules.imageconversion':'1.0.0','com.unity.modules.jsonserialize':'1.0.0'};
  if(!modern){dependencies['com.unity.textmeshpro']='3.0.6';}
  json(join(project,'Packages/manifest.json'),{dependencies});
  const seen=new Set(),views=[],slices=new Map(),faces=new Map();
  const fonts=direct?null:process.env.PSD2UI_FONTS_DIR;
  const start=process.env.PSD2UI_DEMO;
  requireThat(!fonts||!font,'共用字型庫與單一覆蓋字型不能同時使用');
  for(const folder of folders){
    const m=read(join(folder,'manifest.json'));
    requireThat(sha(readFileSync(join(dest,'PSD2UIForSMConfig.json')))===m.config,'配置與原生結果不符');
    requireThat(direct||!m.faces?.length||fonts,'此批次鎖定共用字型，請將 PSD2UI_FONTS_DIR 指向對應版本的 fonts 目錄');
    requireThat(!fonts||m.faces?.length||!m.views.some(v=>v.entries.some(e=>e.kind==='Text')),'共用字型與無字型清單的文字稿請分批匯入');
    for(const a of m.slices??[]){
      requireThat(/^[a-z0-9_-]+$/.test(a.base),'切片名稱無效');
      const path=join(folder,'shared',a.base+'.png');
      requireThat(sha(readFileSync(path))===a.hash,'共用切片版本不符 '+a.asset);
      if(slices.has(a.base)){
        requireThat(JSON.stringify(slices.get(a.base))===JSON.stringify(a),'共用切片衝突');
      }else{
        slices.set(a.base,a);
        if(!direct){cpSync(path,join(assets,'Delivery/Shared',a.base+'.png'));}
      }
    }
    if(fonts){
      for(const f of m.faces??[]){
        requireThat(/^[A-Za-z0-9_-]+$/.test(f.postscript),'字型檔名無效');
        const name=f.postscript+'.ttf';
        requireThat(sha(readFileSync(join(fonts,name)))===f.sha256,'字型來源不符 '+name);
        cpSync(join(fonts,name),join(assets,'Delivery/Fonts',name));
        faces.set(f.postscript,f.sha256);
      }
      for(const name of readdirSync(fonts).filter(n=>n.endsWith('-OFL.txt'))){
        cpSync(join(fonts,name),join(assets,'Delivery/Fonts',name));
      }
    }
    for(const v of m.views){
      requireThat(/^[a-z][a-z0-9_-]{0,63}$/.test(v.id)&&!seen.has(v.id)&&(direct?/^[A-Z][A-Za-z0-9]{0,63}\.psd$/.test(v.file):v.file===v.id+'_SM.psd'),'視圖名稱無效或重複 '+v.id);
      seen.add(v.id);
      const input=join(folder,v.file);
      requireThat(sha(readFileSync(input))===v.hash,'匯入稿版本改變 '+v.file);
      if(!direct){cpSync(input,join(assets,'Input',v.file));}
      views.push(v);
    }
  }
  if(start){
    requireThat(seen.has(start),'演示起點不存在');
    for(const v of views){
      const targets=new Set();
      for(const a of v.actions){
        requireThat(seen.has(a.to)&&a.to!==v.id&&v.controls.some(c=>c.background===a.from&&c.enabled)&&!targets.has(a.from),
          v.id+' 演示需要單一按鈕底圖指向其他內部畫面 '+a.from);
        targets.add(a.from);
      }
    }
  }
  json(join(project,'batch.json'),{views,slices:[...slices.values()],start,packageDir:direct?realpathSync(folders[0]):undefined,libraryFonts:direct||faces.size>0,render:process.env.PSD2UI_RENDER==='1'});
  return views;
}

/// <summary>批次完成同時查驗返回碼、終止標記、逐件證據與檔案。即使失敗也留下診斷。</summary>
export function runUnity([version,output,...folders]){
  requireThat(/^\d{4}\.\d+\.\d+[abfp]\d+(c\d+)?$/.test(version)&&output&&folders.length,'用法 npm run unity -- <版本> <新輸出目錄> <匯入目錄…>');
  const editor=process.env.UNITY_EDITOR||'/Applications/Unity/Hub/Editor/'+version+'/Unity.app/Contents/MacOS/Unity';
  requireThat(existsSync(editor)&&!existsSync(output),'找不到編輯器或輸出目錄已存在');
  const project=realpathSync(mkdtempSync(join(tmpdir(),'ui-sm-')));
  const out=resolve(output);
  const log=join(out,'editor.log');
  try{
    const views=prepare(project,version,folders);
    mkdirSync(out,{recursive:true});
    cpSync(join(project,'batch.json'),join(out,'batch.json'));
    const batch=read(join(out,'batch.json'));
    const proc=spawnSync(editor,['-batchmode',...(batch.render?[]:['-nographics']),'-quit','-projectPath',project,'-logFile',log,
      '-executeMethod','UGF.EditorTools.PSD2UIForSM.WorkflowProbe.Run'],{stdio:'inherit'});
    const content=existsSync(log)?readFileSync(log,'utf8'):'';
    console.log(content.split(/\r?\n/).filter(l=>/^(WF_|\w+Exception:)|error (CS|UAL)/.test(l)).slice(-25).join('\n'));
    const evidence=join(project,'Evidence');
    if(existsSync(evidence)){cpSync(evidence,join(out,'Evidence'),{recursive:true});}
    requireThat(!proc.error&&proc.status===0&&content.includes('WF_PASS '+version+' views='+views.length)&&
      !/error (CS|UAL)\d+|GUID .* conflicts with:|^\w+Exception:/m.test(content),'Unity 驗證失敗，見 '+log);
    let reopened=false;
    if(batch.packageDir){
      const actual=read(join(project,'resolved.json'));
      for(const view of batch.views){
        const found=actual.views.find(x=>x.id===view.id);
        for(const c of view.controls){c.node=found.controls.find(x=>x.groupId===c.groupId).node;}
      }
      json(join(out,'batch.json'),batch);
      const restart=join(out,'reopen.log');
      const again=spawnSync(editor,['-batchmode','-nographics','-quit','-projectPath',project,'-logFile',restart,
        '-executeMethod','UGF.EditorTools.PSD2UIForSM.WorkflowProbe.Reopen'],{stdio:'inherit',timeout:180000});
      const logged=existsSync(restart)?readFileSync(restart,'utf8'):'';
      reopened=again.status===0&&logged.includes('WF_REOPEN_PASS '+views.length);
      requireThat(reopened,'重新啟動驗收失敗 '+restart);
    }
    const reports=[];
    const unique=new Set();
    for(const v of views){
      const r=read(join(out,'Evidence',v.id+'.json'));
      if(batch.libraryFonts){requireThat(r.styled===r.texts,'字型驗收不足 '+v.id);}
      if(batch.render){requireThat(r.hitTests===v.controls.filter(c=>c.type==='button'&&c.enabled).length,'按鈕命中驗收不足 '+v.id);}
      requireThat(!r.errors.length&&!r.warnings.length&&r.rects===v.entries.filter(e=>e.kind!=='Group').length&&
        r.texts+r.images===r.rects&&r.ordered===r.rects&&r.buttons+r.meters===v.controls.length&&r.prefab.startsWith('Assets/Delivery/')&&
        existsSync(join(project,r.prefab))&&r.guid,'缺交付或控件驗收證據 '+v.id);
      const expected=new Map(v.entries.filter(e=>e.kind==='Normal').map(e=>[e.source,e]));
      for(const item of r.sprites){
        const [id,file]=item.split('|');
        const e=expected.get(id);
        requireThat(e&&file.startsWith('Assets/Delivery/')&&!file.includes('..'),'無效圖片對應 '+item);
        const p=decode(readFileSync(join(project,file)));
        if(e.canonical){
          const a=batch.slices.find(s=>s.base===e.canonical);
          requireThat(a&&file==='Assets/Delivery/Shared/'+a.base+'.png'&&sha(readFileSync(join(project,file)))===a.hash,'共用圖被覆寫或複製 '+item);
        }
        const actual=e.canonical?resize(p,e.rect[2],e.rect[3],e.border):p;
        requireThat(actual.width===e.rect[2]&&actual.height===e.rect[3]&&sha(actual.data)===e.rgba,'預製體來源圖與分層稿像素不符 '+item);
        expected.delete(id);
        unique.add(file);
      }
      requireThat(!expected.size,'缺少預製體圖片 '+v.id);
      const screenshot=batch.render?sha(readFileSync(join(out,'Evidence',v.id+'.png'))):undefined;
      reports.push({...r,id:v.id,psd:v.hash,pixelsChecked:r.sprites.length,screenshot,
        prefabHash:sha(readFileSync(join(project,r.prefab)))});
    }
    cpSync(join(project,'Assets/Delivery'),join(out,'Assets/Delivery'),{recursive:true});
    cpSync(join(project,'Assets/Delivery.meta'),join(out,'Assets/Delivery.meta'));
    let demo;
    if(batch.start){
      const edges=read(join(out,'Evidence/flow.json'));
      requireThat(edges.passed.length===views.reduce((n,v)=>n+v.actions.length,0),'演示連結驗收不足');
      demo={...edges,hash:sha(readFileSync(join(out,'Assets/Delivery/PreviewFlow.prefab')))};
    }
    json(join(out,'verified.json'),{version,reopened,uniqueImages:unique.size,demo,
      font:batch.libraryFonts?'project-library':process.env.PSD2UI_FONT?'ProjectFont.ttf':'plugin-default',reports});
  }finally{rmSync(project,{recursive:true,force:true});}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  runUnity(process.argv.slice(2));
}
