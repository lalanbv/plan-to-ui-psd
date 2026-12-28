import {dependency} from '../dependencies.mjs';
import { mkdirSync, mkdtempSync, renameSync, rmSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname,resolve } from 'node:path';
const {GlobalFonts}=dependency('@napi-rs/canvas');
import {inspectFaces,inspectLocks} from './precision.mjs';
import {measure} from './contrast.mjs';
import {project} from './design.mjs';
import { root,sha, read, json, inspect, orders, requireThat } from './model.mjs';
import { loadAssets, screen, wire, savePng } from './render.mjs';
import {prepareNames,writePackage} from '../sm/direct.mjs';
import { exportAtlases } from './export.mjs';
import { writeReview } from './review.mjs';

/// <summary>列出交付文件的指紋，允許檢查交付後是否遺失、增加或被改過。</summary>
function inventory(dir) {
  const files = {};
  for (const item of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!item.isFile() || item.name === '.DS_Store' || item.name === 'report.json') { continue; }
    const path = join(item.parentPath, item.name);
    files[path.slice(dir.length + 1).replaceAll('\\', '/')] = sha(readFileSync(path));
  }
  return files;
}

/// <summary>核對已完成的輸出目錄，不改動檔案或以新版覆蓋手修版。</summary>
export function verify(dir) {
  const report = read(join(dir, 'report.json'));
  const current = inventory(dir);
  for (const name of new Set([...Object.keys(report.files), ...Object.keys(current)])) {
    requireThat(current[name] === report.files[name], '交付檔案已變更 ' + name);
  }
  return { stage: report.stage, files: Object.keys(current).length, verified: true };
}

