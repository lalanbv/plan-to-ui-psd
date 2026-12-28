import {join} from 'node:path';
import {readFileSync,existsSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {dependency} from '../dependencies.mjs';
import {read,requireThat as ok} from './model.mjs';

/// <summary>在字型被複製前核對實際字型名稱與 Unicode 對應。禁止本機的系統後備字型冒充交付字型。</summary>
export function inspectFaces(spec,plan){
  const fonts=new Map(spec.fonts.map(f=>[f.id,f.postscript]));
  const faces=new Map(),missing=[],mismatches=[];
  for(const face of plan.policy.faces){
    const file=face.postscript+'.ttf';
    const type=dependency('fontkit').create(readFileSync(join(plan.paths.get(file),file)));
    ok(typeof type.hasGlyphForCodePoint==='function',file+' 需要單一靜態字型');
    if(type.postscriptName!==face.postscript){mismatches.push({file,actual:type.postscriptName});}
    faces.set(face.postscript,type);
  }
  let checked=0;
  for(const view of spec.views){
    for(const layer of view.layers){
      if(!layer.text){continue;}
      const name=fonts.get(layer.font),face=faces.get(name);
      ok(face,view.id+'/'+layer.id+' 找不到交付字型 '+name);
      const absent=new Set();
      for(const char of layer.text){
        // 換行、方向控制及變體選擇符不單獨顯示。字形組合效果仍需實際審稿。
        if(/[\p{Cf}\p{Cc}\p{Variation_Selector}]/u.test(char)){continue;}
        checked++;
        if(!face.hasGlyphForCodePoint(char.codePointAt(0))){absent.add(char);}
      }
      if(absent.size){missing.push({view:view.id,id:layer.id,font:name,chars:[...absent].join('')});}
    }
  }
  return {checked,missing,mismatches};
}

/// <summary>只讀外部核定的欄位。用值與型別一同比對，避免 0、false 和不存在被視為相同。</summary>
export function inspectLocks(dir,spec){
  const path=join(dir,'locks.json');
  if(!existsSync(path)){return;}
  const locks=read(path),issues=[];
  ok(Array.isArray(locks)&&locks.length,'locks.json 需為非空陣列');
  let checks=0;
  for(const item of locks){
    ok(item&&typeof item.view==='string'&&typeof item.id==='string','鎖定項目缺少 view 或 id');
    const {view,id,...fields}=item;
    const v=spec.views.find(x=>x.id===view);
    const l=v?.layers.find(x=>x.id===id);
    ok(Object.keys(fields).length,view+'/'+id+' 沒有鎖定欄位');
    const c=v?.controls?.find(x=>x.background===id);
    const a=v?.actions.filter(x=>x.from===id);
    const values={rect:l?.rect,text:l?.text,group:l?.group,binding:l?.binding,font:l?.font,
      size:v?.size,value:c?.value,enabled:c?.type==='button'?c.enabled!==false:undefined,
      to:a?.length===1?a[0].to:undefined};
    for(const [key,expected] of Object.entries(fields)){
      ok(Object.hasOwn(values,key),view+'/'+id+' 未知鎖定欄位 '+key);
      checks++;
      if(!l||!isDeepStrictEqual(values[key],expected)){
        issues.push({view,id,key,expected,actual:l?values[key]??null:null});
      }
    }
  }
  return {locks,checks,issues};
}
