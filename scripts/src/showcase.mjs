import {readFileSync,writeFileSync,existsSync,realpathSync} from 'node:fs';
import {join,resolve,dirname,sep} from 'node:path';
import {verify} from './cli.mjs';
import {read,sha,requireThat as ok} from './model.mjs';

/// <summary>僅收錄已驗證的畫面。將影像與按鈕範圍嵌入單檔，避免連線、讀取本機路徑或洩露原始策劃。</summary>
export function showcase(build,output,unity){
  build=realpathSync(build);
  const file=resolve(output);
  const parent=realpathSync(dirname(file));
  ok(parent!==build&&!parent.startsWith(build+sep)&&/\.html$/i.test(file),'另存 HTML 至建置目錄之外');
  ok(verify(build).stage==='build','只接受完整建置目錄');
  const m=read(join(build,'UGUI/manifest.json'));
  const report=read(join(build,'report.json'));
  const routes=join(build,'routes.json');
  const result=unity?read(join(unity,'verified.json')):null;
  const entry=existsSync(routes)?read(routes).entry:result?.demo?.start??m.views[0].id;
  const pages=[];
  let enabled=0,disabled=0;
  if(result){ok(result.reopened&&result.reports.length===m.views.length,'Unity 尚未完成重啟驗收或畫面數不符');}
  /// <summary>比對來源指紋及尺寸，避免拿舊版成果誤作同批證據。</summary>
  function png(path,hash,v){
    const bytes=readFileSync(path);
    ok(sha(bytes)===hash&&bytes.readUInt32BE(16)===v.width&&bytes.readUInt32BE(20)===v.height,v.id+' 圖片版本或尺寸不符');
    return 'data:image/png;base64,'+bytes.toString('base64');
  }
  for(const v of m.views){
    const proof=result?.reports.find(e=>e.id===v.id);
    const page={id:v.id,title:[v.screen,v.state,v.locale].filter(Boolean).join(' · '),w:v.width,h:v.height,buttons:[]};
    page.psd=png(join(build,'views',v.id+'.png'),report.previews[v.id],v);
    if(result){
      ok(proof?.psd===v.hash&&proof.screenshot&&!proof.errors.length&&!proof.warnings.length,v.id+' 需要相同 PSD 的 Unity 渲染證據');
      page.unity=png(join(unity,'Evidence',v.id+'.png'),proof.screenshot,v);
    }
    for(const c of v.controls){
      if(c.type!=='button'){continue;}
      const bg=v.entries.find(e=>e.id===c.backgroundId);
      const actions=v.actions.filter(a=>a.controlId===c.groupId);
      ok(actions.length===(c.enabled?1:0),c.group+' 需要唯一的點擊去向');
      const a=actions[0];
      if(a){enabled++;}else{disabled++;}
      const label=v.entries.find(e=>e.parentId===c.groupId&&e.kind==='Text')?.text??c.node;
      if(result?.demo){
        const key=[v.id,c.background,a?.to??v.id].join('/');
        ok((a?result.demo.passed:result.demo.disabled).includes(key),key+' 缺少 Unity 操作驗收');
      }
      page.buttons.push({label,rect:bg.rect,target:a?.to,effect:a?.effect});
    }
    pages.push(page);
  }
  const data=JSON.stringify({title:m.name,entry,pages,rendered:!!result,linked:!!result?.demo}).replaceAll('<','\\u003c');
  const page=readFileSync(new URL('./showcase.html',import.meta.url),'utf8');
  writeFileSync(file,page.replace('/*DATA*/',()=>data),{flag:'wx'});
  return {file,views:pages.length,enabled,disabled,rendered:!!result,linked:!!result?.demo};
}
