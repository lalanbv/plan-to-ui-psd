import {readFileSync,existsSync,realpathSync,mkdtempSync,renameSync,rmSync} from 'node:fs';
import {join,resolve,dirname,sep} from 'node:path';
import {read,json,sha,requireThat as ok} from './model.mjs';
import {verify} from './cli.mjs';
import {decode,savePng} from './render.mjs';

/// <summary>比較可見的預乘色彩及透明度。完全透明的隱藏色不會誤報，文字框仍完整計入並另列。</summary>
export function difference(src,ref,v,tolerance){
  const [width,height]=v.size,count=width*height;
  const mask=new Uint8Array(count),data=Buffer.alloc(count*4),delta=new Uint8Array(count);
  for(const l of v.layers){
    if(!l.font){continue;}
    const [x,y,w,h]=l.rect;
    for(let row=y;row<y+h;row++){mask.fill(1,row*width+x,row*width+x+w);}
  }
  let changed=0,nonText=0,max=0,sum=0;
  let left=width,top=height,right=-1,bottom=-1;
  for(let i=0;i<count;i++){
    const p=i*4,a=src.data[p+3],b=ref.data[p+3];
    let n=Math.abs(a-b);
    for(let k=0;k<3;k++){
      n=Math.max(n,Math.round(Math.abs(src.data[p+k]*a-ref.data[p+k]*b)/255));
    }
    sum+=n;max=Math.max(max,n);
    if(n<=tolerance){continue;}
    delta[i]=1;
    const x=i%width,y=Math.floor(i/width);
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
    changed++;nonText+=1-mask[i];
    data[p]=mask[i]?36:255;data[p+1]=mask[i]?205:68;data[p+2]=mask[i]?255:108;data[p+3]=255;
  }
  // 同一像素可能位於多個圖層框。各框只用來定位，不重複計入全畫面統計。
  const regions=[];
  for(const layer of v.layers){
    const [x,y,w,h]=layer.rect;
    if(w*h===count){continue;}
    let hits=0;
    for(let row=y;row<y+h;row++){
      for(let i=row*width+x,end=i+w;i<end;i++){hits+=delta[i];}
    }
    if(hits){regions.push({id:layer.id,rect:layer.rect,changed:hits,ratio:hits/(w*h)});}
  }
  regions.sort((a,b)=>b.ratio-a.ratio);
  return {heatmap:{width,height,data},stats:{view:v.id,size:v.size,pixels:count,changed,nonText,ratio:changed/count,
    max,meanMax:sum/count,bounds:changed?[left,top,right-left+1,bottom-top+1]:null,regions}};
}

/// <summary>僅比較同尺寸原稿。Unity 模式必須與已驗證的 PSD 和畫面報告逐一匹配，普通參考圖只作外觀比對。</summary>
export function compareScreens(folder,mode,reference,out,tolerance=0){
  const {stage}=verify(folder);
  ok(stage==='preview'||stage==='build','請指定預覽或建置目錄');
  ok(mode==='--reference'||mode==='--unity'&&stage==='build','參考圖請用 --reference，Unity 驗收需指定建置與 --unity');
  ok(Number.isInteger(tolerance)&&tolerance>=0&&tolerance<=254,'色差容許值為 0 至 254 的整數');
  const target=resolve(out),parent=realpathSync(dirname(target));
  for(const source of [folder,reference]){
    const dir=realpathSync(source);
    ok(parent!==dir&&!parent.startsWith(dir+sep),'比較輸出請放在來源之外');
  }
  ok(!existsSync(target),'請指定新的比較目錄');
  const spec=read(join(folder,'spec.json')),report=read(join(folder,'report.json'));
  const unity=mode==='--unity',views=[];
  const proof=unity?read(join(reference,'verified.json')):null;
  const m=unity?read(join(folder,'UGUI/manifest.json')):null;
  if(unity){ok(proof.reopened&&proof.reports.length===spec.views.length,'Unity 未重開驗證或頁數不符');}
  const tmp=mkdtempSync(join(parent,'.compare-'));
  try{
    for(const v of spec.views){
      const file=v.id+'.png',src=readFileSync(join(folder,'views',file));
      const other=readFileSync(join(reference,unity?'Evidence':'',file));
      const hash=sha(other);
      ok(sha(src)===report.previews[v.id],v.id+' 預覽指紋不符');
      if(unity){
        const p=proof.reports.find(r=>r.id===v.id);
        ok(p&&p.screenshot===hash&&p.psd===m.views.find(x=>x.id===v.id)?.hash&&!p.errors.length&&!p.warnings.length,v.id+' Unity 版本或截圖不符');
      }
      for(const bytes of [src,other]){
        ok(bytes.length>=24&&bytes.readUInt32BE(16)===v.size[0]&&bytes.readUInt32BE(20)===v.size[1],v.id+' 參考尺寸不符');
      }
      const {stats,heatmap}=difference(decode(src),decode(other),v,tolerance);
      savePng(join(tmp,file),heatmap);
      views.push({...stats,source:sha(src),reference:hash});
    }
    const result={mode,tolerance,digest:report.digest,views};
    json(join(tmp,'comparison.json'),result);
    renameSync(tmp,target);
    return {dir:target,mode,tolerance,views:views.map(({view,changed,nonText,ratio})=>({view,changed,nonText,ratio}))};
  }finally{rmSync(tmp,{force:true,recursive:true});}
}
