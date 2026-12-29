import {test} from 'node:test'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync} from 'node:fs'
import {join} from 'node:path'
import {compose, snapshot} from '../composition.mjs'
import {dependency} from '../dependencies.mjs'
const {PNG}=dependency('pngjs')

/** <summary>每次測試使用獨立目錄和小型有效 PNG，不依賴本機專案。</summary> */
function workspace(t) {
  const root=mkdtempSync(join(tmpdir(),'review board '))
  t.after(()=>{rmSync(root,{recursive:true,force:true})})
  return root
}
/** <summary>合成一組可改順序的預覽，含跨頁按鈕、禁用按鈕與零量表。</summary> */
function preview(dir,ids,width=4) {
  mkdirSync(join(dir,'views'),{recursive:true})
  const views=[]
  for (const id of ids) {
    const rect=[0,0,width,4]
    writeFileSync(join(dir,'views',id+'.png'),PNG.sync.write(new PNG({width,height:4})))
    views.push({id,screen:'測試',state:id,size:[width,4],layers:[
      {id:'go',rect},{id:'label',rect,text:'</script> $&',font:'face',group:'go'},
      {id:'gauge',rect}
    ],actions:id==='one'?[{from:'go',to:'two',effect:'選擇'}]:[],
    controls:[{type:'button',group:'go',background:'go',enabled:id==='one'},
      {type:'slider',group:'gauge',background:'gauge',value:0}]})
  }
  writeFileSync(join(dir,'spec.json'),JSON.stringify({title:'實例',fonts:[{id:'face',size:2}],views}))
  writeFileSync(join(dir,'report.json'),JSON.stringify({stage:'preview',views:views.length}))
  return dir
}

test('雙稿保留各自順序與禁用狀態，特殊文字可往返，不覆寫舊稿',t=>{
  const root=workspace(t)
  const a=preview(join(root,'新'),['one','two'])
  const b=preview(join(root,'舊'),['two','one'])
  const out=join(root,'對照.html')
  assert.equal(compose(a,out,b).paired,true)
  const html=readFileSync(out,'utf8')
  const data=JSON.parse(html.split('id="data">')[1].split('</script>')[0])
  assert.equal(data.current.views[0].labels[0].text,'</script> $&')
  assert.equal(data.current.views[0].items[0].to,'two')
  assert.equal(data.previous.views[0].id,'two')
  assert.equal(data.previous.views[0].items[0].enabled,false)
  assert.equal(data.previous.views[0].items[1].value,0)
  assert.throws(()=>{compose(a,out)},{code:'EEXIST'})
  assert.equal(compose(a,join(root,'單稿.html')).paired,false)
})

test('拒絕不相同的畫布或狀態集、重複編號及錯誤圖片',t=>{
  const root=workspace(t)
  const a=preview(join(root,'a'),['one','two'])
  const out=join(root,'out.html')
  assert.throws(()=>{compose(a,out,preview(join(root,'b'),['one','two'],5))},/畫布/)
  assert.throws(()=>{compose(a,out,preview(join(root,'c'),['other','two']))},/編號/)
  assert.throws(()=>{snapshot(preview(join(root,'d'),['two','two']))},/重複/)
  writeFileSync(join(a,'views','one.png'),'缺圖')
  assert.throws(()=>{snapshot(a)},/預覽圖/)
})

