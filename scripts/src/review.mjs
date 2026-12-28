import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {identities} from './names/plan.mjs';

/// <summary>內嵌審稿資料，不需要伺服器。將原文當作純文字，禁止其終止指令碼區塊。</summary>
export function writeReview(dir, spec, stage, digest, atlas,names) {
  // 審核用名稱保留實例語意，共用圖在文件中的 ref 名稱另見清單。
  const labels=Object.create(null);
  if(names){
    for(const v of spec.views){
      const keys=identities(v),page=names.views[v.viewKey??v.id];
      const rows=labels[v.id]=Object.create(null);
      for(const l of v.layers){
        const g=page.groups[keys.groups.get(l.group)],e=page.layers[keys.layers.get(l.id)];
        const title=g.base+'.'+(g.tag==='bt'?'btn':g.tag)+' ／ '+e.base+'.'+e.tag;
        rows[l.id]=[title,'#'+e.id+' · '+e.status+' · '+e.evidence];
      }
    }
  }
  const data = JSON.stringify({ spec, stage, digest, atlas,names,labels }).replaceAll('<', '\\u003c');
  writeFileSync(join(dir, 'review.html'), `<!doctype html>
<html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>介面審稿</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#e5eef5;background:#12161c;font:15px/1.6 system-ui,sans-serif}
header{display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding:18px 24px;border-bottom:1px solid #354352}
h1,h2,p{margin:0}h1{font-size:20px;margin-right:auto}h2{font-size:15px;margin:18px 0 8px;color:#91d9ce}
small,summary{color:#b4c4d3}summary{padding:6px 0;cursor:pointer}aside,main{padding:0 22px 24px;min-width:0}a{color:#a9def4}
section{display:grid;grid-template-columns:218px minmax(0,1fr) minmax(280px,23vw)}
aside{background:#1a2029;min-height:calc(100vh - 88px);overflow-wrap:anywhere}
button{display:block;text-align:left;width:100%;border:1px solid #405467;background:#212c38;color:inherit;margin:6px 0;padding:8px 10px;font:inherit;cursor:pointer;border-radius:6px;white-space:pre-wrap;overflow-wrap:anywhere}
button:hover,button.sel{border-color:#77d6c2;color:#96edda;background:#1b393b}
figure{position:relative;margin:0 auto;width:fit-content;max-width:100%;background:repeating-conic-gradient(#222c38 0 25%,#293646 0 50%) 50%/24px 24px}
img{display:block;width:auto;max-width:100%;max-height:70vh;object-fit:contain}
mark{position:absolute;background:rgb(81 238 212 / .12);outline:2px solid #60f1c7;pointer-events:none}
main p,aside p{white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0 12px}code{font-size:12px;overflow-wrap:anywhere;color:#9cbdc5}
@media(max-width:940px){section{display:block}aside{min-height:auto;padding-top:2px}#views button{display:inline-block;width:auto;margin-right:6px}}
</style>
<header><h1 id="title"></h1><span id="stage"></span><a href="trace.json">需求表</a><a href="orders.json">素材工單</a></header>
<section><aside><h2>畫面與狀態</h2><nav id="views"></nav><div id="files"></div></aside>
<main><h2 id="caption"></h2><figure><img id="img" alt="介面預覽"><mark id="box" hidden></mark></figure>
<p id="links"></p><h2>操作去向</h2><div id="actions"></div><p id="outcome"></p>
<details open><summary>假設、疑問及排除項</summary><p id="notes"></p></details>
<small>內容指紋</small><br><code id="digest"></code></main>
<aside><h2>圖層與需求</h2><p id="detail">點選圖層或畫面區域，查看需求來源。</p><div id="layers"></div></aside></section>
<script>
const {spec,stage,digest,atlas,names,labels}=${data};
const el=id=>document.getElementById(id);
/// <summary>以文字節點生成安全的互動控制和下載連結。</summary>
function add(parent,tag,text,click) {
 const node=document.createElement(tag);
 node.textContent=text;
 if(click){node.onclick=click;}
 el(parent).append(node);
 return node;
}
el('title').textContent=spec.title;
el('stage').textContent={plan:'線框與素材工單',preview:'美術預覽',build:'技術交付檢查完成'}[stage];
el('digest').textContent=digest;
el('notes').textContent=[...spec.assumptions.map(x=>'假設 · '+x),...spec.requirements.filter(x=>x.kind!=='ui').map(x=>(x.kind==='open'?'待釐清':'已排除')+' · '+x.id+' '+x.need+' ／ '+x.reason)].join('\\n')||'無已登記項目';
if(atlas){
 add('files','h2','圖集與切圖');
 add('files','a','圖集座標表').href='atlas.json';
 for(const page of atlas.pages){
  add('files','div',page.file);
  for(const ext of ['png']){add('files','a',ext.toUpperCase()+'  ').href=page.file+'.'+ext;}
 }
 for(const a of spec.assets){add('files','br','');add('files','a',a.id).href='slices/'+a.id+'.png';}
}
/// <summary>以畫布百分比定位框線，縮放預覽仍對齊實際圖層。</summary>
function select(v,l) {
 const [x,y,w,h]=l.rect;
 const [a,b]=v.size;
 el('box').hidden=false;
 Object.assign(el('box').style,{left:x*100/a+'%',top:y*100/b+'%',width:w*100/a+'%',height:h*100/b+'%'});
 el('detail').textContent=[...(labels[v.id]?.[l.id]??[]),l.group+' ／ '+l.id+'  ['+l.rect.join(', ')+']',l.text??l.asset,l.binding,
 ...l.req.map(id=>{const r=spec.requirements.find(r=>r.id===id);return r.id+' · '+r.need+'\\n'+r.source+' ／ '+r.at+(r.quote?'\\n「'+r.quote+'」':'');})].filter(Boolean).join('\\n');
 for(const btn of el('layers').children){btn.classList.toggle('sel',btn.dataset.key===l.id);}
}
/// <summary>只跳轉到規格內部的畫面，外部事件只顯示效果。</summary>
function show(v) {
 for(const id of ['links','layers','actions','outcome']){el(id).replaceChildren();}
 el('box').hidden=true;
 el('detail').textContent='點選圖層或畫面區域，查看需求來源。';
 for(const btn of el('views').children){btn.classList.toggle('sel',btn.dataset.key===v.id);}
 el('caption').textContent=[v.screen,v.state,v.locale,v.size.join(' × ')].filter(Boolean).join('  ／  ');
 el('img').src='views/'+v.id+'.png';
 el('img').onclick=e=>{
  const r=e.target.getBoundingClientRect();
  const x=(e.clientX-r.left)*v.size[0]/r.width,y=(e.clientY-r.top)*v.size[1]/r.height;
  const l=v.layers.findLast(({rect:[a,b,w,h]})=>x>=a&&y>=b&&x<a+w&&y<b+h);
  if(l){select(v,l);}
 };
 add('links','a','原尺寸預覽  ').href=el('img').src;
 const page=names?.views[v.viewKey??v.id];
 if(page){add('links','a','命名對照  ').href='naming.json';}
 if(stage==='build'){add('links','a',page.name+'.psd').href='UGUI/'+page.name+'.psd';add('links','a','  匯入清單').href='UGUI/manifest.json';}
 for(const l of [...v.layers].reverse()){
  add('layers','button',labels[v.id]?.[l.id]?.[0]??l.group+'  /  '+l.id,()=>select(v,l)).dataset.key=l.id;
 }
 for(const a of v.actions){
  const btn=add('actions','button',a.from+'  ·  '+a.event+' → '+a.to+'  ／  '+a.effect,()=>{
   const next=spec.views.find(x=>x.id===a.to);
   if(next){show(next);}
   el('outcome').textContent=a.effect;
  });
  btn.onmouseenter=()=>select(v,v.layers.find(l=>l.id===a.from));
 }
 if(!v.actions.length){el('actions').textContent='無已登記操作';}
}
for(const v of spec.views){add('views','button',[v.screen,v.state,v.locale].filter(Boolean).join(' · '),()=>show(v)).dataset.key=v.id;}
show(spec.views[0]);
</script></html>`);
}
