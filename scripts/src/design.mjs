import {join} from 'node:path';
import {existsSync,readFileSync} from 'node:fs';
import {dependency} from '../dependencies.mjs';
import {root,read,sha,requireThat as ok} from './model.mjs';

const {createCanvas,GlobalFonts,Path2D}=dependency('@napi-rs/canvas');
const token=/^[a-z][a-z0-9_-]{0,47}$/;
const positive=n=>Number.isSafeInteger(n)&&n>0;
const natural=n=>Number.isSafeInteger(n)&&n>=0;

/// <summary>簡式設計只接受明列欄位。策劃、元件和素材均為資料，不執行外來指令。</summary>
function fields(value,allowed,where){
  ok(value&&typeof value==='object'&&!Array.isArray(value),where+' 需要物件');
  for(const key of Object.keys(value)){ok(allowed.split(' ').includes(key),where+' 未支援欄位 '+key);}
}

/// <summary>有意重複的區塊由同一份定義展開。只允許覆寫已存在的穩定鍵，循環參照立即停止。</summary>
function expand(raw,defs,changes,seen,stack=[],prefix=''){
  fields(raw,'id use scope req flow columns pad gap span flex rect anchor paint image text font binding button meter children','排版');
  let node=raw;
  if(raw.use!==undefined){
    ok(typeof raw.use==='string'&&token.test(raw.use)&&Object.hasOwn(defs,raw.use)&&!stack.includes(raw.use),'未知或循環元件 '+raw.use);
    const {use,scope,...overrides}=raw;
    ok(scope===undefined||(typeof scope==='string'&&token.test(scope)),'元件範圍編號無效 '+scope);
    return expand({...defs[use],...overrides},defs,changes,seen,[...stack,use],prefix+(scope?scope+'_':''));
  }
  ok(node.scope===undefined,'scope 必須搭配 use');
  if(prefix&&typeof raw.id==='string'){node={...raw,id:prefix+raw.id};}
  ok(typeof node.id==='string'&&token.test(node.id)&&!seen.has(node.id),'節點編號無效或重複 '+node.id);
  seen.add(node.id);
  if(Object.hasOwn(changes,node.id)){
    const change=changes[node.id];
    fields(change,'req pad gap span flex rect anchor paint image text font binding button meter',node.id);
    node={...node,...change};
  }
  ok(node.span===undefined||positive(node.span),node.id+' 固定長度應為正整數');
  ok(node.flex===undefined||(positive(node.flex)&&node.span===undefined),node.id+' 伸縮權重錯誤');
  if(node.children!==undefined){
    ok(Array.isArray(node.children)&&node.children.length>0,node.id+' 子項為空');
    return {...node,children:node.children.map(x=>expand(x,defs,changes,seen,stack,prefix))};
  }
  return node;
}