test('視野檢查依個別稿的座標判斷相交、接邊、禁用與零量表',t=>{
  const root=workspace(t)
  const a=preview(join(root,'新'),['one','two'])
  const b=preview(join(root,'舊'),['two','one'])
  const spec=JSON.parse(readFileSync(join(b,'spec.json')))
  for(const v of spec.views){for(const l of v.layers){l.rect=[0,0,2,2]}}
  writeFileSync(join(b,'spec.json'),JSON.stringify(spec))
  const focus=join(root,'視野.json')
  const out=join(root,'對照.html')
  writeFileSync(focus,JSON.stringify({start:'two',regions:[
    {view:'one',name:'臉部 </script>',rect:[1,1,1,1],previous:[2,1,2,2]},
    {view:'two',name:'儀表',rect:[1,1,2,1]}
  ]}))
  compose(a,out,b,focus)
  const data=JSON.parse(readFileSync(out,'utf8').split('id="data">')[1].split('</script>')[0])
  assert.equal(data.current.start,'two')
  assert.equal(data.current.views[0].regions[0].name,'臉部 </script>')
  assert.deepEqual(data.previous.views[1].regions[0].hits,[])
  assert.deepEqual(data.current.views[0].regions[0].hits,['文字 label','按鍵 go','量表 gauge'])
  assert.deepEqual(data.previous.views[0].regions[0].hits,['文字 label','禁用 go','量表 gauge'])
})
test('視野設定拒絕越界、失效畫面、意外空值與重複名稱',t=>{
  const root=workspace(t)
  const a=preview(join(root,'新'),['one','two'])
  const focus=join(root,'視野.json')
  const out=join(root,'單稿.html')
  const r={view:'one',name:'臉部',rect:[0,0,4,4]}
  for(const c of [null,{start:'other'},{regions:{}},{regions:[null]},{regions:[r,r]},
    {regions:[{...r,view:'empty'}]},{regions:[{...r,previous:r.rect}]},
    ...[[1,0,4,4],[0,0,-1,4],[0,0,0,1],[0,'0',4,4],[0,0,3]].map(rect=>{return {regions:[{...r,rect}]}})]){
    writeFileSync(focus,JSON.stringify(c))
    assert.throws(()=>{compose(a,out,undefined,focus)},/視野/)
  }
  writeFileSync(focus,JSON.stringify({regions:[r]}))
  assert.equal(compose(a,out,undefined,focus).paired,false)
})

import {selectionBook} from '../selections.mjs'

/** <summary>只改一個熱區。靜態圖相同，按鍵不相同，不能合併選擇。</summary> */
function alternatives(root){
  preview(join(root,'a'),['one','two'])
  preview(join(root,'b'),['two','one'])
  const file=join(root,'b','spec.json')
  const spec=JSON.parse(readFileSync(file,'utf8'))
  spec.views[1].layers[0].rect=[0,0,3,4]
  writeFileSync(file,JSON.stringify(spec))
  const r={title:'同一題',task:'去哪裡',answer:'第二頁',pick:'乙',reason:'手指距離',notes:{甲:['較大','較密'],乙:['空間多','較小']}}
  const fileIn=join(root,'評析.json')
  const p={name:'</script> $&',options:[{name:'甲',dir:'a'},{name:'乙',dir:'b'}],reviews:{one:r,two:structuredClone(r)}}
  return {fileIn,p,build(){
    writeFileSync(fileIn,JSON.stringify({edition:'一',projects:[p]}))
    return selectionBook(fileIn,join(root,'選稿'))
  }}
}
test('選稿合併相同圖與按鍵，保留共用套名、禁用和不同熱區',t=>{
  const root=workspace(t),data=alternatives(root)
  const result=data.build()
  assert.equal(result.images,3)
  const html=readFileSync(result.file,'utf8')
  const [g]=JSON.parse(html.split('id="data">')[1].split('</script>')[0]).projects
  assert.equal(g.name,'</script> $&')
  assert.deepEqual(g.pages[0].pair,[0,1])
  assert.equal(g.pages[0].best,1)
  assert.equal(g.pages[0].variants[1].tap,3)
  assert.deepEqual(g.pages[1].variants[0].names,['甲','乙'])
  assert.equal(g.pages[1].variants[0].tap,null)
  assert.equal(g.pages[1].variants[0].controls[0].enabled,false)
  assert.ok(!html.includes(root))
  assert.throws(()=>{data.build()},{code:'EEXIST'})
})
test('選稿拒絕缺失評析、無效去向、重複方案和相同對照，失敗後仍能重做',t=>{
  const root=workspace(t),data=alternatives(root)
  data.p.reviews.one.notes.乙[1]=''
  assert.throws(()=>{data.build()},/代價/)
  data.p.reviews.one.notes.乙[1]='較小'
  data.p.options[1].name='甲'
  assert.throws(()=>{data.build()},/名稱重複/)
  data.p.options[1].name='乙'
  data.p.reviews.two.pair=['甲','乙']
  assert.throws(()=>{data.build()},/重複稿/)
  delete data.p.reviews.two.pair
  const file=join(root,'a','spec.json')
  const spec=JSON.parse(readFileSync(file,'utf8'))
  spec.views[0].actions[0].to='other'
  writeFileSync(file,JSON.stringify(spec))
  assert.throws(()=>{data.build()},/去向無效/)
  spec.views[0].actions[0].to='two'
  writeFileSync(file,JSON.stringify(spec))
  assert.equal(data.build().images,3)
})