/// <summary>先在同一磁碟暫存。預覽和交付共用內容指紋，完整通過才發佈新目錄。</summary>
export function run(dir, stage, expected, destination, options={}) {
  const {spec,generated,profile,designHash,typefaces,routes}=project(dir,stage);
  // 沒有共用庫的稿件以隨包授權字型產生預覽、可編輯文字與預製體，避免依賴本機系統字型。
  if(!spec.library&&!typefaces&&spec.fonts.length){
    const path=join(dir,'typography.json');
    const sizes=existsSync(path)?read(path).sizes:{};
    requireThat(GlobalFonts.has('Harbor Sans')||GlobalFonts.registerFromPath(join(root,'../assets/fonts/HarborSans.ttf'),'Harbor Sans'),'隨包字型載入失敗');
    for(const f of spec.fonts){
      Object.assign(f,{family:'Harbor Sans',postscript:'HarborSans',weight:400,size:sizes[f.id]??f.size});
    }
    for(const key of Object.keys(sizes)){requireThat(spec.fonts.some(f=>f.id===key),'未知字型樣式 '+key);}
  }
  const model = inspect(dir, spec);
  const locks=inspectLocks(dir,spec);
  if (stage === 'build') {
    requireThat(!locks?.issues.length,'核定資料已偏移 '+JSON.stringify(locks?.issues.slice(0,5)));
    const open = model.trace.filter((r) => r.kind === 'open');
    requireThat(!open.length, '待釐清項目請先用 preview 預覽，尚有 ' + open.map((r) => r.id).join(', '));
  }
  const { images, hashes } = stage === 'plan' ? { hashes: {} } : loadAssets(dir, spec,generated);
  const out = destination?dirname(destination):join(dir, 'out');
  requireThat(!destination||!existsSync(destination),'交付目錄已存在');
  mkdirSync(out, { recursive: true });
  const tmp = mkdtempSync(join(out, '.partial-'));
  try {
    mkdirSync(join(tmp, 'views'));
    json(join(tmp, 'spec.json'), spec);
    if(locks){json(join(tmp,'locks.json'),locks);}
    if(routes){json(join(tmp,'routes.json'),routes);}
    json(join(tmp, 'trace.json'), model.trace);
    json(join(tmp, 'orders.json'), orders(spec).filter(a=>!generated?.has(a.id)));
    const previews = {},contrast={};
    let layers = 0;
    for (const v of spec.views) {
      const base = join(tmp, 'views', v.id);
      if (stage === 'plan') {
        savePng(base + '.png', wire(v, model));
      } else {
        const doc = screen(v, model, images);
        savePng(base + '.png', doc.imageData);
        contrast[v.id]=measure(doc,v,model.fonts);
      }
      previews[v.id] = sha(readFileSync(base + '.png'));
    }
    if(Object.keys(contrast).length){json(join(tmp,'contrast.json'),contrast);}
    const plan=stage==='plan'?null:prepareNames(dir,spec,profile,typefaces);
    if(plan){
      json(join(tmp,'naming.json'),plan.names);
      const glyphs=inspectFaces(spec,plan);
      json(join(tmp,'glyphs.json'),glyphs);
      if(stage==='build'){
        requireThat(!glyphs.missing.length&&!glyphs.mismatches.length,'交付字型缺字或名稱不符 '+JSON.stringify(glyphs).slice(0,540));
      }
    }
    const digest = sha(JSON.stringify({spec,hashes,previews,designHash,locks,names:plan?.names,policy:plan?.policy}));
    requireThat(!expected || digest === expected, '與指定預覽指紋不同，請重新審稿');
    // 同一預覽重試先核對原案、圖像與命名，成品逐檔相同才可重用。
    const stable=stage==='build'&&options.reuse?join(out,'build-'+digest.slice(0,16)+(options.atlas?'-atlas':'')):null;
    if(stable&&existsSync(stable)){
      const prior=read(join(stable,'report.json'));
      requireThat(prior.digest===digest&&verify(stable).stage==='build','既有交付與預覽不符');
      rmSync(tmp,{recursive:true,force:true});
      return {...prior,dir:stable,review:join(stable,'review.html'),reused:true};
    }
    let atlas;
    if (stage === 'build') {
      layers=writePackage(tmp,spec,model,images,plan,digest,previews);
      if(options.atlas??!designHash){
        mkdirSync(join(tmp, 'slices'));
        mkdirSync(join(tmp, 'atlas'));
        atlas = exportAtlases(tmp, spec, images);
      }
      json(join(tmp, 'text.json'), spec.views.flatMap((v) => v.layers.filter((l) => l.text).map((l) => ({
        view: v.id, locale: v.locale, ...l, style: model.fonts.get(l.font)
      }))));
    }
    writeReview(tmp, spec, stage, digest, atlas,plan?.names);
    const result = {
      stage, digest, nativeChecked:stage==='build'&&plan.policy.nativeChecked, views: spec.views.length, psdLayers: layers, atlasPages: atlas?.pages.length ?? 0,
      covered: model.trace.filter((r) => r.kind === 'ui').length,
      open: model.trace.filter((r) => r.kind === 'open').length, assumptions: spec.assumptions,
      checked: stage === 'build' ? ['references','layout','layerPixels','textRecords','composite',...(atlas?['slicePixels','atlasBounds','atlasRecut']:[])] : ['references','layout'],
      humanReview: '未自動判定策劃完整性、視覺品質、Photoshop 或引擎驗收'
    };
    json(join(tmp, 'report.json'), { ...result, hashes, previews, files: inventory(tmp) });
    verify(tmp);
    const final = destination??stable??join(out, stage + '-' + digest.slice(0, 10) + '-' + tmp.slice(-6));
    renameSync(tmp, final);
    return { ...result, dir: final, review: join(final, 'review.html') };
  } catch (error) {
    rmSync(tmp, { recursive: true, force: true });
    throw error;
  }
}


/// <summary>從已驗證的預覽追到專案，正式建置綁定預覽指紋，重試時沿用未被改動的成品。</summary>
export function deliver(preview,atlas=false){
  const dir=resolve(preview);
  requireThat(verify(dir).stage==='preview','只接受美術預覽目錄');
  const digest=read(join(dir,'report.json')).digest;
  requireThat(/^[a-f0-9]{64}$/.test(digest)&&dirname(dir)===join(dirname(dirname(dir)),'out'),'預覽指紋或路徑不正確');
  return run(dirname(dirname(dir)),'build',digest,undefined,{atlas,reuse:true});
}
