import {existsSync,readFileSync, mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join,resolve,dirname} from 'node:path';


import {identities,planNames,vocabularyDigest} from '../src/names/plan.mjs';
import {sha,read,json,requireThat,root} from '../src/model.mjs';
import {exportPsd} from '../src/export.mjs';

import {encode,resize,screen} from '../src/render.mjs';
import {checkLibrary} from '../src/library.mjs';

export const toolRoot=resolve(process.env.PSD2UI_HOME||join(root,'../assets'));
const exe=process.env.PSD2UI_BIN||join(toolRoot,'psd2uiforsm-rs/target/release',process.platform==='win32'?'psd2uiforsm.exe':'psd2uiforsm');
const originalConfig=join(toolRoot,'PSD2UIForSM/PSD2UIForSMConfig.json');
const bundled=join(root,'../assets/PSD2UIForSMConfig.json');
const mode=process.env.PSD2UI_NATIVE??'auto';
requireThat(['auto','required','off'].includes(mode),'PSD2UI_NATIVE 僅接受 auto、required、off');
const useNative=mode!=='off'&&Boolean(process.env.PSD2UI_BIN||process.env.PSD2UI_HOME)&&existsSync(exe);
const config=process.env.PSD2UI_HOME?originalConfig:bundled;
/// <summary>不依賴編譯器也能按隨包配置寫檔。明確指定的原生檢查失敗不得靜默略過。</summary>
export function runtime(){
  return {native:useNative,config,executable:useNative?exe:null};
}

/// <summary>只執行使用者所指定工具及其配置，解析命令列回傳的結構化檢查結果。</summary>
function native(...args){
  const raw=execFileSync(exe,['--config',config,'--json',...args],{encoding:'utf8',maxBuffer:64<<20});
  return JSON.parse(raw);
}

/// <summary>一般審稿允許描述任意事件，匯入時必須能指出具體按鈕，避免默默退化成靜態圖片。</summary>
export function checkControls(spec){
  for(const a of spec.assets){
    requireThat(!a.border||a.border.some(n=>n>0),a.id+' 九宮格邊距全零，請移除 border 或指定有效邊距');
  }
  for(const v of spec.views){
    for(const a of v.actions){
      const from=v.layers.find(l=>l.id===a.from);
      requireThat(v.controls?.some(c=>c.group===from?.group&&c.type==='button'&&c.enabled!==false),
        v.id+'/'+a.from+' 操作未對應啟用的按鈕。請補 controls 或先保留為美術稿');
    }
  }
}

