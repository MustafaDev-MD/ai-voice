"""Upload only the built SPA and public metadata to this owner's private Space."""
from huggingface_hub import HfApi, CommitOperationAdd
from pathlib import Path
import sys, re

root = Path(__file__).resolve().parent
demo = '--demo' in sys.argv
site = 'M-Mustafa-57/voxa-voice-demo' if demo else 'M-Mustafa-57/voxa-personal'
api = HfApi()
space = api.space_info(site)
assert space.private == (not demo) and space.sdk == "static" and api.whoami()['name'] == site.split('/')[0]
files = {"README.md": root / ("DEMO.md" if demo else "README.md")}
dist = root / ('dist-demo' if demo else 'dist')
assert (dist/'index.html').is_file()
for f in dist.rglob('*'):
    if f.is_file():
        assert f.suffix in {'.html','.svg','.css','.woff2','.js','.mjs','.wasm','.bin','.data','.txt','.wav'}
        if f.suffix in ('.html','.js','.mjs','.css','.txt'):
            payload = f.read_bytes()
            assert not re.search(rb'(?:AIza[\w-]{30}|hf_[A-Za-z0-9]{30}|postgres(?:ql)?://|sk-[a-zA-Z0-9]{25})', payload)
            if demo:
                assert not re.search(rb'(?:neon\.tech|voxa-personal\.static|chatgpt\.site|OAUTH_CLIENT_ID|rapid-cell-45692339|6b189f112bf1088a4463129f)',payload)
        files[f.relative_to(dist).as_posix()] = f
operations = [CommitOperationAdd(path_in_repo=k, path_or_fileobj=v) for k,v in files.items()]
print(api.create_commit(site, repo_type='space', operations=operations, commit_message='Update Voxa voice assistant').oid)
