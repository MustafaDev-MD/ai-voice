"""Check the two web bundles before publishing from CI or a desktop."""
from pathlib import Path
import re

root = Path(__file__).resolve().parent
extensions = {'.html', '.svg', '.css', '.woff2', '.js', '.mjs', '.wasm', '.bin', '.data', '.txt', '.wav'}
secret = re.compile(rb'(?:AIza[\w-]{30}|hf_[A-Za-z0-9]{30}|postgres(?:ql)?://|sk-[a-zA-Z0-9]{25}|gh[pousr]_[a-zA-Z0-9]{30})')
private = re.compile(rb'(?:neon\.tech|voxa-personal\.static|chatgpt\.site|OAUTH_CLIENT_ID|rapid-cell-45692339|6b189f112bf1088a4463129f)')


def checked_files(demo):
    dist = root / ('dist-demo' if demo else 'dist')
    entry = (dist / 'index.html').read_bytes()
    script = re.search(rb'src="/(assets/index-[^"]+\.js)"', entry)[1].decode()
    bundle = (dist / script).read_bytes()
    marker = b'voxa-voice-demo' if demo else b'neon.tech'
    if marker not in bundle:
        raise ValueError(f'Incorrect build for {dist.name}')
    files = {'README.md': root / ('DEMO.md' if demo else 'README.md')}
    for f in dist.rglob('*'):
        if f.is_symlink():
            raise ValueError(f'Unexpected symlink {f.name}')
        if f.is_file() and f != dist / 'README.md':
            if f.suffix not in extensions:
                raise ValueError(f'Unexpected asset {f.name}')
            files[f.relative_to(dist).as_posix()] = f
    for name, f in files.items():
        if f.suffix in ('.html', '.js', '.mjs', '.css', '.txt', '.md', '.svg'):
            payload = f.read_bytes()
            if secret.search(payload) or (demo and private.search(payload)):
                raise ValueError(f'Unexpected credential or private service reference in {name}')
    return files


if __name__ == '__main__':
    for demo, folder in [(False, 'dist'), (True, 'dist-demo')]:
        files = checked_files(demo)
        (root / folder / 'README.md').write_bytes(files['README.md'].read_bytes())
        print(folder, len(files), 'files verified')
