import {dependency} from '../dependencies.mjs';
const psd=dependency('ag-psd');
const { createCanvas }=dependency('@napi-rs/canvas');
import { join } from 'node:path';
import { writeFileSync, readFileSync } from 'node:fs';
import { requireThat, json, sha } from './model.mjs';
import { composite, savePng, decode } from './render.mjs';

psd.initializeCanvas(createCanvas);

/// <summary>將規格名稱映射到正整數圖層編號。共用資產仍依實例命名，重排不會改變既有編號。</summary>
function stamp(nodes, ids = new Set()) {
  for (const node of nodes) {
    const key = (node.children ? 'group/' : 'layer/') + node.name;
    const id = node.id ?? ((parseInt(sha(key).slice(0,8),16) & 0x7fffffff) || 1);
    requireThat(id > 0 && !ids.has(id), '圖層識別碼衝突 ' + key);
    ids.add(id);
    node.id = id;
    if (node.children) { stamp(node.children, ids); }
  }
}

/// <summary>驗證直通像素或 PSD 合成快取。後者先乘透明度再比較，容許白底轉換造成的單級取整。</summary>
function equalPixels(a, b, label, flattened = false) {
  requireThat(a?.width === b.width && a?.height === b.height, label + ' 尺寸不同');
  const x = a.data;
  const y = b.data;
  if (!flattened) {
    requireThat(Buffer.from(x.buffer, x.byteOffset, x.byteLength).equals(Buffer.from(y.buffer, y.byteOffset, y.byteLength)), label + ' 圖層像素不同');
    return;
  }
  for (let i = 0; i < x.length; i += 4) {
    const alpha = x[i + 3];
    const diff = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i+1] - y[i+1]), Math.abs(x[i+2] - y[i+2]));
    if (alpha !== y[i + 3] || diff * alpha > 255) {
      throw new Error(label + ' 合成快取不同，像素 ' + (i / 4));
    }
  }
}

/// <summary>遞迴檢查檔案中的群組順序、圖層名、位置、文字記錄和像素。</summary>
function compareLayers(actual, expected, path) {
  requireThat(actual?.length === expected.length, path + ' 圖層數不符');
  let count = 0;
  for (const [i, e] of expected.entries()) {
    const a = actual[i];
    const label = path + '/' + e.name;
    requireThat(a.id === e.id, label + ' 識別碼不符');
    requireThat(a.name === e.name && !a.hidden, label + ' 圖層名稱或可見性不符');
    if (e.children) {
      count += compareLayers(a.children, e.children, label);
    } else {
      requireThat((a.opacity??1)===(e.opacity??1),label+' 圖層不透明度不符');
      requireThat(a.left === e.left && a.top === e.top, label + ' 位置不符');
      requireThat(a.text?.text === e.text?.text, label + ' 文字內容不符');
      if (e.text) {
        requireThat(a.text.style.font.name === e.text.style.font.name && a.text.style.fontSize === e.text.style.fontSize, label + ' 字型不符');
        const got=a.text.style,want=e.text.style;
        requireThat(a.text.paragraphStyle.justification===e.text.paragraphStyle.justification&&
          a.text.transform.length===6&&a.text.transform.every((n,j)=>Math.abs(n-e.text.transform[j])<0.001),label+' 對齊或基線不符');
        requireThat(got.leading===want.leading&&['r','g','b'].every(k=>Math.abs(got.fillColor[k]-want.fillColor[k])<0.01),label+' 行距或字色不符');
      }
      equalPixels(a.imageData, e.imageData, label);
      count++;
    }
  }
  return count;
}

/// <summary>實際重開已寫出的 PSD，避免只驗證記憶體裡的規格。</summary>
export function exportPsd(path, doc, screen) {
  stamp(doc.children);
  writeFileSync(path, psd.writePsdBuffer(doc));
  const opened = psd.readPsd(readFileSync(path), { useImageData: true });
  const count = compareLayers(opened.children, doc.children, path);
  equalPixels(opened.imageData, doc.imageData, path, true);
  if (screen) {
    equalPixels(composite(opened.width, opened.height, opened.children), doc.imageData, path);
  }
  return count;
}

const pad = 2;
/// <summary>將圖集尺寸向上取至二的次方。</summary>
const power = (length) => 2 ** Math.ceil(Math.log2(length));

