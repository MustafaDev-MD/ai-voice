"""Generate public demo WAVs offline with the desktop Python environment.

Run with no arguments for all voices, or specify voice IDs to update only those.
The live app, its data and the original short personal previews are not used.
"""
from pathlib import Path
import sys
import wave

import numpy as np

ROOT = Path(__file__).resolve().parent
# The desktop script reads a port from argv when imported. Keep CLI voice IDs local.
sys.path.insert(0, str(ROOT.parent / "server"))
original_argv = sys.argv
try:
    sys.argv = sys.argv[:1]
    import voice
finally:
    sys.argv = original_argv

EXTRA = {"nova": 7, "jessica": 4, "river": 8, "alloy": 0, "aoede": 1, "kore": 5}
# This process has its own speaker map. The running desktop server stays unchanged.
voice.SPEAKERS.update(EXTRA)

# Same story and pauses in milliseconds for direct comparisons.
ENGLISH = [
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

HINDI = [
    ("नमस्ते। आपसे बात करके बहुत अच्छा लगा। आज आपका दिन कैसा जा रहा है?", 420),
    ("मैं अभी सोच रही थी कि कभी कभी कितनी छोटी सी बात हमारा पूरा दिन बदल देती है।", 270),
    ("आज सुबह मैं अपनी पसंदीदा कॉफ़ी की दुकान तक जाने के लिए थोड़े लंबे रास्ते से गई।", 180),
    ("और पता है वहाँ क्या देखा? दरवाज़े के ठीक बाहर एक छोटा सा सुनहरा पिल्ला बैठा था।", 260),
    ("उसका एक कान बिल्कुल सीधा खड़ा था और दूसरा नीचे की तरफ़ झुका हुआ था।", 240),
    ("जब भी कोई पास से गुज़रता, वो ख़ुशी से अपनी पूँछ हिलाने लगता।", 300),
    ("मैं वहीं खड़ी होकर उसे देखती रही। मुझे इतनी हँसी आई कि पाँच मिनट कब बीत गए, पता ही नहीं चला।", 390),
    ("ख़ैर, ये तो थी मेरी मुस्कान की वजह। अब आप बताइए।", 360),
    ("क्या आज आपके साथ भी कुछ ऐसा हुआ, चाहे कितना ही छोटा क्यों न हो, जिससे आपके चेहरे पर मुस्कान आ गई हो?", 0),
]


def generate(name):
    if name not in voice.SPEAKERS:
        raise ValueError("Unknown voice " + name)
    lines = HINDI if name == "priyamvada" else ENGLISH
    if name not in ("amy", "kristin", "priyamvada"):
        size = 510 * 256 * 4
        offset = voice.SPEAKERS[name] * size
        style = ROOT / ("voice-assets/maya.bin" if name == "maya" else
                        f"node_modules/kokoro-js/voices/af_{name}.bin")
        with voice.voice_table().open("rb") as table:
            table.seek(offset)
            assert table.read(size) == style.read_bytes(), name
    rate = 22050 if name in ("amy", "kristin", "priyamvada") else 24000

    def sentence(text, pause):
        hz, pcm = voice.synthesize(text, name)
        assert hz == rate and len(pcm) > rate, (name, text)
        x = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
        assert np.max(np.abs(x)) > 0.005
        return x, np.zeros(round(hz * pause / 1000), dtype=np.float32)

    parts = [sentence(*line) for line in lines]
    # A faster speaker may need one more sentence before the closing question.
    if lines is ENGLISH and sum(len(x) for x, _ in parts) <= rate * 30:
        parts.insert(-2, sentence("Even the woman behind the counter came outside to say hello to him.", 280))
    spoken = sum(len(x) for x, _ in parts)
    if spoken <= rate * 30:
        raise ValueError(f"{name} has only {spoken / rate:.2f}s before pauses")
    audio = np.concatenate([chunk for pair in parts for chunk in pair])
    gain = min(2.0, 0.94 / np.max(np.abs(audio)), 0.08 / np.sqrt(np.mean(audio ** 2)))
    out = ROOT / "demo-samples" / (name + ".wav")
    out.parent.mkdir(exist_ok=True)
    with wave.open(str(out), "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        wav.writeframes((audio * gain * 32767).astype("<i2").tobytes())
    print(f"{name}: {len(audio) / rate:.2f}s ({spoken / rate:.2f}s before pauses)", flush=True)


if __name__ == "__main__":
    for speaker in sys.argv[1:] or voice.SPEAKERS:
        generate(speaker)
