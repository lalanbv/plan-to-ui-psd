// <summary>將同一套欄位定義交給編輯器和命令列，防止拼錯的欄位悄悄失效。</summary>
const word = { type: 'string', pattern: '\\S' };
const id = { type: 'string', pattern: '^[a-z][a-z0-9_-]{0,63}$' };
const px = { type: 'integer', minimum: 0, maximum: 16384 };
const positive = { ...px, minimum: 1 };
const digest = { type: 'string', pattern: '^[0-9a-f]{64}$' };

/// <summary>指定序列的長度和每一項的資料型別。</summary>
function list(items, minItems = 0, maxItems = undefined) {
  return { type: 'array', items, minItems, ...(maxItems ? { maxItems } : {}) };
}

/// <summary>可選欄位必須明列，所有未定義鍵都會被拒絕。</summary>
function record(properties, optional = []) {
  return {
    type: 'object', additionalProperties: false, properties,
    required: Object.keys(properties).filter((key) => !optional.includes(key))
  };
}
/// <summary>列出欄位允許的值。</summary>
const choices = (...values) => ({ enum: values });
const size = list(positive, 2, 2);
const refs = { ...list(id, 1), uniqueItems: true };
const source = record({ id, file: word, sha256: digest });
const requirement = record({
  id, source: id, at: word, quote: word, need: word,
  kind: choices('ui', 'excluded', 'open'), views: refs, reason: word
}, ['quote', 'views', 'reason']);
const asset = record({
  id, size, pack: { anyOf: [id, { type: 'null' }] },
  alpha: choices('transparent', 'opaque', 'any'),
  fit: choices('exact', 'contain', 'cover'), prompt: word, refs, border: list(px, 4, 4),
  wire: choices('panel','mask')
}, ['fit', 'refs', 'border','wire']);
const font = record({
  id, family: word, postscript: word, size: positive,
  color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
  align: choices('left', 'center', 'right'), leading: positive, weight: { type: 'integer', minimum: 100, maximum: 900 }
}, ['weight', 'leading']);
const layer = record({
  id, group: word, groupKey: word, sourceKey: word, req: refs, rect: list(px, 4, 4), asset: id, text: word, font: id, binding: word
}, ['asset', 'text', 'font', 'binding', 'groupKey', 'sourceKey']);
const action = record({ from: id, event: word, to: word, effect: word });
const control = record({
  group: word, type: choices('button','slider'), background: id, fill: id,
  enabled: { type: 'boolean' }, value: { type: 'number', minimum: 0, maximum: 1 }
}, ['fill','enabled','value']);
const view = record({
  id, viewKey: word, screen: word, state: word, locale: word, size, layers: list(layer, 1), actions: list(action), controls: list(control)
}, ['locale','controls','viewKey']);
export const schema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  ...record({
    $schema: word, version: { const: 1 }, title: word, direction: word,
    maxAtlas: choices(128, 256, 512, 1024, 2048, 4096),
    assumptions: list(word), sources: list(source, 1), requirements: list(requirement, 1),
    fonts: list(font), assets: list(asset), views: list(view, 1),
    library: record({file:word,sha256:digest})
  }, ['$schema','library'])
};
