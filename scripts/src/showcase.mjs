import {readFileSync,writeFileSync,existsSync,realpathSync} from 'node:fs';
import {join,resolve,dirname,sep} from 'node:path';
import {verify} from './cli.mjs';
import {read,sha,requireThat as ok} from './model.mjs';

/// <summary>僅收錄已驗證的畫面。將影像與按鈕範圍嵌入單檔，避免連線、讀取本機路徑或洩露原始策劃。</summary>
function collect(build,output,unity){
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
  return {file,enabled,disabled,data:{project:m.projectId,title:m.name,entry,pages,rendered:!!result,linked:!!result?.demo}};
}

/// <summary>將資料當作文字嵌入離線頁面，防止文案被當成 HTML 或樣板指令。</summary>
function write(file,template,payload){
  const data=JSON.stringify(payload).replaceAll('<','\\u003c');
  const page=readFileSync(new URL(template,import.meta.url),'utf8');
  writeFileSync(file,page.replace('/*DATA*/',()=>data),{flag:'wx'});
}

/// <summary>單稿展示與雙稿比對共用同一組來源驗證。</summary>
export function showcase(build,output,unity){
  const {file,enabled,disabled,data}=collect(build,output,unity);
  write(file,'./showcase.html',data);
  return {file,views:data.pages.length,enabled,disabled,rendered:data.rendered,linked:data.linked};
}

/// <summary>按穩定畫面鍵配對。拒絕混淆解析度、缺頁、不同入口或只帶一側引擎證據。</summary>
export function pair(left,right,output,leftEngine,rightEngine){
  ok(Boolean(leftEngine)===Boolean(rightEngine),'需同時提供兩份引擎驗收');
  const a=collect(left,output,leftEngine),b=collect(right,output,rightEngine);
  const first=a.data,second=b.data;
  ok(first.entry===second.entry&&first.pages.length===second.pages.length,'雙稿入口或畫面數不符');
  const peers=new Map(second.pages.map(p=>[p.id,p]));
  for(const p of first.pages){
    const q=peers.get(p.id);
    ok(q&&p.w===q.w&&p.h===q.h,p.id+' 雙稿畫面編號或尺寸不符');
  }
  write(a.file,'./pair.html',[first,second]);
  return {file:a.file,views:first.pages.length,rendered:first.rendered,enabled:[a.enabled,b.enabled],disabled:[a.disabled,b.disabled]};
}
