import {existsSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {dependency} from '../dependencies.mjs';
import {requireThat as ok,sha,json} from './model.mjs';

const {PNG}=dependency('pngjs');

/// <summary>按實際像素等分透明圖表。分界取絕對位置，餘數不會遺失或讓相鄰圖格重疊。</summary>
export function splitSheet(input,out,columns,ids){
  ok(Number.isSafeInteger(columns)&&columns>0&&ids.length>0&&ids.length%columns===0,'圖表必須填滿整行');
  ok(new Set(ids).size===ids.length&&ids.every(id=>/^[a-z][a-z0-9_-]{0,47}$/.test(id)&&!id.startsWith('shape_')),'素材編號無效或重複');
  ok(!existsSync(out),'分件目錄已存在');
  const bytes=readFileSync(input);
  ok(bytes.length>=24&&bytes.readUInt32BE(16)*bytes.readUInt32BE(20)<=33554432,'PNG 尺寸超限');
  const source=PNG.sync.read(bytes),rows=ids.length/columns;
  const result={source:sha(bytes),size:[source.width,source.height],columns,rows,tiles:[]};
  // 僅接受有透明隔離帶的工單。低於 8/255 的殘留噪點原樣保留，報告列出邊界峰值。
  mkdirSync(out);
  try{
    for(const [i,id] of ids.entries()){
      const col=i%columns,row=Math.floor(i/columns);
      const x=Math.round(col*source.width/columns),y=Math.round(row*source.height/rows);
      const w=Math.round((col+1)*source.width/columns)-x,h=Math.round((row+1)*source.height/rows)-y;
      ok(w>2&&h>2,id+' 格子太小');
      const tile=new PNG({width:w,height:h});
      PNG.bitblt(source,tile,x,y,w,h,0,0);
      let edge=0,peak=0;
      for(let j=0;j<h;j++){
        for(let k=0;k<w;k++){
          const a=tile.data[4*(j*w+k)+3];
          peak=Math.max(peak,a);
          if(j===0||k===0||j===h-1||k===w-1){edge=Math.max(edge,a);}
        }
      }
      ok(peak>=8,id+' 圖格為空');
      ok(edge<8,id+' 邊界不透明，請檢查格線或重新生成留白');
      const data=PNG.sync.write(tile);
      writeFileSync(join(out,id+'.png'),data);
      result.tiles.push({id,rect:[x,y,w,h],edge,sha256:sha(data)});
    }
    json(join(out,'sheet.json'),result);
    return result;
  }catch(error){
    rmSync(out,{recursive:true,force:true});
    throw error;
  }
}
