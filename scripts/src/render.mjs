import {dependency} from '../dependencies.mjs';
const { createCanvas, GlobalFonts, ImageData }=dependency('@napi-rs/canvas');
const png=dependency('pngjs');
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { requireThat, sha } from './model.mjs';
import { checkLibrary, artRoot } from './library.mjs';

/// <summary>讀出畫布目前的像素。</summary>
export const pixels = (canvas) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
/// <summary>無損編碼供獨立切圖及合成預覽共用。</summary>
export const encode = (data) => png.PNG.sync.write(data);
/// <summary>讀取 PNG 的四通道像素。</summary>
export const decode = (buf) => png.PNG.sync.read(buf);
/// <summary>將單張圖寫入指定路徑。</summary>
export const savePng = (path, data) => writeFileSync(path, encode(data));

/// <summary>明確用直通透明度載入像素，消除不同畫布實作的隱式色彩轉換。</summary>
export function surface(p) {
  const canvas = createCanvas(p.width, p.height);
  const bytes = new Uint8ClampedArray(p.data.buffer, p.data.byteOffset, p.data.length);
  canvas.getContext('2d').putImageData(new ImageData(bytes, p.width, p.height), 0, 0);
  return canvas;
}

/// <summary>核對來源圖尺寸與透明通道。縮放策略必須由美術規格明示。</summary>
export function loadAssets(dir, spec, generated=new Map()) {
  if(spec.library){checkLibrary(dir,spec,true);}
  const folder=artRoot(dir,spec);
  const images = new Map();
  const hashes = {};
  for (const a of spec.assets) {
    const buf = generated.get(a.id)??readFileSync(join(folder, a.id + '.png'));
    hashes[a.id] = sha(buf);
    // 在解碼前從 PNG 的 IHDR 讀取寬高，避免誤用極大原稿。
    requireThat(buf.length >= 24 && buf.readUInt32BE(16) * buf.readUInt32BE(20) <= 33554432,
      a.id + ' 請使用有效的 PNG 且單圖不超過 33554432 像素');
    const p = decode(buf);
    const [w, h] = a.size;
    if (p.width !== w || p.height !== h) {
      requireThat(a.fit === 'cover' || a.fit === 'contain', a.id + ' 尺寸應為 ' + w + ' × ' + h);
      const scale = (a.fit === 'cover' ? Math.max : Math.min)(w / p.width, h / p.height);
      const canvas = createCanvas(w, h);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      const dw = Math.max(1, Math.round(p.width * scale));
      const dh = Math.max(1, Math.round(p.height * scale));
      ctx.drawImage(surface(p), Math.floor((w - dw) / 2), Math.floor((h - dh) / 2), dw, dh);
      images.set(a.id, pixels(canvas));
    } else {
      images.set(a.id, p);
    }
    const { data } = images.get(a.id);
    let min = 255;
    let max = 0;
    for (let i = 3; i < data.length; i += 4) {
      min = Math.min(min, data[i]);
      max = Math.max(max, data[i]);
    }
    requireThat(max > 0, a.id + ' 全透明空圖');
    requireThat(a.alpha !== 'transparent' || min === 0, a.id + ' 缺少完全透明像素');
    requireThat(a.alpha !== 'opaque' || min === 255, a.id + ' 應為不透明圖');
  }
  return { images, hashes };
}

/// <summary>固定九宮格四角，四條邊單軸伸縮，中心雙軸伸縮。</summary>
export function resize(source, w, h, border) {
  if (source.width === w && source.height === h) { return source; }
  const [l, t, r, b] = border ?? [0, 0, 0, 0];
  const xs = [0, l, source.width - r, source.width];
  const ys = [0, t, source.height - b, source.height];
  const dx = [0, l, w - r, w];
  const dy = [0, t, h - b, h];
  const src = surface(source);
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 3; i++) {
      const sw = xs[i + 1] - xs[i];
      const sh = ys[j + 1] - ys[j];
      if (sw && sh) {
        ctx.drawImage(src, xs[i], ys[j], sw, sh, dx[i], dy[j], dx[i + 1] - dx[i], dy[j + 1] - dy[j]);
      }
    }
  }
  return pixels(canvas);
}