/// <summary>把規格的業務群組映射成控件。相同來源只有在展開尺寸、像素與切片選項都一致時才允許共享。</summary>
export function adapt(spec,view,original,counts,sources=new Map(),page,defaultFace){
  const keys=identities(view);
  const assets=new Map(spec.assets.map(a=>[a.id,a]));
  const names=new Set();
  const entries=[];
  const controls=[];
  const layers=new Map(view.layers.map(l=>[l.id,l]));
  const children=original.children.map(g=>{
    const c=view.controls?.find(v=>v.group===g.name);
    const tag=c?({button:'bt',slider:'sld'})[c.type]:'panel';
    // 群組名可能包含點、斜線或保留字。機器稿使用 ID，歸檔保留原始名稱。
    const sourceKey=keys.groups.get(g.name),decision=page?.groups[sourceKey];
    const node=decision?.base??'g_'+g.id;
    const groupId=decision?.id??g.id;
    const group={id:groupId,name:node+'.'+(page&&tag==='bt'?'btn':tag),children:[]};
    entries.push({id:groupId,sourceKey,baseName:node,name:group.name,display:g.name,kind:'Group',tag});
    if(c){controls.push({...c,node,groupId,enabled:c.type==='button'&&c.enabled!==false});}
    for(const layer of g.children){
      const l=layers.get(layer.name);
      requireThat(l?.group===g.name && Boolean(l.text)===Boolean(layer.text) && l.text===layer.text?.text,view.id+' 原稿規格不符 '+layer.name);
      const [x,y,w,h]=l.rect;
      const a=assets.get(l.asset);
      const role=l.id===c?.background?'bg':l.id===c?.fill?'fill':a?'img':'txt';
      const slice=Boolean(a?.border);
      const shared=a && (Boolean(spec.library)||counts.get(a.id)>1||sources.has(a.id));
      const signature=shared?sha(layer.imageData.data).slice(0,14):'';
      const source=sources.get(l.asset);
      const sourceKey=keys.layers.get(l.id),entry=page?.layers[sourceKey];
      const base=source?.base??(shared?'u_'+a.id+'_'+w+'x'+h+'_'+signature+(slice?'_9_'+a.border.join('_'):''):(entry?.base??'n_'+l.id));
      // 共用九宮格匯入原尺寸貼圖。先將它按設計矩形展開驗證，避免引用了同名但錯誤的切片。
      if(source){
        requireThat(sha(resize(source.image,w,h,a.border).data)===sha(layer.imageData.data),l.id+' 九宮格來源無法重現分層稿');
      }
      const name=(shared?'ref ':'')+base+'.'+role+(slice?'.sliced':'');
      const {left,top,imageData,text}=layer;
      const id=entry?.id??layer.id;
      const minimal={id,left,top,imageData,name};
      if(layer.opacity===0){minimal.opacity=0;}
      if(text){
        minimal.text={text:text.text,transform:text.transform,style:text.style,paragraphStyle:text.paragraphStyle};
      }
      requireThat(left===x&&top===y&&imageData.width===w&&imageData.height===h,'原稿位置和規格不符 '+l.id);
      names.add(l.id);
      group.children.push(minimal);
      const font=spec.fonts.find(f=>f.id===l.font);
      entries.push({id,name,sourceKey,parentId:groupId,baseName:entry?.base,unityBusinessName:shared&&role==='img'?entry?.base:undefined,base,parent:node,source:l.id,asset:l.asset,tag:role,rect:l.rect,border:a?.border,rgba:sha(imageData.data),
        kind:a?'Normal':'Text',shared:Boolean(shared),slice,text:l.text,binding:l.binding,
        canonical:source?.base,face:font?(font.postscript??defaultFace):undefined,size:font?.size,color:font?.color,align:font?.align});
    }
    return group;
  });
  requireThat(names.size===view.layers.length,view.id+' 原稿層數有誤');
  for(const c of controls){
    c.backgroundId=entries.find(e=>e.source===c.background).id;
    if(c.fill){c.fillId=entries.find(e=>e.source===c.fill).id;}
  }
  return {entries,controls,doc:{width:original.width,height:original.height,imageData:original.imageData,children}};
}

/// <summary>依原生檔的絕對座標放回透明畫布。只容許裁去透明像素，移動或丟失實際內容一律拒絕。</summary>
export function restore(expected,got){
  const a=expected.imageData,b=got.imageData;
  const dx=got.left-expected.left,dy=got.top-expected.top;
  requireThat(dx>=0&&dy>=0&&dx+b.width<=a.width&&dy+b.height<=a.height,expected.name+' 裁切範圍越界');
  const data=Buffer.alloc(a.data.length);
  const bytes=Buffer.from(b.data.buffer,b.data.byteOffset,b.data.length);
  const row=b.width*4;
  for(let y=0;y<b.height;y++){bytes.copy(data,((dy+y)*a.width+dx)*4,y*row,(y+1)*row);}
  // 僅補回完全透明像素下的隱藏色。四通道整體仍要和原稿完全相同。
  for(let i=3;i<data.length;i+=4){
    if(!data[i]&&!a.data[i]){data[i-3]=a.data[i-3];data[i-2]=a.data[i-2];data[i-1]=a.data[i-1];}
  }
  requireThat(sha(data)===sha(a.data),expected.name+' 原生匯出後像素改變');
  return {width:a.width,height:a.height,data};
}

