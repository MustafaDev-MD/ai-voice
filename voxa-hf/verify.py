"""Check the public build as an unauthenticated client, never sending an API key."""
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen
from pathlib import Path
from huggingface_hub import HfApi
from hashlib import sha256
import io, wave, re
root=Path(__file__).resolve().parent
api=HfApi()
site=api.space_info('M-Mustafa-57/voxa-voice-demo',token=False)
private=api.space_info('M-Mustafa-57/voxa-personal')
print('private',private.private,private.runtime.stage,private.sha)
print('demo',site.private,site.runtime.stage,site.sha)
assert private.private and not site.private and private.host!=site.host
assert site.host=='https://m-mustafa-57-voxa-voice-demo.static.hf.space'
base=site.host
def read(path):
    with urlopen(base+'/'+path,timeout=60) as r:
        assert r.status==200
        return r.read()
index=read('index.html')
script=re.search(rb'src="/(assets/index-[^"]+\.js)"',index)[1].decode()
print('Demo script:',script)
assert (root/'dist-demo'/script).is_file()
def check(path):
    result=read(path)
    assert sha256(result).digest()==sha256((root/'dist-demo'/path).read_bytes()).digest(),path
    if path.endswith('.wav'):
        with wave.open(io.BytesIO(result),'rb') as src:
            print(path,round(src.getnframes()/src.getframerate(),2),src.getframerate())
    elif path==script:
        assert b'voxa-voice-demo' in result and b'neon.tech' not in result and b'chatgpt.site' not in result
        print('Public bundle verified')
with ThreadPoolExecutor(max_workers=4) as pool:
    list(pool.map(check,[script,'capture.js','playback.js']+['samples/'+name+'.wav' for name in ['amy','heart','bella','sarah','maya','priyamvada','nicole','sky','kristin']]))
print('All released checks passed')
