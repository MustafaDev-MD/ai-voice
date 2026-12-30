"""Generate only fixed demonstration phrases with the desktop voice engine."""
from pathlib import Path
import wave, urllib.request, json, sys
out = Path(__file__).resolve().parent / 'public' / 'samples'
out.mkdir(exist_ok=True, parents=True)
for name in ('amy','heart','bella','sarah','maya','priyamvada','nicole','sky','kristin'):
    if sys.argv[1:] and name not in sys.argv[1:]:
        continue
    text = 'नमस्ते। मैं वॉक्सा हूँ। आज आपका दिन कैसा रहा?' if name=='priyamvada' else "Hey there! I'm Voxa. How's your day going?"
    if name in ('nicole', 'sky', 'kristin'):
        text = "Hey, it's good to hear from you. How's your day going so far?"
    request=urllib.request.Request('http://127.0.0.1:4318/speak',data=json.dumps(dict(text=text,speaker=name)).encode(),headers={'Content-Type':'application/json','X-Voxa':'1','Origin':'http://127.0.0.1:4317'})
    with urllib.request.urlopen(request,timeout=60) as r:
        pcm=r.read()
        rate=int(r.headers['X-Sample-Rate'])
        assert len(pcm)>rate
        with wave.open(str(out/(name+'.wav')), 'wb') as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(rate)
            wav.writeframes(pcm)
        print(name,round(len(pcm)/rate/2,2))