/// <summary>先扣除內距、間隔及固定項，按權重的累計比例取整，最後一項吸收像素餘差。</summary>
function arrange(node,box){
  const [x,y,w,h]=box,flow=node.flow??'column',gap=node.gap??0;
  const pad=Array.isArray(node.pad)?node.pad:Array(4).fill(node.pad??0);
  ok(pad.length===4&&pad.every(natural)&&natural(gap),node.id+' 內距或間距錯誤');
  const [l,t,r,b]=pad,inner=[x+l,y+t,w-l-r,h-t-b];
  ok(inner[2]>0&&inner[3]>0,node.id+' 內距過大');
  const children=node.children??[];
  ok(['column','row','grid','overlay'].includes(flow),node.id+' 排版方向無效');
  ok(node.columns===undefined||flow==='grid',node.id+' columns 只適用於網格');
  if(flow==='grid'){
    const cols=node.columns,rows=Math.ceil(children.length/cols);
    ok(positive(cols)&&cols<=inner[2],node.id+' 網格欄數無效');
    const width=inner[2]-gap*(cols-1),height=inner[3]-gap*(rows-1);
    ok(width>=cols&&height>=rows,node.id+' 網格間距太大');
    // 以同一對分界計算相鄰格，避免整數捨入產生破縫。未滿一列的格子維持欄寬。
    return children.map((c,i)=>{
      ok(!c.span&&!c.flex&&!c.rect&&!c.anchor,c.id+' 網格不可另外指定座標或長度');
      const col=i%cols,row=Math.floor(i/cols);
      const x0=Math.round(width*col/cols),y0=Math.round(height*row/rows);
      return [inner[0]+x0+gap*col,inner[1]+y0+gap*row,Math.round(width*(col+1)/cols)-x0,Math.round(height*(row+1)/rows)-y0];
    });
  }
  if(flow==='overlay'){
    ok(!gap,node.id+' 疊放不能有間隔');
    return children.map(c=>{
      ok(!c.flex&&!c.span,c.id+' 疊放區只接受 rect');
      let rect=c.rect??[0,0,inner[2],inner[3]];
      if(c.anchor!==undefined){
        // 錨點同時指定父內框和子框的對齊位置。相對位移可為負數，最終邊界仍須落在內框。
        ok(Array.isArray(c.anchor)&&c.anchor.length===2&&c.anchor.every(v=>typeof v==='number'&&v>=0&&v<=1)&&
          Array.isArray(c.rect)&&rect.length===4&&rect.every(Number.isSafeInteger),c.id+' 錨點需要兩個 0 至 1 的數值及整數 rect');
        rect=rect.slice();
        for(let i=0;i<2;i++){rect[i]+=Math.round((inner[i+2]-rect[i+2])*c.anchor[i]);}
      }
      ok(Array.isArray(rect)&&rect.length===4&&rect.every(natural)&&rect[2]>0&&rect[3]>0&&
        rect[0]+rect[2]<=inner[2]&&rect[1]+rect[3]<=inner[3],c.id+' 超出父容器');
      return [inner[0]+rect[0],inner[1]+rect[1],rect[2],rect[3]];
    });
  }
  const axis=flow==='row'?0:1;
  const free=inner[axis+2]-gap*(children.length-1)-children.reduce((n,c)=>n+(c.span??0),0);
  const total=children.reduce((n,c)=>n+(c.span?0:c.flex??1),0);
  ok(free>=0,node.id+' 固定項超出可用空間 '+(-free)+' px');
  let cursor=inner[axis],share=0,allocated=0;
  return children.map(c=>{
    ok(c.rect===undefined&&c.anchor===undefined,c.id+' 指定 rect 需使用 overlay 父容器');
    const out=inner.slice();
    out[axis]=cursor;
    if(c.span){out[axis+2]=c.span;}
    else{
      share+=c.flex??1;
      const end=Math.round(free*share/total);
      out[axis+2]=end-allocated;
      allocated=end;
    }
    ok(out[axis+2]>0,c.id+' 沒有可用空間');
    cursor+=out[axis+2]+gap;
    return out;
  });
}

/// <summary>填色可以沿圖層的水平或垂直軸漸變，座標先留在來源視框，避免縮放後偏移。</summary>
function pigment(ctx,fill,axis,w,h){
  if(typeof fill==='string'){return fill;}
  const ramp=ctx.createLinearGradient(0,0,axis==='x'?w:0,axis==='x'?0:h);
  ramp.addColorStop(0,fill[0]);
  ramp.addColorStop(1,fill[1]);
  return ramp;
}

