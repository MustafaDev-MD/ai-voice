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
    # A longer listening sample for the public gallery and Settings. Pauses in ms.
    lines = [
        ("Hey, it's good to hear from you. How's your day going so far?", 420),
        ("I was just thinking about the little things that can turn a whole day around.", 270),
        ("This morning, I took the long way to my favorite coffee shop.", 180),
        ("And guess what? There was a tiny golden puppy sitting right outside the door.", 260),
        ("He had one ear sticking straight up, and the other one just flopped over.", 240),
        ("Every time somebody walked by, his whole body would wiggle.", 300),
        ("I must have stood there for five minutes, just laughing.", 390),
        ("Anyway, that's what made me smile today. What about you?", 360),
        ("Was there a moment, even a really small one, that made your day a little better?", 0),
    ]
    clip = bytearray()
    for line, pause in lines:
        rate, pcm = speak('kristin', line)
        assert rate == 22050
        clip.extend(pcm)
        clip.extend(bytes(2 * round(rate * pause / 1000)))
    assert len(clip) >= 30 * rate * 2
    save(Path(__file__).resolve().parent / 'demo-samples' / 'kristin.wav', rate, clip)
    sys.exit(0)


out = Path(__file__).resolve().parent / 'public' / 'samples'
out.mkdir(exist_ok=True, parents=True)
for name in ('amy','heart','bella','sarah','maya','priyamvada','nicole','sky','kristin'):
    if sys.argv[1:] and name not in sys.argv[1:]:
        continue
    text = 'नमस्ते। मैं वॉक्सा हूँ। आज आपका दिन कैसा रहा?' if name=='priyamvada' else "Hey there! I'm Voxa. How's your day going?"
    if name in ('nicole', 'sky', 'kristin'):
        text = "Hey, it's good to hear from you. How's your day going so far?"
    save(out / (name + '.wav'), *speak(name, text))