/// <summary>固定排序後逐列裝箱，列滿換行，頁滿換頁。每側兩像素含一像素邊緣擴展。</summary>
function pack(assets, limit) {
  const pages = [];
  let x = 0;
  let y = 0;
  let row = 0;
  for (const a of assets.sort((a, b) => b.size[1] - a.size[1] || b.size[0] - a.size[0] || (a.id < b.id ? -1 : 1))) {
    const w = a.size[0] + pad * 2;
    const h = a.size[1] + pad * 2;
    if (x + w > limit) { x = 0; y += row; row = 0; }
    if (!pages.length || y + h > limit) {
      pages.push({ width: 0, height: 0, frames: [] });
      x = y = row = 0;
    }
    const page = pages.at(-1);
    page.frames.push({ id: a.id, rect: [x + pad, y + pad, ...a.size], border: a.border ?? [0, 0, 0, 0] });
    x += w;
    row = Math.max(row, h);
    page.width = Math.max(page.width, power(x));
    page.height = Math.max(page.height, power(y + row));
  }
  return pages;
}

/// <summary>以邊緣最近的原始像素向外複製一圈，內框仍是未裁切的原圖。</summary>
function extend(image) {
  const { width: w, height: h, data } = image;
  const out = Buffer.alloc((w + 2) * (h + 2) * 4);
  for (let y = -1; y <= h; y++) {
    const row = Math.min(h - 1, Math.max(0, y)) * w;
    for (let x = -1; x <= w; x++) {
      const i = (row + Math.min(w - 1, Math.max(0, x))) * 4;
      const j = ((y + 1) * (w + 2) + x + 1) * 4;
      out.set(data.subarray(i, i + 4), j);
    }
  }
  return { width: w + 2, height: h + 2, data: out };
}

/// <summary>從磁碟上的圖集與索引反切，檢查頁內邊距、重疊和逐行像素。</summary>
function verifyPage(dir, info, images) {
  const png = decode(readFileSync(join(dir, info.file + '.png')));
  requireThat(png.width === info.width && png.height === info.height, info.file + ' 圖集尺寸不符');
  const occupied = new Uint8Array(png.width * png.height);
  for (const { id, rect: [x, y, w, h] } of info.frames) {
    const src = images.get(id);
    requireThat(w === src.width && h === src.height && x >= pad && y >= pad &&
      x + w + pad <= png.width && y + h + pad <= png.height, id + ' 圖集座標錯誤');
    for (let j = -pad; j < h + pad; j++) {
      const offset = (y + j) * png.width + x;
      for (let i = -pad; i < w + pad; i++) {
        if (occupied[offset + i]++) { throw new Error(id + ' 圖集相交'); }
      }
      if (j >= 0 && j < h) {
        const bytes = png.data.subarray(offset * 4, (offset + w) * 4);
        requireThat(bytes.equals(Buffer.from(src.data.buffer, src.data.byteOffset + j * w * 4, w * 4)), id + ' 反切像素不符');
      }
    }
  }
}

/// <summary>分包產生透明 PNG 圖集與座標表，圖層保留在唯一的畫面稿中，背景等獨立資源只出切圖。</summary>
export function exportAtlases(dir, spec, images) {
  const packs = new Map();
  const manifest = { origin: 'top-left', borderOrder: 'left,top,right,bottom', padding: pad, extrude: 1, rotate: false, loose: [], pages: [] };
  for (const a of spec.assets) {
    const path = join(dir, 'slices', a.id + '.png');
    savePng(path, images.get(a.id));
    equalPixels(decode(readFileSync(path)), images.get(a.id), a.id);
    if (!a.pack) { manifest.loose.push(a.id); continue; }
    if (!packs.has(a.pack)) { packs.set(a.pack, []); }
    packs.get(a.pack).push(a);
  }
  for (const [name, items] of packs) {
    const pages = pack(items, spec.maxAtlas);
    for (const [i, page] of pages.entries()) {
      const file = 'atlas/' + name + '-' + (i + 1);
      const { width, height, frames } = page;
      const data = Buffer.alloc(width * height * 4);
      for (const { id, rect: [x, y] } of frames) {
        const imageData = extend(images.get(id));
        const left = x - 1;
        const top = y - 1;
        const stride = imageData.width * 4;
        for (let j = 0; j < imageData.height; j++) {
          imageData.data.copy(data, ((top + j) * width + left) * 4, j * stride, (j + 1) * stride);
        }
      }
      const imageData = { width, height, data };
      savePng(join(dir, file + '.png'), imageData);
      manifest.pages.push({ file, ...page });
    }
  }
  const indexPath = join(dir, 'atlas.json');
  json(indexPath, manifest);
  const recorded = JSON.parse(readFileSync(indexPath, 'utf8'));
  for (const page of recorded.pages) { verifyPage(dir, page, images); }
  const ids = [...recorded.loose, ...recorded.pages.flatMap((page) => page.frames.map((f) => f.id))];
  requireThat(new Set(ids).size === images.size && ids.length === images.size, '圖集資源遺失或重複');
  return manifest;
}
