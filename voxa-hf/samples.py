"""Generate only fixed demonstration phrases with the desktop voice engine."""
from pathlib import Path
import wave, urllib.request, json, sys


def speak(name, text):
    request = urllib.request.Request(
        'http://127.0.0.1:4318/speak',
        data=json.dumps(dict(text=text, speaker=name)).encode(),
        headers={'Content-Type': 'application/json', 'X-Voxa': '1', 'Origin': 'http://127.0.0.1:4317'},
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        pcm = response.read()
        rate = int(response.headers['X-Sample-Rate'])
    assert len(pcm) > rate
    return rate, pcm


def save(path, rate, pcm):
    path.parent.mkdir(exist_ok=True, parents=True)
    with wave.open(str(path), 'wb') as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        wav.writeframes(pcm)
    print(path.name, round(len(pcm) / rate / 2, 2), 'seconds')


if sys.argv[1:] == ['--demo-kristin']:
    import subprocess
    folder = Path(__file__).resolve().parent
    python = folder.parent / 'runtime' / 'voice-python' / 'Scripts' / 'python.exe'
    sys.exit(subprocess.call([str(python), str(folder / 'demo_samples.py'), 'kristin']))


out = Path(__file__).resolve().parent / 'public' / 'samples'
out.mkdir(exist_ok=True, parents=True)
for name in ('amy','heart','bella','sarah','maya','priyamvada','nicole','sky','kristin'):
    if sys.argv[1:] and name not in sys.argv[1:]:
        continue
    text = 'नमस्ते। मैं वॉक्सा हूँ। आज आपका दिन कैसा रहा?' if name=='priyamvada' else "Hey there! I'm Voxa. How's your day going?"
    if name in ('nicole', 'sky', 'kristin'):
        text = "Hey, it's good to hear from you. How's your day going so far?"
    save(out / (name + '.wav'), *speak(name, text))