/// <summary>依專案指定的色彩與形狀畫出獨立的介面底圖，不合併標題、資料或按鈕文字。</summary>
function surface(name,raw,width,height,stage){
  const style=typeof raw==='string'||Array.isArray(raw)?{fill:raw}:raw;
  if(style?.paths!==undefined){
    fields(style,'paths box',name);
    const bounds=Array.isArray(style.box)?style.box:[style.box,style.box];
    ok(Array.isArray(style.paths)&&style.paths.length>0&&bounds.length===2&&bounds.every(n=>positive(n)&&n<=16384),name+' 圖標視框或路徑錯誤');
    const [bw,bh]=bounds;
    const id='shape_'+sha(JSON.stringify({style,width,height})).slice(0,20);
    const asset={id,size:[width,height],pack:null,alpha:'any',prompt:name};
    const canvas=stage==='plan'?null:createCanvas(width,height);
    const ctx=canvas?.getContext('2d'),scale=Math.min(width/bw,height/bh);
    if(ctx){
      ctx.translate((width-scale*bw)/2,(height-scale*bh)/2);
      ctx.scale(scale,scale);ctx.lineCap='round';ctx.lineJoin='round';
    }
    for(const path of style.paths){
      fields(path,'d fill stroke line axis',name);
      const stops=Array.isArray(path.fill)?path.fill:[path.fill];
      const validColor=x=>typeof x==='string'&&/^#[a-fA-F0-9]{6}([a-fA-F0-9]{2})?$/.test(x);
      ok((!Array.isArray(path.fill)||stops.length===2)&&(path.axis===undefined||
        (stops.length===2&&['x','y'].includes(path.axis))),name+' 路徑漸層需兩色及 x 或 y 軸');
      ok(typeof path.d==='string'&&path.d.length<32000&&/^[Mm][MmLlHhVvCcSsQqTtAaZz0-9, .+eE\s-]+$/.test(path.d.trim())&&
        Boolean(path.stroke||path.fill)&&(path.stroke===undefined||validColor(path.stroke))&&
        (path.fill===undefined||stops.every(validColor))&&
        (path.line===undefined||typeof path.line==='number'&&path.line>0&&path.line<=Math.max(bw,bh)),name+' 圖標資料不合法');
      const shape=new Path2D(path.d.trim());
      if(ctx&&path.fill){ctx.fillStyle=pigment(ctx,path.fill,path.axis,bw,bh);ctx.fill(shape);}
      if(ctx&&path.stroke){ctx.strokeStyle=path.stroke;ctx.lineWidth=path.line??1;ctx.stroke(shape);}
    }
    return {asset,buffer:canvas?.toBuffer('image/png')};
  }
  fields(style,'fill radius stroke line slice axis',name);
  const {fill,radius=0,stroke,line=1,slice=0}=style;
  const colors=Array.isArray(fill)?fill:[fill];
  ok(style.axis===undefined||(colors.length===2&&['x','y'].includes(style.axis)),name+' 漸層需兩色及 x 或 y 軸');
  ok(stroke===undefined||typeof stroke==='string',name+' 描邊顏色錯誤');
  ok((colors.length===1||colors.length===2)&&colors.concat(stroke??[]).every(c=>typeof c==='string'&&/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(c)),name+' 顏色需為十六進位 RGB 或 RGBA');
  ok(natural(radius)&&natural(slice)&&positive(line)&&line<=16384&&radius<=8192&&slice<=8191,name+' 圓角、描邊或九宮格設定錯誤');
  ok(!slice||(slice>=radius+(stroke?line:0)&&colors.length===1),name+' 九宮格須保留完整圓角描邊並用純色');
  const w=slice?slice*2+2:width,h=slice?slice*2+2:height;
  ok(w*h<=33554432&&Math.min(w,h)>=(stroke?line*2:1),name+' 底圖尺寸超限');
  const id='shape_'+sha(JSON.stringify({style,w,h})).slice(0,20);
  const asset={id,size:[w,h],pack:null,alpha:'any',prompt:name,wire:'panel'};
  if(slice){asset.border=Array(4).fill(slice);}
  if(stage==='plan'){return {asset};}
  const canvas=createCanvas(w,h),ctx=canvas.getContext('2d');
  ctx.fillStyle=pigment(ctx,colors.length===1?colors[0]:colors,style.axis,w,h);
  const inset=stroke?line/2:0;
  ctx.beginPath();ctx.roundRect(inset,inset,w-inset*2,h-inset*2,radius);ctx.fill();
  if(stroke){ctx.lineWidth=line;ctx.strokeStyle=stroke;ctx.stroke();}
  return {asset,buffer:canvas.toBuffer('image/png')};
}

