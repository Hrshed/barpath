"""Preserve license texts from the exact upstream WASM Cargo.lock.

Run only when refreshing vendored dependencies. Never runs during app use or
normal builds. Archives are verified against Cargo.lock and only their notice
text is read in memory; no crate source or executable is installed or run.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen
import hashlib
import io
import json
import re
import tarfile
import tempfile

root = Path(__file__).resolve().parents[1] / 'public/vendor/vio'
lock = (root / 'source/Cargo.lock').read_text()
packages = []
cache = Path(tempfile.gettempdir()) / 'barpath-license-crates'
cache.mkdir(exist_ok=True)
for block in lock.split('[[package]]')[1:]:
    fields = dict(re.findall(r'^(name|version|source|checksum) = "([^"]+)"', block, re.M))
    if fields.get('source', '').startswith('registry+'):
        packages.append(fields)

def collect(package):
    name, version = package['name'], package['version']
    url = f'https://static.crates.io/crates/{name}/{name}-{version}.crate'
    cached = cache / f'{name}-{version}.crate'
    if cached.exists():
        data = cached.read_bytes()
    else:
        data = urlopen(Request(url, headers={'User-Agent': 'barpath-license-notices/1.0'}), timeout=60).read()
        cached.write_bytes(data)
    if hashlib.sha256(data).hexdigest() != package['checksum']:
        raise RuntimeError(f'Archive checksum mismatch: {name} {version}')
    texts = []
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as archive:
        for member in archive.getmembers():
            parts = Path(member.name).parts
            notice_name = re.match(r'^(licen[cs]e|copying|notice)([._-].*)?$', parts[-1], re.I)
            notice_dir = any(p.lower() in ('license', 'licenses', 'licence', 'licences') for p in parts[1:-1])
            if member.isfile() and member.size < 150_000 and (notice_name or notice_dir):
                content = archive.extractfile(member).read().decode('utf-8', errors='replace')
                texts.append((member.name, content))
    if not texts:
        # Workspace crates sometimes omit a root license from their archive.
        # Recover it from the EXACT VCS revision packaged by crates.io.
        with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as archive:
            vcs = json.loads(archive.extractfile(f'{name}-{version}/.cargo_vcs_info.json').read())
            manifest = archive.extractfile(f'{name}-{version}/Cargo.toml').read().decode()
        repo = re.search(r'^repository = "https://github.com/([^"#?]+)"', manifest, re.M)
        sha = vcs.get('git', {}).get('sha1')
        if repo and sha:
            repo_name = repo[1].removesuffix('.git').rstrip('/')
            for filename in ['LICENSE-MIT', 'LICENSE-MIT.txt', 'LICENSE', 'LICENSE.txt', 'LICENSE.md', 'COPYING']:
                source = f'https://raw.githubusercontent.com/{repo_name}/{sha}/{filename}'
                try:
                    content = urlopen(source, timeout=30).read().decode()
                    texts.append((source, content))
                    break
                except Exception:
                    continue
        if not texts:
            declared = re.search(r'^license = "([^"]+)"', manifest, re.M)
            if declared and declared[1] in ('MIT OR Apache-2.0', 'Apache-2.0 OR MIT', 'Apache-2.0'):
                # Some crates declare an SPDX license but ship no text even
                # in their pinned repository. Elect their offered Apache
                # option, preserve the declaration verbatim, and include
                # the complete standard terms without inventing a notice.
                texts.append((f'{name}-{version}/Cargo.toml (license declaration)', manifest))
                standard = (root.parent / 'opencv/LICENSE-APACHE').read_text()
                texts.append(('Apache-2.0 standard terms (elected from the upstream SPDX offer)', standard))
            else:
                raise RuntimeError(f'No pinned license text: {name} {version}')
    return package, url, sorted(texts)

output = ['Third-party notices for the locked visloc-wasm dependency graph.\n'
          'This conservative bundle includes native-only and optional locked packages,\n'
          'which need not be present in the browser binary. Licenses remain independent.\n']
inventory = []
with ThreadPoolExecutor(max_workers=8) as pool:
    for package, url, texts in pool.map(collect, packages):
        output.append(f'\n{"=" * 72}\n{package["name"]} {package["version"]}\nSource: {url}\nArchive SHA-256: {package["checksum"]}\n')
        for name, content in texts:
            output.append(f'\n--- {name} ---\n{content}\n')
        inventory.append({'name': package['name'], 'version': package['version'], 'url': url,
                          'sha256': package['checksum'], 'files': [name for name, _ in texts]})
        print(package['name'], package['version'], len(texts), flush=True)
(root / 'rust-third-party-licenses.txt').write_text(''.join(output))
(root / 'rust-license-inventory.json').write_text(json.dumps(inventory, indent=2) + '\n')
print(f'Preserved notices for {len(inventory)} locked crates')