/// <summary>依穩定識別碼核對標籤解析、順序、文字種類、可見性及畫布定位，避免僅看匯出成功。</summary>
export function compare(info,view,entries){
  const expected=new Map(entries.map(e=>[e.id,e]));
  let parentId;
  requireThat(info.width===view.size[0]&&info.height===view.size[1]&&info.layers.length===entries.length,view.id+' 畫布或層數不符');
  // 命令列採由頂到底的先序遍歷，規格則按繪製順序排列。
  const ordered=[];
  let pending=[];
  for(const entry of entries.toReversed()){
    if(entry.kind==='Group'){ordered.push(entry.id,...pending);pending=[];}
    else{pending.push(entry.id);}
  }
  for(const [i,l] of info.layers.entries()){
    const e=expected.get(l.id);
    const label=view.id+' '+l.path;
    requireThat(l.id>0&&e&&l.id===ordered[i]&&l.visible&&l.kind===e.kind&&l.name===e.name,label+' 身分、繪序或圖層類型不符 '+JSON.stringify([l.id,ordered[i],e?.kind,l.kind,e?.name]));
    expected.delete(l.id);
    const p=l.parsed.winners;
    requireThat((p.role??p.main??p.merge)===e.tag&&Boolean(e.slice)===(p.imageType==='sliced')&&
      Boolean(e.shared)===(l.parsed.prefix==='ref '),label+' 標籤不符 '+JSON.stringify(p));
    if(e.kind==='Group'){parentId=e.id;requireThat(l.depth===0,label+' 群組層級錯誤');}
    if(e.rect){
      requireThat(e.parentId===parentId,label+' 父層錯誤');
      const {left,top,right,bottom}=l.bounds;
      const rect=[left,top,right-left,bottom-top];
      requireThat(e.rect.every((v,j)=>v===rect[j]) && l.path.startsWith(e.parent+'.')&&l.depth===1,label+' 位置不符 '+JSON.stringify(rect));
    }
  }
  requireThat(expected.size===0,'缺少圖層');
}

/// <summary>生成前鎖定工具、字型與名稱。舊試案的系統字型不可隨包散發，Unity 使用隨附的開放授權字型。</summary>
export function prepareNames(dir,spec,profile,typefaces){
  requireThat(useNative||mode==='off'||(!process.env.PSD2UI_BIN&&mode!=='required'),'找不到指定的 PSD2UI 原生工具 '+exe);
  requireThat(existsSync(config),'缺少 PSD2UIForSM 配置 '+config);
  const names=planNames(dir,spec,profile);
  const fontDir=spec.library?join(dirname(resolve(dir,spec.library.file)),'fonts'):join(root,'../assets/fonts');
  const faces=typefaces?[...typefaces.values()].map(({family,postscript})=>({family,postscript})):
    spec.library?checkLibrary(dir,spec,true).faces:spec.fonts.length?[{postscript:'HarborSans',family:'Harbor Sans'}]:[];
  const paths=new Map();
  for(const face of faces){
    const dir=typefaces?.get(face.postscript)?.folder??fontDir;
    paths.set(face.postscript+'.ttf',dir);
  }
  // 只攜帶使用中字型的授權目錄。相同檔名若指向不同授權文字不可互相覆蓋。
  for(const dir of new Set(paths.values())){
    for(const file of readdirSync(dir).filter(n=>/^[\w-]+-OFL\.txt$/.test(n)).sort()){
      requireThat(!paths.has(file)||sha(readFileSync(join(paths.get(file),file)))===sha(readFileSync(join(dir,file))),'授權檔案衝突 '+file);
      paths.set(file,dir);
    }
  }
  const fontFiles=[...paths].map(([file,folder])=>({file,sha256:sha(readFileSync(join(folder,file)))}));
  const policy={formatVersion:2,projectId:names.projectId,version:useNative?execFileSync(exe,['--version'],{encoding:'utf8'}).trim():'ag-psd',nativeChecked:useNative,
    binary:useNative?sha(readFileSync(exe)):null,config:sha(readFileSync(config)),vocabulary:vocabularyDigest,
    workflow:read(join(root,'package.json')).version,node:process.versions.node,
    renderer:sha(['src/design.mjs','src/precision.mjs','src/contrast.mjs','src/cli.mjs','src/render.mjs','src/export.mjs','sm/direct.mjs','src/names/plan.mjs','package-lock.json'].map(p=>sha(readFileSync(join(root,p)))).join('')),
    naming:{enabled:true,renameRoot:false,duplicates:'Reject'},fontFiles,
    faces:faces.map((f,i)=>({...f,sha256:fontFiles[i].sha256}))};
  return {names,policy,paths};
}

