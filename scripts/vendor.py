"""Download once; verify checked-in vision assets without network using --verify.

The browser distribution is pinned by SHA-256 in manifest.json. Source files
and notices are pinned to the upstream revision below. Updating assets requires
--update; normal downloads refuse unexpected upstream changes.
"""
import hashlib
import json
import re
import sys
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1] / 'public/vendor/vio'
REV = 'db298b37d7971f6b5627390a646efebaee155672'
RAW = f'https://raw.githubusercontent.com/rsasaki0109/visloc-rs/{REV}/'
SITE = 'https://rsasaki0109.github.io/visloc-rs/slam/'
manifest_path = ROOT / 'manifest.json'
old = json.loads(manifest_path.read_text()) if manifest_path.exists() else None

if '--verify' in sys.argv:
    if not old:
        raise SystemExit('Missing manifest; run npm run vendor:download')
    for name, meta in old['files'].items():
        p = ROOT / name
        if not p.exists() or hashlib.sha256(p.read_bytes()).hexdigest() != meta['sha256']:
            raise SystemExit(f'Vendor verification failed: {name}')
    print(f'Verified {len(old["files"])} pinned VIO assets')
    raise SystemExit(0)

ROOT.mkdir(parents=True, exist_ok=True)
files = {}

def get(name, url):
    expected = old and old['files'].get(name)
    dest = ROOT / name
    if expected and dest.exists() and '--update' not in sys.argv:
        data = dest.read_bytes()
    else:
        data = urlopen(url, timeout=90).read()
    digest = hashlib.sha256(data).hexdigest()
    if expected and digest != expected['sha256'] and '--update' not in sys.argv:
        raise RuntimeError(f'Asset changed: {name}; refusing unpinned update')
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    files[name] = {'sha256': digest, 'bytes': len(data), 'url': url}
    print(name, len(data), flush=True)
    return data.decode() if name.endswith('.js') else ''

for name in ['worker.js', 'profiles.js']:
    get(name, RAW + 'bindings/wasm/web/' + name)
for name in ['LICENSE-MIT', 'LICENSE-APACHE']:
    get(name, RAW + name)
get('NOTICE-basalt.txt', RAW + 'pipelines/basalt/NOTICE')
get('LICENSE-basalt', RAW + 'configs/basalt/tumvi/LICENSE.basalt')
get('source/Cargo.lock', RAW + 'bindings/wasm/Cargo.lock')
get('source/README.md', RAW + 'bindings/wasm/README.md')
get('source/app.js', RAW + 'bindings/wasm/web/app.js')
for folder in ['pkg', 'pkg-mt']:
    js = get(folder + '/visloc_wasm.js', SITE + folder + '/visloc_wasm.js')
    get(folder + '/visloc_wasm_bg.wasm', SITE + folder + '/visloc_wasm_bg.wasm')
    for rel in set(re.findall(r'[\"\'](\./snippets/[^\"\']+\.js)[\"\']', js)):
        helper = get(folder + '/' + rel[2:], SITE + folder + '/' + rel[2:])
        for child in set(re.findall(r'[\"\'](\./[^\"\']+\.js)[\"\']', helper)):
            from posixpath import dirname, normpath, join
            name = normpath(join(folder, dirname(rel), child))
            get(name, SITE + name)

manifest_path.write_text(json.dumps({'sourceRevision': REV, 'distribution': SITE, 'files': files}, indent=2) + '\n')