/// <summary>將代理依原案完成的設計編譯為共用畫面規格，供線框、命名、真實文字排版和 PSD 讀回共用。</summary>
export function project(dir,stage){
  const file=join(dir,'design.json'),full=join(dir,'ui.json');
  if(!existsSync(file)){return {spec:read(full)};}
  ok(!existsSync(full),'同一工作目錄不可同時有 design.json 與 ui.json');
  const bytes=readFileSync(file),d=JSON.parse(bytes);
  fields(d,'title projectId direction assumptions size sources requirements terms paints images fonts parts views entry theme','design.json');
  let themeHash;
  if(d.theme!==undefined){
    ok(typeof d.theme==='string'&&token.test(d.theme),'主題識別碼無效');
    const content=readFileSync(join(dir,'themes',d.theme+'.json'));
    themeHash=sha(content);
    const theme=JSON.parse(content);
    fields(theme,'direction paints fonts','主題');
    if(theme.direction!==undefined){d.direction=theme.direction;}
    // 畫筆整項取代，避免從原主題帶入不相容的描邊或切片。文字只覆寫指定的樣式欄位。
    for(const key of ['paints','fonts']){
      if(theme[key]===undefined){continue;}
      ok(theme[key]&&typeof theme[key]==='object'&&!Array.isArray(theme[key]),'主題 '+key+' 需為物件');
      for(const [id,value] of Object.entries(theme[key])){
        ok(d[key]&&Object.hasOwn(d[key],id),'主題未知樣式 '+id);
        if(key==='fonts'){fields(value,'size color align leading face',id);}
        d[key][id]=key==='fonts'?{...d[key][id],...value}:value;
      }
    }
  }
  ok(typeof d.projectId==='string'&&/^[A-Z][A-Za-z0-9]{0,63}$/.test(d.projectId),'請指定穩定的 projectId，如 GardenApp');
  ok(Array.isArray(d.requirements)&&Array.isArray(d.views),'請列出需求與畫面');
  for(const key of ['paints','images','fonts','parts','terms']){
    if(d[key]!==undefined){ok(d[key]&&typeof d[key]==='object'&&!Array.isArray(d[key]),key+' 需要物件');}
  }
  const requirements=d.requirements.map(r=>({...r,kind:r.kind??'ui'}));
  const reqs=new Map(requirements.map(r=>[r.id,r]));
  const derived=new Set(requirements.filter(r=>r.kind==='ui'&&!r.views));
  const generated=new Map(),assets=new Map(),surfaces=new Map(),views=[],fonts=[];
  const custom=Object.values(d.fonts??{}).some(f=>f.face!==undefined);
  const typefaces=custom?new Map():undefined;
  for(const [id,f] of Object.entries(d.fonts??{})){
    fields(f,'size color align leading face',id);
    const {face,...style}=f;
    if(face!==undefined){fields(face,'family postscript',id);}
    const {family,postscript}=face??{family:'Harbor Sans',postscript:'HarborSans'};
    if(custom){
      ok(typeof family==='string'&&family.trim()&&typeof postscript==='string'&&/^[a-zA-Z0-9_-]+$/.test(postscript),id+' 字型名稱無效');
      const folder=face?join(dir,'fonts'):join(root,'../assets/fonts');
      const file=join(folder,postscript+'.ttf'),hash=sha(readFileSync(file));
      for(const known of typefaces.values()){
        if(known.postscript.toLowerCase()===postscript.toLowerCase()||known.family===family){
          ok(known.postscript===postscript&&known.family===family&&hash===known.hash,id+' 字型名稱衝突');
        }
      }
      if(!typefaces.has(postscript)){
        ok(GlobalFonts.registerFromPath(file,family),id+' 無法載入字型');
        typefaces.set(postscript,{family,postscript,folder,hash});
      }
    }
    fonts.push({id,family,postscript,align:'left',...style});
  }
  for(const [id,art] of Object.entries(d.images??{})){
    fields(art,'size prompt fit alpha border refs pack',id);
    ok(token.test(id)&&!id.startsWith('shape_'),'圖片識別碼無效 '+id);
    assets.set(id,{id,alpha:'any',pack:null,...art});
  }
  const paints=d.paints??{};
  const saved=existsSync(join(dir,'naming.json'))?read(join(dir,'naming.json')):{};
  ok(!saved.projectId||d.projectId===saved.projectId,'命名表來自另一專案');
  const profile={...saved,projectId:d.projectId,terms:{...d.terms,...saved.terms},views:{...saved.views}};
  for(const v of d.views){
    fields(v,'id name screen state locale size req layout patch','畫面');
    ok(typeof v.id==='string'&&token.test(v.id),'畫面識別碼錯誤');
    const size=v.size??d.size;
    ok(Array.isArray(size)&&size.length===2&&size.every(n=>positive(n)&&n<=16384)&&size[0]*size[1]<=33554432,v.id+' 畫布尺寸無效');
    if(v.name!==undefined){
      const old=profile.views[v.id];
      ok(!old?.name||old.name===v.name,v.id+' 已鎖定畫面名稱');
      profile.views[v.id]={...old,name:v.name};
    }
    const seen=new Set(),patch=v.patch??{};
    const layout=expand(v.layout,d.parts??{},patch,seen);
    for(const key of Object.keys(patch)){ok(seen.has(key),v.id+' 未找到被覆寫的節點 '+key);}
    ok(!layout.span&&!layout.flex&&!layout.rect&&!layout.anchor,v.id+' 根節點由畫布決定大小');
    const view={id:v.id,screen:v.screen,state:v.state,size,layers:[],actions:[],controls:[]};
    if(v.locale){view.locale=v.locale;}
    views.push(view);
    /// <summary>只輸出可見圖層，控件底圖、填充與標籤保持相鄰，排版容器不產生空群組。</summary>
    function visit(n,rect,inherited,parentButton){
      const group=n.id,trace=n.req??inherited,req=Array.isArray(trace)?trace:[trace];
      const [x,y,w,h]=rect;
      const bg=n.paint!==undefined||n.image!==undefined;
      ok(!(n.paint!==undefined&&n.image!==undefined)&&!(n.button&&n.meter),group+' 重複底圖或控件');
      if(n.button!==undefined){fields(n.button,'to effect enabled',group);}
      if(n.meter!==undefined){fields(n.meter,'value fill',group);}
      ok(n.children||[n.flow,n.columns,n.pad,n.gap].every(x=>x===undefined),group+' 只有容器能分配內距和間隔');
      ok(!n.children||(!n.meter&&n.text===undefined),group+' 容器內請將文字及進度分成子項');
      ok(!parentButton||(!n.button&&!n.meter),group+' 按鈕內不可嵌套另一個控件');
      ok(n.children||bg||n.text!==undefined,group+' 空白節點');
      ok(!n.button||bg,group+' 按鈕缺底圖');
      ok(n.text!==undefined||(!n.font&&!n.binding),group+' 文字樣式或綁定沒有對應文字');
      /// <summary>保留需求到實例的雙向對應。明列 views 的覆蓋責任由完整規格檢查再次核對。</summary>
      function put(id,content,box=rect){
        for(const key of req){
          const r=reqs.get(key);
          ok(r?.kind==='ui',group+' 缺需求或對應到非 UI 條款 '+key);
          if(derived.has(r)){r.views??=[];if(!r.views.includes(v.id)){r.views.push(v.id);}}
        }
        // 按鈕內的圖示、裝飾與可編輯標籤同屬一個 .btn，避免獨立面板截走點擊。
        view.layers.push({id,group:parentButton??group,rect:box,req,...content});
      }
      /// <summary>同一樣式和像素尺寸只註冊一份，九宮格原件不隨使用尺寸變動。</summary>
      function draw(name,box){
        ok(typeof name==='string'&&Object.hasOwn(paints,name),group+' 未知底圖樣式 '+name);
        const key=Number.isSafeInteger(paints[name]?.slice)&&paints[name].slice>0?name:JSON.stringify([name,box[2],box[3]]);
        if(surfaces.has(key)){return surfaces.get(key);}
        const {asset,buffer}=surface(name,paints[name],box[2],box[3],stage);
        surfaces.set(key,asset.id);
        if(!assets.has(asset.id)){assets.set(asset.id,asset);generated.set(asset.id,buffer);}
        return asset.id;
      }
      if(n.image!==undefined){ok(typeof n.image==='string'&&Object.hasOwn(d.images??{},n.image),group+' 未知圖片 '+n.image);}
      if(bg){put(group,{asset:n.image??draw(n.paint,rect)});}
      if(n.text!==undefined){
        ok(typeof n.text==='string'&&n.text.trim()&&n.font,group+' 文字或字型缺失');
        put(bg?group+'_label':group,{text:n.text,font:n.font,...(n.binding?{binding:n.binding}:{})});
      }
      if(n.button){
        const {enabled=true,to,effect}=n.button;
        ok(typeof enabled==='boolean'&&(enabled?Boolean(to&&effect):to===undefined&&effect===undefined),group+' 啟用按鈕需有去向和效果，禁用時不可掛操作');
        view.controls.push({type:'button',group,background:group,enabled});
        if(enabled){view.actions.push({from:group,event:'點擊',to,effect});}
      }
      if(n.meter){
        const {value,fill}=n.meter;
        ok(bg&&n.text===undefined&&typeof value==='number'&&value>=0&&value<=1&&(value===0||Math.round(w*value)>=1),group+' 量表須有底圖，非零值至少一像素，文字請獨立放置');
        const box=[x,y,value===0?w:Math.round(w*value),h];
        put(group+'_fill',{asset:draw(fill,box)},box);
        view.controls.push({type:'slider',group,background:group,fill:group+'_fill',value});
      }
      if(n.children){
        const boxes=arrange(n,rect);
        for(const [i,child] of n.children.entries()){visit(child,boxes[i],req,n.button?group:parentButton);}
      }
    }
    visit(layout,[0,0,...size],v.req);
  }
  const routes=d.entry===undefined?undefined:pathsFrom(views,d.entry);
  return {routes,spec:{version:1,title:d.title,direction:d.direction,maxAtlas:2048,assumptions:d.assumptions??[],
    sources:d.sources,requirements,fonts,assets:[...assets.values()],views},profile,generated,typefaces,designHash:themeHash?sha(sha(bytes)+themeHash):sha(bytes)};
}


/// <summary>以畫面編號廣度優先搜尋可點路徑。外部事件獨立列出，不能用來假定另一個內部畫面可達。</summary>
function pathsFrom(views,entry){
  const pages=new Map(views.map(v=>[v.id,v])),external=[],paths=new Map([[entry,[]]]);
  ok(pages.has(entry),'未知起始畫面 '+entry);
  for(const [id,route] of paths){
    for(const a of pages.get(id).actions){
      const edge={from:id,button:a.from,to:a.to};
      if(a.to.startsWith('@')){external.push(edge);continue;}
      ok(pages.has(a.to),id+' 操作目標不存在 '+a.to);
      if(!paths.has(a.to)){paths.set(a.to,[...route,edge]);}
    }
  }
  const missing=views.filter(v=>!paths.has(v.id)).map(v=>v.id);
  ok(!missing.length,'從 '+entry+' 無法到達 '+missing.join('、'));
  return {entry,paths:Object.fromEntries(paths),external};
}
