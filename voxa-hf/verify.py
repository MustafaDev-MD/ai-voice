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
extras=['nova','jessica','river','alloy','aoede','kore']
def check(path):
    # A CI bundle may have a different Vite hash than a Windows build.
    file=root/'dist-demo'/path
    version='?v='+sha256(file.read_bytes()).hexdigest()[:12] if path.endswith('.wav') else ''
    result=read(path+version)
    if path!=script or file.is_file():
        normalize = lambda data: data.replace(b'\r\n', b'\n') if path.endswith('.js') else data
        assert sha256(normalize(result)).digest()==sha256(normalize(file.read_bytes())).digest(),path
    if path.endswith('.wav'):
        with wave.open(io.BytesIO(result),'rb') as src:
            assert src.getnframes() > 30*src.getframerate(),path
            print(path,round(src.getnframes()/src.getframerate(),2),src.getframerate())
    elif path==script:
        assert b'voxa-voice-demo' in result and b'neon.tech' not in result and b'chatgpt.site' not in result
        assert all(name.encode() in result for name in extras)
        print('Public bundle verified')
with ThreadPoolExecutor(max_workers=4) as pool:
    shared=['amy','heart','bella','sarah','maya','priyamvada','nicole','sky','kristin']
    list(pool.map(check,[script,'capture.js','playback.js']+
                  ['samples/'+name+'.wav' for name in shared+extras+['river-expressive']]+
                  ['engines/'+name+'.bin' for name in extras]))
print('All released checks passed')