/// <summary>按字形外框計算基線，點文字和點陣快取共用錨點。超出預留區直接報錯。</summary>
function typeLayer(layer, font) {
  const [x, y, w, h] = layer.rect;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  requireThat(GlobalFonts.has(font.family), layer.id + ' 本機未安裝字族 ' + font.family);
  ctx.font = (font.weight ?? 400) + ' ' + font.size + 'px "' + font.family + '"';
  ctx.fillStyle = font.color;
  const lines = layer.text.split('\n');
  const leading = font.leading ?? Math.round(font.size * 1.3);
  const anchor = { left: 0, center: w / 2, right: w }[font.align];
  const metrics = lines.map((s) => ctx.measureText(s));
  const top = Math.max(...metrics.map((m, i) => m.actualBoundingBoxAscent - i * leading));
  const bottom = Math.max(...metrics.map((m, i) => m.actualBoundingBoxDescent + i * leading));
  const baseline = Math.round((h + top - bottom) / 2);
  requireThat(top + bottom <= h, layer.id + ' 文字高度溢出');
  let minX = -Infinity;
  let maxX = Infinity;
  for (const m of metrics) {
    const advance = anchor * m.width / w;
    minX = Math.max(minX, advance + m.actualBoundingBoxLeft);
    maxX = Math.min(maxX, w + advance - m.actualBoundingBoxRight);
    requireThat(m.width <= w + 0.01 && minX <= maxX, layer.id + ' 文字寬度溢出');
  }
  const left = Math.max(minX, Math.min(maxX, anchor));
  for (const [i, line] of lines.entries()) {
    ctx.fillText(line, left - anchor * metrics[i].width / w, baseline + i * leading);
  }
  const [r, g, b] = font.color.slice(1).match(/../g).map((hex) => parseInt(hex, 16));
  return {
    imageData: pixels(canvas),
    text: {
      text: layer.text, transform: [1, 0, 0, 1, x + left, y + baseline],
      paragraphStyle: { justification: font.align },
      style: { font: { name: font.postscript }, fontSize: font.size, autoLeading: false, leading, fillColor: { r, g, b } }
    }
  };
}

/// <summary>按照規格由下至上還原群組和葉節點。文字不會進圖集。</summary>
export function screen(view, model, images) {
  const children = [];
  for (const layer of view.layers) {
    if (children.at(-1)?.name !== layer.group) {
      children.push({ name: layer.group, children: [] });
    }
    const [left, top, w, h] = layer.rect;
    const node = layer.asset
      ? { imageData: resize(images.get(layer.asset), w, h, model.assets.get(layer.asset).border) }
      : typeLayer(layer, model.fonts.get(layer.font));
    // PSD 沒有零寬點陣圖。空量表保留可還原的整幅填充圖，用零不透明度表達空值。
    if(view.controls?.some(c=>c.type==='slider'&&c.value===0&&c.fill===layer.id)){node.opacity=0;}
    children.at(-1).children.push({ name: layer.id, left, top, ...node });
  }
  const [width, height] = view.size;
  return { width, height, children, imageData: composite(width, height, children) };
}

/// <summary>按畫面順序合成已分層的像素，供預覽及讀回比對。</summary>
export function composite(w, h, children) {
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  for (const node of children) {
    for (const layer of node.children ?? [node]) {
      if(layer.opacity!==0){ctx.drawImage(surface(layer.imageData), layer.left, layer.top);}
    }
  }
  return pixels(canvas);
}

/// <summary>缺少美術資產時只展示佔位區、層號與尺寸關係，保留真實文案。</summary>
export function wire(view, model) {
  const canvas = createCanvas(...view.size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#101c2c';
  ctx.fillRect(0, 0, ...view.size);
  for (const [i, layer] of view.layers.entries()) {
    const [x, y, w, h] = layer.rect;
    if(view.controls?.some(c=>c.type==='slider'&&c.value===0&&c.fill===layer.id)){continue;}
    if (layer.asset) {
      // 多層彈窗須在審線框時就看得出遮擋與閱讀次序，不能讓底頁文字穿過彈窗。
      const mode=model.assets.get(layer.asset)?.wire;
      ctx.fillStyle = mode==='panel'?'#193449':mode==='mask'?'rgba(4,12,21,0.72)':'rgba(78,141,162,0.18)';
      ctx.strokeStyle = '#6eb4bf';
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      if (w > 44 && h > 30) {
        ctx.fillStyle = '#a3cbd8';
        ctx.font = '12px sans-serif';
        ctx.fillText(String(i + 1) + ' ' + layer.id, x + 5, y + 16, w - 10);
      }
    } else {
      const font = model.fonts.get(layer.font);
      ctx.drawImage(surface(typeLayer(layer, { ...font, color: '#ffffff' }).imageData), x, y);
    }
  }
  return pixels(canvas);
}
