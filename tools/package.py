"""<summary>固定目錄及時間欄位，驗證解壓後的獨立技能，再產生 SHA-256 核對檔。</summary>"""
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
NAME = 'plan-to-ui-psd'
PACKAGE = json.loads((ROOT/'scripts/package.json').read_text(encoding='utf-8'))
VERSION = PACKAGE['version']


def files():
    """<summary>僅收錄技能本體、來源說明和授權。測試、完整說明和預覽圖保留在倉庫。</summary>"""
    for name in ['SKILL.md', 'LICENSE', 'NOTICE.md']:
        yield ROOT/name
    for sub in ['agents', 'references', 'assets', 'scripts']:
        for file in sorted((ROOT/sub).rglob('*')):
            if any(p.startswith('.') or p in ['node_modules','test','__pycache__'] for p in file.relative_to(ROOT).parts):
                continue
            if file.is_symlink():
                raise ValueError(file)
            if file.is_file():
                if file.suffix not in ['.md','.txt','.ttf','.yaml','.json','.mjs','.html','.cs','.py','.zip']:
                    raise ValueError(file)
                yield file


def command(work, env, *args, raw=False):
    """<summary>從含空格的其他工作目錄呼叫技能，確定命令不依賴安裝位置。</summary>"""
    output = subprocess.check_output(['node',str(work/NAME/'scripts/ui.mjs'),*args],
                                     env=env,cwd=work,encoding='utf-8')
    return output if raw else json.loads(output)


def check(archive, offline):
    """<summary>重新安裝鎖檔、建置六份樣本，驗證重用、比對、稽核及離線展示。</summary>"""
    with TemporaryDirectory(prefix='ui skill smoke ') as tmp:
        work = Path(tmp)
        with ZipFile(archive) as package:
            if package.testzip() is not None:
                raise ValueError('ZIP 讀回失敗')
            package.extractall(work)
        env = {k:v for k,v in os.environ.items() if not k.startswith('PSD2UI_')}
        env.update(PLAN_UI_CACHE=str(work/'cache'),PSD2UI_NATIVE='off')
        command(work,env,'setup',*(['--offline'] if offline else []),raw=True)
        project = command(work,env,'sample',str(work/'試作'))['dir']
        command(work,env,'plan',project)
        draft = command(work,env,'preview',project)
        product = command(work,env,'build',draft['dir'])
        output = product['dir']
        audit = command(work,env,'audit',output,'40','20','3')
        match = command(work,env,'compare',output,'--reference',str(Path(draft['dir'])/'views'),str(work/'比對'))
        demo = command(work,env,'showcase',output,str(work/'演示.html'))
        if not (command(work,env,'build',draft['dir'])['reused'] and command(work,env,'verify',output)['verified']
                and len(list(Path(output).rglob('*.psd')))==6 and not audit['warnings'] and audit['measured']==49
                and len(match['views'])==6 and all(v['changed']==0 for v in match['views'])
                and demo['enabled']==7 and not demo['rendered']):
            raise ValueError('解壓後驗收未通過')


def main():
    """<summary>版本以套件檔為準，技能資訊和鎖檔必須相符。</summary>"""
    lock=json.loads((ROOT/'scripts/package-lock.json').read_text(encoding='utf-8'))
    if not (re.fullmatch(r'\d+\.\d+\.\d+', VERSION) and lock['version']==VERSION==lock['packages']['']['version']
            and f'version: "{VERSION}"' in (ROOT/'SKILL.md').read_text(encoding='utf-8')):
        raise ValueError('版本不一致')
    dist=ROOT/'dist'
    dist.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=dist) as tmp:
        archive=Path(tmp)/f'{NAME}-{VERSION}.zip'
        with ZipFile(archive,'w') as output:
            for file in files():
                data=file.read_bytes()
                if b'/Users/' in data or b'/home/' in data:
                    raise ValueError('本機路徑 '+str(file))
                item=ZipInfo(NAME+'/'+file.relative_to(ROOT).as_posix(),(2020,1,1,0,0,0))
                item.create_system=3
                item.external_attr=0o100644<<16
                output.writestr(item,data,compress_type=ZIP_DEFLATED,compresslevel=9)
        check(archive,'--offline' in sys.argv[1:])
        digest=sha256(archive.read_bytes()).hexdigest()
        target=dist/archive.name
        archive.replace(target)
        target.with_suffix('.sha256').write_text(f'{digest}  {target.name}\n',encoding='utf-8')
        print(digest,target.name,'PASS')


if __name__=='__main__':
    main()
