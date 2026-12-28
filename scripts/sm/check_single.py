"""獨立讀取第二版成品，檢查文件、每個群組、邊界、文字與可解碼像素。"""
import hashlib
import json
import sys
from pathlib import Path
from psd_tools import PSDImage

def digest(path):
    """<summary>使用獨立摘要工具比對清單和附件。</summary>"""
    return hashlib.sha256(path.read_bytes()).hexdigest()

def check(folder):
    """<summary>每個文件單獨重建身份表，父層、繪序及可編輯文字須符合清單。</summary>"""
    m = folder / 'manifest.json'
    assert digest(m) == (folder / 'manifest.sha256').read_text().strip()
    data = json.loads(m.read_text())
    assert data['formatVersion'] == 2
    files = set()
    groups = layers = texts = 0
    for a in data['slices']:
        assert digest(folder / 'shared' / (a['base']+'.png')) == a['hash']
    for f in data['fontFiles']:
        assert digest(folder / 'fonts' / f['file']) == f['sha256']
    for view in data['views']:
        path = folder / view['file']
        assert path.name not in files and digest(path) == view['hash']
        files.add(path.name)
        doc = PSDImage.open(path)
        assert doc.size == (view['width'], view['height'])
        tree = list(doc.descendants())
        assert len(tree) == len(view['entries']) == len(set(l.layer_id for l in tree))
        # 空值保留可編輯的填充像素，但其 PSD 不透明度必須確實為零。
        empty = {c['fillId'] for c in view['controls'] if c['type'] == 'slider' and c['value'] == 0}
        for layer, item in zip(tree,view['entries'],strict=True):
            assert layer.opacity == (0 if item['id'] in empty else 255), (path, layer.name, layer.opacity)
            assert (layer.layer_id,layer.name,layer.visible) == (item['id'],item['name'],True), (path,layer.name)
            if layer.is_group():
                assert item['kind'] == 'Group' and layer.parent is doc
                groups += 1
                continue
            assert layer.parent.layer_id == item['parentId']
            x,y,w,h = item['rect']
            assert layer.bbox == (x,y,x+w,y+h) and layer.topil().size == (w,h)
            assert (layer.kind == 'type') == (item['kind'] == 'Text')
            if layer.kind == 'type':
                assert layer.text.replace('\r','\n') == item['text']
                texts += 1
            layers += 1
    assert files == {a.name for a in folder.rglob('*.psd')}
    return dict(project=data['projectId'],psds=len(files),groups=groups,layers=layers,texts=texts)

if __name__ == '__main__':
    print(json.dumps([check(Path(folder)) for folder in sys.argv[1:]],indent=2))
