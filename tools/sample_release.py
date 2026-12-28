"""<summary>核對六個範例及雙版 Unity 截圖，僅打包正式 UGUI、離線試走、匯入器與公開說明。</summary>"""
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED
from package import ROOT, VERSION


def run(*args):
    """<summary>執行受版本控制的命令列，任何驗收失敗都停止打包。</summary>"""
    return json.loads(subprocess.check_output(['node',str(ROOT/'scripts/ui.mjs'),*args], encoding='utf-8'))


def main(build,first,second):
    """<summary>核對與公開驗收數據相同的檔案，排除本機項目路徑、日誌和其他專案。</summary>"""
    dist=ROOT/'dist'
    dist.mkdir(exist_ok=True)
    evidence=ROOT/'docs/results.json'
    doc=json.loads(evidence.read_text(encoding='utf-8'))
    if run('verify',build)['stage']!='build' or doc['version']!=VERSION:
        raise ValueError('建置或版本不符')
    ugui=build/'UGUI'
    manifest=json.loads((ugui/'manifest.json').read_text(encoding='utf-8'))
    if manifest['projectId']!='StyleStudy' or manifest['workflow']!=VERSION or len(manifest['views'])!=6:
        raise ValueError('範例批次不符')
    with TemporaryDirectory(dir=dist) as tmp:
        work=Path(tmp)
        for label,unity in [('unity6',first),('unity2022',second)]:
            run('compare',build,'--unity',unity,work/label,str(doc['tolerance']))
            stats=json.loads((work/label/'comparison.json').read_text(encoding='utf-8'))
            for page in stats['views']:
                known=next(v for v in doc['summaries'] if v['view']==page['view'])
                if known[label]!=page['reference'] or known['preview']!=page['source']:
                    raise ValueError('截圖指紋不符')
        for view in manifest['views']:
            known=next(v for v in doc['summaries'] if v['view']==view['id'])
            if sha256((ugui/view['file']).read_bytes()).hexdigest()!=known['psd']:
                raise ValueError('PSD 指紋不符')
        html=work/'StyleStudy.html'
        run('showcase',build,html,first)
        archive=work/f'style-study-ugui-{VERSION}.zip'
        with ZipFile(archive,'w',ZIP_DEFLATED,compresslevel=9) as z:
            for f in sorted(ugui.rglob('*')):
                if f.is_file() and not f.name.startswith('.'):
                    z.write(f,f.relative_to(build).as_posix())
            for f in [html,evidence,ROOT/'assets/PSD2UIForSM-UGUI.zip',ROOT/'LICENSE',ROOT/'NOTICE.md']:
                z.write(f,f.name)
            z.writestr('使用說明.txt','開啟 StyleStudy.html 試走。新 Unity 專案將 PSD2UIForSM-UGUI.zip 解壓至 Assets/Plugins/，保留 UGUI 資料夾於專案外。用 Tools → PSD2UIForSM → 匯入 UGUI 交付包，選 UGUI 目錄。這是六個獨立示例，遊戲行為需自行接線。\nhttps://github.com/lalanbv/plan-to-ui-psd\n')
        with ZipFile(archive) as z:
            if z.testzip() or sum(n.endswith('.psd') for n in z.namelist())!=6:
                raise ValueError('壓縮包驗證失敗')
        digest=sha256(archive.read_bytes()).hexdigest()
        target=dist/archive.name
        archive.replace(target)
        target.with_suffix('.sha256').write_text(f'{digest}  {archive.name}\n',encoding='utf-8')
        print(digest,target.name,'PASS')


if __name__=='__main__':
    main(*(Path(p).resolve() for p in sys.argv[1:]))
