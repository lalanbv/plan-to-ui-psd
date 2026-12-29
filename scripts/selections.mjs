/** <summary>將完整的多套美術預覽依畫面配對，保留獨立選擇與各自的操作。只寫入新目錄。</summary> */
import {readFileSync,writeFileSync,realpathSync,mkdirSync,existsSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {snapshot} from './composition.mjs'

/** <summary>逐一檢查題目、判準、優點及代價，缺少人為評析時拒絕代填評分。</summary> */
function sentence(value,key){
  if(typeof value!=='string'||!value.trim()){throw Error('缺少內容 '+key)}
  return value.trim()
}
/** <summary>逐頁比對圖檔與互動規格。外觀相同但熱區不同的設計仍保留為獨立選項。</summary> */
function groupProject(project,root,images){
  const name=sentence(project.name,'專案')
  if(!Array.isArray(project.options)||project.options.length<2){throw Error('至少需要兩套完整預覽')}
  const suites=[],pages=[]
  for(const [i,entry] of project.options.entries()){
    const title=sentence(entry.name,'方案名')
    if(suites.includes(title)){throw Error('方案名稱重複 '+title)}
    suites.push(title)
    const dir=resolve(root,sentence(entry.dir,'預覽路徑'))
    const source=snapshot(dir)
    const file=join(dir,'contrast.json')
    const contrast=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{}
    if(i===0){
      for(const v of source.views){
        const id=v.id,r=project.reviews?.[id]
        if(!r){throw Error('缺少評析 '+id)}
        pages.push({id,title:sentence(r.title,id),size:v.size,task:sentence(r.task,id),answer:sentence(r.answer,id),
          reason:sentence(r.reason,id),variants:[]})
      }
    }
    if(pages.length!==source.views.length){throw Error('畫面數不符 '+title)}
    for(const page of pages){
      const v=source.views.find(view=>{return view.id===page.id})
      if(!v||v.size.join()!==page.size.join()){throw Error('畫面或尺寸不符 '+title+'/'+page.id)}
      const controls=v.items.filter(item=>{return item.kind==='button'})
      for(const c of controls){
        const [x,y,w,h]=c.rect
        if(![x,y,w,h].every(Number.isFinite)||x<0||y<0||w<=0||h<=0||x+w>v.size[0]||y+h>v.size[1]||
          (c.enabled&&!pages.some(p=>{return p.id===c.to}))){throw Error('熱區或去向無效 '+title+'/'+page.id)}
      }
      const existing=page.variants.find(a=>{return images[a.image]===v.png&&JSON.stringify(a.controls)===JSON.stringify(controls)})
      if(existing){existing.names.push(title);continue}
      const note=project.reviews[page.id].notes?.[title]
      const scores=(contrast[page.id]??[]).map(r=>{return r.p05}).filter(Number.isFinite)
      const enabled=controls.filter(c=>{return c.enabled})
      const image=images.length
      images.push(v.png)
      page.variants.push({image,names:[title],controls,pro:sentence(note?.[0],title+'/'+page.id+' 優點'),
        con:sentence(note?.[1],title+'/'+page.id+' 代價'),contrast:scores.length?Math.min(...scores):null,
        tap:enabled.length?Math.min(...enabled.map(c=>{return Math.min(...c.rect.slice(2))})):null})
    }
  }
  for(const p of pages){
    const r=project.reviews[p.id]
    /** <summary>以合併後的選項解析陳列次序。</summary> */
    const index=n=>{return p.variants.findIndex(a=>{return a.names.includes(n)})}
    p.best=index(r.pick)
    p.pair=r.pair?r.pair.map(index):[...new Set([0,p.variants.length-1])]
    if(p.best<0||p.pair.length!==Math.min(2,p.variants.length)||p.pair.includes(-1)||new Set(p.pair).size!==p.pair.length){
      throw Error('推薦或對照組無效，請檢查同圖同操作的重複稿 '+p.id)
    }
  }
  for(const k of ['start','entry']){
    if(project[k]!==undefined&&!pages.some(p=>{return p.id===project[k]})){throw Error('無效起始頁 '+k)}
  }
  return {name,suites,pages,start:project.start??pages[0].id,entry:project.entry??pages[0].id}
}
/** <summary>全部檢查通過才輸出不含來源路徑的離線頁及無損圖。檔名由序號產生。</summary> */
export function selectionBook(manifest,out){
  const config=JSON.parse(readFileSync(manifest,'utf8'))
  if(!Array.isArray(config.projects)||!config.projects.length){throw Error('未提供專案')}
  const images=[]
  const projects=config.projects.map(p=>{return groupProject(p,dirname(resolve(manifest)),images)})
  if(new Set(projects.map(p=>{return p.name})).size!==projects.length){throw Error('專案名稱重複')}
  const template=readFileSync(new URL('./src/selections.html',import.meta.url),'utf8')
  const data=JSON.stringify({edition:sentence(config.edition,'選稿批次'),projects}).replaceAll('<','\\u003c')
  mkdirSync(out)
  mkdirSync(join(out,'art'))
  for(const [i,png] of images.entries()){writeFileSync(join(out,'art',i+'.png'),Buffer.from(png,'base64'),{flag:'wx'})}
  const file=resolve(out,'選稿.html')
  writeFileSync(file,template.replace('<!--DATA-->',()=>{return data}),{flag:'wx'})
  return {file,images:images.length,projects:projects.map(p=>{return {name:p.name,suites:p.suites.length,pages:p.pages.length,variants:p.pages.map(v=>{return v.variants.length})}})}
}
if(process.argv[1]&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.argv.length!==4){throw Error('node scripts/selections.mjs <評析.json> <新目錄>')}
  console.log(JSON.stringify(selectionBook(process.argv[2],process.argv[3])))
}
