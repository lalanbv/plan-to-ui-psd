import {dependency} from '../dependencies.mjs';
const {createCanvas}=dependency('@napi-rs/canvas');
import {surface} from './render.mjs';

/// <summary>用線性化 sRGB 通道計算相對亮度。對比度為設計稿自檢，不能直接推斷裝置顯示結果。</summary>
function luminance(r,g,b){
  const p=[r,g,b].map(n=>{const v=n/255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;});
  return 0.2126*p[0]+0.7152*p[1]+0.0722*p[2];
}
/// <summary>依繪序查文字下方的真實底色，只抽取實心筆畫。被後續彈窗遮住的底頁仍按原亮度評估。</summary>
export function measure(doc,view,fonts){
  const ctx=createCanvas(doc.width,doc.height).getContext('2d'),scores=[];
  const layers=doc.children.flatMap(g=>g.children);
  for(const [i,l] of layers.entries()){
    if(l.opacity===0){continue;}
    const a=l.imageData;
    if(l.text){
      const role=view.layers[i].font,color=fonts.get(role).color;
      const fg=luminance(...color.slice(1).match(/../g).map(x=>parseInt(x,16)))+.05;
      const values=[],pixels=ctx.getImageData(l.left,l.top,a.width,a.height).data;
      for(let p=0;p<a.data.length;p+=4){
        if(a.data[p+3]<200){continue;}
        const bg=luminance(pixels[p],pixels[p+1],pixels[p+2])+.05;
        values.push(Math.max(fg,bg)/Math.min(fg,bg));
      }
      values.sort((a,b)=>a-b);
      const p05=values[Math.floor(values.length*0.05)]??0;
      scores.push({view:view.id,id:l.name,role,pixels:values.length,p05:Math.floor(p05*100)/100});
    }
    ctx.drawImage(surface(a),l.left,l.top);
  }
  if(scores.length){visibility(doc,layers,scores);}
  return scores;
}

/// <summary>從最上層累加實際像素遮蔽率，按文字筆畫取樣，避免把透明插圖的整個矩形當作遮擋。</summary>
function visibility(doc,layers,scores){
  const transmittance=new Uint8Array(doc.width*doc.height).fill(255);
  const index=new Map(scores.map(s=>[s.id,s]));
  for(let i=layers.length-1;i>=0;i--){
    const layer=layers[i],a=layer.imageData;
    if(layer.opacity===0){continue;}
    const score=index.get(layer.name);
    // 近乎全遮與半透明遮字分列。忽略微弱反光，但保留被整片壓暗的標題。
    let hidden=0,dimmed=0;
    for(let y=0;y<a.height;y++){
      let dest=(layer.top+y)*doc.width+layer.left;
      for(let x=0,p=(y*a.width)*4+3;x<a.width;x++,p+=4,dest++){
        const alpha=a.data[p];
        if(!alpha){continue;}
        if(score&&alpha>=200){
          if(transmittance[dest]<26){hidden++;}
          else if(transmittance[dest]<128){dimmed++;}
        }
        transmittance[dest]=Math.round(transmittance[dest]*(255-alpha)/255);
      }
    }
    if(score){
      score.hidden=hidden;
      if(dimmed){score.dimmed=dimmed;}
    }
  }
}