/// <summary>從畫面規格和原圖直接產出唯一的終稿，原生工具只檢查並回報實際語意。</summary>
export function writePackage(tmp,spec,model,images,plan,digest,previews){
  checkControls(spec);
  const out=join(tmp,'UGUI'),{names,policy,paths}=plan;
  const m={...policy,name:spec.title,digest,slices:[],views:[]};
  const sources=new Map(),counts=new Map();
  for(const folder of ['fonts','shared']){mkdirSync(join(out,folder),{recursive:true});}
  for(const f of m.fontFiles){
    const bytes=readFileSync(join(paths.get(f.file),f.file));
    requireThat(sha(bytes)===f.sha256,'字型已變更 '+f.file);
    writeFileSync(join(out,'fonts',f.file),bytes,{flag:'wx'});
  }
  for(const v of spec.views){
    for(const l of v.layers){if(l.asset){counts.set(l.asset,(counts.get(l.asset)??0)+1);}}
  }
  // 跨尺寸圖示同樣只預置一份原圖，保持普通精靈。每處仍帶有設計尺寸的點陣圖快取。
  for(const a of spec.assets){
    // 零值時以原色共用貼圖交付，防止 PSD 解析器將圖層不透明度烘入精靈。
    const empty=spec.views.some(v=>v.controls?.some(c=>c.type==='slider'&&c.value===0&&v.layers.some(l=>l.id===c.fill&&l.asset===a.id)));
    if(!spec.library&&!a.border&&!empty&&counts.get(a.id)===1){continue;}
    const image=images.get(a.id),bytes=encode(image),hash=sha(bytes);
    const sizes=spec.views.flatMap(v=>v.layers.filter(l=>l.asset===a.id).map(l=>l.rect.slice(2)));
    const original=a.border||new Set(sizes.map(s=>s.join('x'))).size>1;
    const [w,h]=sizes[0];
    const key=original?hash.slice(0,14)+(a.border?'_9_'+a.border.join('_'):'_original'):w+'x'+h+'_'+sha(resize(image,w,h).data).slice(0,14);
    const base='u_'+a.id+'_'+key;
    sources.set(a.id,{base,image});
    writeFileSync(join(out,'shared',base+'.png'),bytes,{flag:'wx'});
    m.slices.push({base,asset:a.id,border:a.border??[0,0,0,0],size:a.size,hash});
  }
  let layers=0;
  for(const v of spec.views){
    const page=names.views[v.viewKey??v.id];
    const tree=screen(v,model,images);
    requireThat(sha(encode(tree.imageData))===previews[v.id],'畫面與預覽不符 '+v.id);
    const {doc,entries,controls}=adapt(spec,v,tree,counts,sources,page,m.faces[0]?.postscript);
    const file=page.name+'.psd',path=join(out,file);
    layers+=exportPsd(path,doc,true);
    if(useNative){compare(native('inspect',path),v,entries);}
    const actions=v.actions.map(a=>({...a,controlId:entries.find(e=>e.source===a.from).parentId}));
    m.views.push({id:v.id,file,width:v.size[0],height:v.size[1],screen:v.screen,state:v.state,locale:v.locale,
      hash:sha(readFileSync(path)),entries,controls,actions});
  }
  requireThat(readdirSync(out).filter(n=>/\.psd$/i.test(n)).length===spec.views.length,'每個畫面必須有唯一成品');
  json(join(out,'manifest.json'),m);
  writeFileSync(join(out,'manifest.sha256'),sha(readFileSync(join(out,'manifest.json')))+'\n');
  return layers;
}
