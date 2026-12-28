import {dependency} from '../dependencies.mjs';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, statSync, existsSync } from 'node:fs';
import { resolve, relative, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const Ajv=dependency('ajv');
import { schema } from './schema.mjs';
import { checkLibrary } from './library.mjs';

export const root = fileURLToPath(new URL('../', import.meta.url));
/// <summary>計算檔案或規格的內容指紋。</summary>
export const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
/// <summary>用便於檢閱的縮排格式寫入結構化檔案。</summary>
export const json = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
/// <summary>讀取本機規格或檢查報告。</summary>
export const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const validate = new Ajv({ allErrors: true }).compile(schema);

/// <summary>檢查錯誤帶上需求或資產位置，由入口統一回報。</summary>
export function requireThat(ok, message) {
  if (!ok) { throw new Error(message); }
}

/// <summary>把文字來源的標題轉為逐段盤點起點。其他格式保留來源編號供對照頁面與工作表。</summary>
function checklist(dir, sources) {
  const lines = [
    '# 原案盤點與人工複核',
    '',
    '自動列出的標題只作定位。請依實際內容補入小節、附圖、工作表及例外，紀錄每段的去向。',
    '',
    '| 來源 | 範圍 | 需求編號 | 介面、排除或待釐清 | 依據與原因 |',
    '|---|---|---|---|---|'
  ];
  for (const source of sources) {
    const sections = [];
    if (/\.(md|txt)$/i.test(source.file)) {
      const rows = readFileSync(resolve(dir, source.file), 'utf8').split(/\r?\n/);
      for (const [i, row] of rows.entries()) {
        const match = row.match(/^#{1,6}\s+(.+)$/);
        if (match) {
          const heading = match[1].replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('|', '&#124;');
          sections.push('L' + (i + 1) + ' ' + heading);
        }
      }
    }
    if (!sections.length) { sections.push('按實際區段補列'); }
    for (const section of sections) {
      lines.push('| ' + source.id + ' | ' + section + ' | | 待盤點 | |');
    }
  }
  lines.push('', '## 狀態與路徑', '',
    '| 條款 | 條件 | 視圖與資料極值 | 操作 | 結果與返回 |',
    '|---|---|---|---|---|', '', '## 美術來源和補畫', '',
    '| 資產 | 原件或參考 | 版本和實際提示 | 重建及限制 |',
    '|---|---|---|---|', '', '## 驗收證據', '',
    '| 預覽指紋 | 視圖或條款 | 條件與預期 | 實際與結論 | 複核人或證據 |',
    '|---|---|---|---|---|', '');
  return lines.join('\n');
}

/// <summary>保存原案的檔案指紋和相對位置，不傳送、不改寫原始文件。</summary>
export function init(dir, files, design=false) {
  requireThat(!existsSync(dir), '目錄已存在，請另取新名稱以保留舊版本');
  const sources = files.map((file, index) => {
    requireThat(statSync(file).isFile(), '請逐一傳入檔案，目錄不可直接當來源');
    return { id: 's' + (index + 1), file: relative(dir, resolve(file)), sha256: sha(readFileSync(file)) };
  });
  mkdirSync(join(dir, 'art'), { recursive: true });
  writeFileSync(join(dir, 'coverage.md'), checklist(dir, sources));
  if(design){
    json(join(dir,'design.json'),{title:'',projectId:'',direction:'',size:[],assumptions:[],sources,
      requirements:[],paints:{},fonts:{},images:{},parts:{},views:[]});
    return;
  }
  json(join(dir, 'ui.json'), {
    $schema: relative(dir, join(root, 'ui.schema.json')), version: 1,
    title: '', direction: '', maxAtlas: 2048, assumptions: [], sources,
    requirements: [], fonts: [], assets: [], views: []
  });
}

/// <summary>建立唯一索引，避免重複名稱造成層、切片或需求被覆寫。</summary>
function index(items, label) {
  const map = new Map();
  for (const item of items) {
    requireThat(!map.has(item.id), label + ' 重複識別碼 ' + item.id);
    map.set(item.id, item);
  }
  return map;
}

/// <summary>逐檔列出指紋差異，讓代理先重讀改動再更新登記。</summary>
export function status(dir, spec) {
  return spec.sources.map(({ id, file, sha256 }) => {
    const path = resolve(dir, file);
    const current = existsSync(path) ? sha(readFileSync(path)) : null;
    return { id, file, current, changed: current !== sha256 };
  });
}

/// <summary>驗證來源、需求、畫面、圖層與操作的雙向關聯，產生可追查的覆蓋表。</summary>
export function inspect(dir, spec) {
  if (!validate(spec)) {
    throw new Error(validate.errors.map((e) => e.instancePath + ' ' + e.message).join('\n'));
  }
  const sources = index(spec.sources, '來源');
  const views = index(spec.views, '畫面');
  const reqs = index(spec.requirements, '需求');
  const assets = index(spec.assets, '素材');
  const fonts = index(spec.fonts, '字體');
  const used = new Set();
  const examined = new Set();
  const trace = new Map();
  for (const item of status(dir, spec)) {
    requireThat(!item.changed, item.id + ' 來源遺失或已變更，請重讀並核對需求 ' + JSON.stringify(item));
  }
  for (const r of spec.requirements) {
    requireThat(sources.has(r.source), r.id + ' 未登記來源');
    examined.add(r.source);
    const file = sources.get(r.source).file;
    if (r.quote && /\.(md|txt|csv|tsv|json|ya?ml)$/i.test(file)) {
      requireThat(readFileSync(resolve(dir, file), 'utf8').includes(r.quote), r.id + ' 引文與來源不符');
    }
    if (r.kind === 'ui') {
      requireThat(r.views, r.id + ' 未列應覆蓋畫面');
      for (const v of r.views) { requireThat(views.has(v), r.id + ' 未知畫面 ' + v); }
    } else {
      requireThat(r.reason && !r.views, r.id + ' 待釐清或排除項須給出原因且不宣稱覆蓋');
    }
    trace.set(r.id, { ...r, layers: [] });
  }
  for (const a of spec.assets) {
    const [w, h] = a.size;
    requireThat(w * h <= 33554432, a.id + ' 單張素材超過像素上限');
    requireThat(!a.pack || Math.max(w, h) + 4 <= spec.maxAtlas, a.id + ' 超過圖集上限，請分包或獨立輸出');
    for (const ref of a.refs ?? []) {
      requireThat(sources.has(ref), a.id + ' 未登記參考來源 ' + ref);
      examined.add(ref);
    }
    if (a.border) {
      const [l, t, r, b] = a.border;
      requireThat(l + r < w && t + b < h, a.id + ' 九宮格沒有中心區');
    }
  }
  for (const id of sources.keys()) {
    requireThat(examined.has(id), id + ' 未引用來源，請核對需求、排除原因或美術參考');
  }
  for (const view of spec.views) {
    const [width, height] = view.size;
    requireThat(width * height <= 33554432, view.id + ' 單畫面超過像素上限');
    const layers = index(view.layers, view.id);
    const groups = new Set();
    let previous;
    for (const l of view.layers) {
      const key = view.id + '/' + l.id;
      requireThat(!/[\/\x00-\x1f]/.test(l.group) && l.group.length <= 100, key + ' 分組名不合法');
      if (l.group !== previous) {
        requireThat(!groups.has(l.group), key + ' 同組圖層須相鄰，避免合併後改變遮蓋順序');
        previous = l.group;
        groups.add(previous);
      }
      const [x, y, w, h] = l.rect;
      requireThat(w && h && x + w <= width && y + h <= height, key + ' 圖層尺寸無效或越界');
      for (const id of l.req) {
        const r = reqs.get(id);
        requireThat(r?.kind === 'ui' && r.views.includes(view.id), key + ' 無對應需求 ' + id);
        trace.get(id).layers.push({ view: view.id, group: l.group, layer: l.id });
      }
      if (l.asset) {
        requireThat(!l.text && !l.font && assets.has(l.asset), key + ' 素材未定義或同時含文字');
        const a = assets.get(l.asset);
        if (a.border) {
          const [left, top, right, bottom] = a.border;
          requireThat(left + right < w && top + bottom < h, key + ' 九宮格目標過小');
        } else {
          requireThat(Math.abs(w * a.size[1] - h * a.size[0]) <= Math.max(...a.size), key + ' 素材比例不符，請改尺寸或拆出九宮格');
        }
        used.add(l.asset);
      } else {
        requireThat(l.text && fonts.has(l.font) && !l.text.includes('\r'), key + ' 缺素材或文字樣式，換行請用 LF');
      }
    }
    for (const action of view.actions) {
      requireThat(layers.has(action.from), view.id + ' 操作起點不存在 ' + action.from);
      requireThat(views.has(action.to) || /^@\S+$/.test(action.to), view.id + ' 操作目標不存在 ' + action.to);
    }
    // PSD2UIForSM 以父組和直接子層判定組件及槽位，拒絕跨組綁定和重複父組。
    const claimed = new Set();
    for (const c of view.controls ?? []) {
      const key = view.id + '/' + c.group;
      const bg = layers.get(c.background);
      requireThat(!claimed.has(c.group) && bg?.asset && bg.group === c.group, key + ' 控件重複或缺本組底圖');
      claimed.add(c.group);
      const actions = view.actions.filter((a) => layers.get(a.from).group === c.group);
      if (c.type === 'button') {
        requireThat(!c.fill && c.value === undefined && ((c.enabled !== false) === Boolean(actions.length)),
          key + ' 按鈕狀態或操作矛盾');
      } else {
        const bar = layers.get(c.fill);
        requireThat(!actions.length && c.enabled === undefined && bar?.asset && bar.group === c.group &&
          bar !== bg && c.value !== undefined, key + ' 唯讀進度條綁定無效');
        const [x,y,w,h] = bg.rect;
        const [bx,by,bw,bh] = bar.rect;
        requireThat(x === bx && y === by && h === bh && (c.value===0?bw===w:Math.abs(bw - w * c.value) <= 0.5),
          key + ' 水平進度條的填充與數值不符');
      }
    }
  }
  for (const r of trace.values()) {
    for (const v of r.views ?? []) {
      requireThat(r.layers.some((l) => l.view === v), r.id + ' 在 ' + v + ' 缺少對應圖層');
    }
  }
  for (const id of assets.keys()) { requireThat(used.has(id), '未使用的素材 ' + id); }
  if (spec.library) { checkLibrary(dir,spec); }
  return { assets, fonts, trace: [...trace.values()] };
}

/// <summary>只把語意、畫風和規格列入工單，避免原案與敏感附件被整份帶入生圖提示。</summary>
export function orders(spec) {
  return spec.assets.map((a) => {
    const uses = [];
    for (const v of spec.views) {
      for (const layer of v.layers) {
        if (layer.asset === a.id) { uses.push({ view: v.id, layer: layer.id, req: layer.req }); }
      }
    }
    const alpha = { transparent: '真透明背景，四邊保留餘量', opaque: '完整不透明滿版背景', any: '依用途保留透明度' };
    const prompt = [spec.direction, a.prompt, '僅輸出這一項獨立素材，不包含介面文字、數字、其他控件或浮水印。',
      '目標尺寸 ' + a.size.join(' × ') + '，' + alpha[a.alpha] + '。',
      a.border ? '九宮格邊距依左、上、右、下為 ' + a.border.join('、') + '，中間可拉伸，角落保持完整。' : ''
    ].filter(Boolean).join('\n');
    const prefix=spec.library ? join(spec.library.file,'..','art').replaceAll('\\','/')+'/' : 'art/';
    return { ...a, file: prefix + a.id + '.png', uses, prompt };
  });
}
