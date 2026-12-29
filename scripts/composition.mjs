/** <summary>從一或兩份美術預覽製作離線構圖審稿頁。只讀快照，不載入原始工程或修改預覽。</summary> */
import {readFileSync, writeFileSync, realpathSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

/** <summary>只嵌入預覽畫面與檢視所需的文字、操作和量表，不帶入來源路徑與工單。</summary> */
export function snapshot(dir) {
  const report=JSON.parse(readFileSync(join(dir,'report.json'),'utf8'))
  const spec=JSON.parse(readFileSync(join(dir,'spec.json'),'utf8'))
  if (report.stage!=='preview' || !spec.views.length || report.views!==spec.views.length) {
    throw new Error('請指定完整的美術預覽目錄')
  }
  const fonts=new Map(spec.fonts.map(f=>{return [f.id,f]}))
  const seen=new Set()
  const views=[]
  for (const v of spec.views) {
    if (!/^[a-z][a-z0-9_-]{0,63}$/.test(v.id) || seen.has(v.id)) {throw new Error('無效或重複畫面編號')}
    seen.add(v.id)
    const png=readFileSync(join(dir,'views',v.id+'.png'))
    // 固定 PNG 檔頭及畫布，避免錯配後仍以舊座標繪製熱區。
    if (png.length<24 || png.toString('hex',0,8)!=='89504e470d0a1a0a' ||
        png.readUInt32BE(16)!==v.size[0] || png.readUInt32BE(20)!==v.size[1]) {
      throw new Error('預覽圖或尺寸不符 '+v.id)
    }
    const labels=v.layers.filter(l=>{return l.text!==undefined}).map(l=>{
      const f=fonts.get(l.font)
      return {id:l.id,text:l.text,group:l.group,rect:l.rect,size:f.size,align:f.align,leading:f.leading}
    })
    const items=[]
    for (const c of v.controls??[]) {
      const layer=v.layers.find(l=>{return l.id===c.background})
      const a=v.actions.find(t=>{return t.from===c.group})
      if (!layer || (c.type==='button' && c.enabled && !a)) {throw new Error('缺少操作資料 '+v.id+'/'+c.group)}
      items.push({kind:c.type,group:c.group,rect:layer.rect,value:c.value,enabled:c.enabled,to:a?.to,effect:a?.effect})
    }
    views.push({id:v.id,screen:v.screen,state:v.state,size:v.size,labels,items,png:png.toString('base64')})
  }
  return {title:spec.title,views}
}

/** <summary>只將正面積相交列為待查。畫框接邊與內部空白不代表實際筆畫遮擋。</summary> */
function touches([x,y,w,h],[a,b,c,d]) {
  return x<a+c && a<x+w && y<b+d && b<y+h
}

/** <summary>在指定畫面檢查文字、量表與按鈕框。舊稿可另標位置，避免用改稿的臉部位置評斷原稿。</summary> */
function annotate(view, name, rect) {
  if(!Array.isArray(rect) || rect.length!==4 || !rect.every(Number.isFinite) ||
     rect[0]<0 || rect[1]<0 || rect[2]<=0 || rect[3]<=0 ||
     rect[0]+rect[2]>view.size[0] || rect[1]+rect[3]>view.size[1]) {
    throw new Error('視野範圍超出畫布或無效 '+view.id+' '+name)
  }
  const hits=[]
  for(const label of view.labels) {
    if(touches(rect,label.rect)){hits.push('文字 '+label.id)}
  }
  for(const item of view.items) {
    if(touches(rect,item.rect)){
      const kind=item.kind==='slider'?'量表':item.enabled?'按鍵':'禁用'
      hits.push(kind+' '+item.group)
    }
  }
  view.regions??=[]
  view.regions.push({name,rect,hits})
}

/** <summary>審稿註記獨立於交付規格。只帶入頁面、名稱與有效座標。</summary> */
function focusViews(current, previous, config) {
  const data=JSON.parse(readFileSync(config,'utf8'))
  if(!data || typeof data!=='object' || Array.isArray(data) ||
     (data.start!==undefined && !current.views.some(v=>{return v.id===data.start})) ||
     (data.regions!==undefined && !Array.isArray(data.regions))){
    throw new Error('視野設定或起始頁無效')
  }
  current.start=data.start
  for(const row of data.regions??[]) {
    const view=current.views.find(v=>{return v.id===row?.view})
    if(!view || typeof row.name!=='string' || !row.name.trim() ||
       view.regions?.some(z=>{return z.name===row.name.trim()}) ||
       (row.previous!==undefined && !previous)){
      throw new Error('視野標記的畫面、名稱或對照稿無效')
    }
    const name=row.name.trim()
    annotate(view,name,row.rect)
    if(previous){
      const peer=previous.views.find(v=>{return v.id===row.view})
      annotate(peer,name,row.previous===undefined?row.rect:row.previous)
    }
  }
}

/** <summary>按編號配對。各稿採用自己的點按位置，允許狀態次序與圖層名稱不同。</summary> */
export function compose(dir,out,original,focus) {
  const current=snapshot(dir)
  const previous=original?snapshot(original):null
  if (previous) {
    const peers=new Map(previous.views.map(v=>{return [v.id,v]}))
    if (peers.size!==current.views.length || current.views.some(v=>{return peers.get(v.id)?.size.join()!==v.size.join()})) {
      throw new Error('原稿與改稿的畫面編號及畫布須一致')
    }
  }
  if(focus!==undefined){focusViews(current,previous,focus)}
  const template=readFileSync(new URL('./src/composition.html',import.meta.url),'utf8')
  // 轉義標籤起始字元，避免案名、文案或動作描述結束資料區。函式替換保留原文中的美元符號。
  const payload=JSON.stringify({current,previous}).replaceAll('<','\\u003c')
  writeFileSync(out,template.replace('<!--DATA-->',()=>{return payload}),{flag:'wx'})
  return {file:resolve(out),views:current.views.length,paired:!!previous}
}
if (process.argv[1] && realpathSync(process.argv[1])===fileURLToPath(import.meta.url)) {
  const args=process.argv.slice(2)
  let focus
  if(args.length>=4 && args.at(-2)==='--focus'){focus=args.pop();args.pop()}
  if (args.length<2 || args.length>3 || args.includes('--focus')) {
    console.error('node scripts/composition.mjs <美術預覽目錄> <新檔.html> [原稿預覽目錄] [--focus 視野.json]')
    process.exitCode=1
  } else {
    console.log(JSON.stringify(compose(args[0],args[1],args[2],focus)))
  }
}
