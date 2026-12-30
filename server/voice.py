"""Loopback-only speech synthesis for Voxa. No text or recordings are logged."""
from __future__ import annotations

import json
import os
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import numpy as np
import sherpa_onnx as onnx

ROOT = Path(__file__).resolve().parents[1] / "runtime"
EN = ROOT / "kokoro-multi-lang-v1_0"
PIPER = {"amy": "en_US-amy-medium", "kristin": "en_US-kristin-medium", "hi": "hi_IN-priyamvada-medium"}
SPEAKERS = {"maya": 11, "heart": 3, "bella": 2, "sarah": 9, "nicole": 6, "sky": 10,
            "priyamvada": 0, "amy": 0, "kristin": 0}
PORT = 4318
APP_PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 4317
ORIGINS = {f"http://127.0.0.1:{APP_PORT}", f"http://localhost:{APP_PORT}"}
models = {}
lock = threading.Lock()

def voice_table():
    # The v1.0 ONNX model has a fixed 54-slot table. Build a separate table
    # using an otherwise unexposed slot. The vendor's files remain untouched.
    # Maya is an original mix of three US English Kokoro styles. No recordings.
    target = ROOT / "voxa-kokoro-styles-v1.bin"
    source = EN / "voices.bin"
    if (target.exists() and target.stat().st_size == source.stat().st_size
            and target.stat().st_mtime >= source.stat().st_mtime):
        return target
    voices = np.fromfile(source, dtype="<f4").reshape(54, 510, 256)
    voices[SPEAKERS["maya"]] = (
        0.50 * voices[SPEAKERS["heart"]]
        + 0.22 * voices[SPEAKERS["bella"]]
        + 0.28 * voices[SPEAKERS["sarah"]]
    )
    temp = target.with_suffix(f".{os.getpid()}.tmp")
    voices.tofile(temp)
    os.replace(temp, target)
    return target


def engine(lang: str):
    if lang in models:
        return models[lang]
    if lang in PIPER:
        folder = ROOT / ("vits-piper-" + PIPER[lang])
        filename = PIPER[lang] + ".onnx"
        config = onnx.OfflineTtsModelConfig(
            vits=onnx.OfflineTtsVitsModelConfig(
                model=str(folder / filename),
                tokens=str(folder / "tokens.txt"),
                data_dir=str(folder / "espeak-ng-data"),
            ),
            num_threads=2,
        )
    else:
        config = onnx.OfflineTtsModelConfig(
            kokoro=onnx.OfflineTtsKokoroModelConfig(
                model=str(EN / "model.onnx"),
                voices=str(voice_table()),
                tokens=str(EN / "tokens.txt"),
                lexicon=str(EN / "lexicon-us-en.txt"),
                data_dir=str(EN / "espeak-ng-data"),
                lang="en-us",
            ),
            num_threads=3,
        )
    settings = onnx.OfflineTtsConfig(model=config, max_num_sentences=1)
    if not settings.validate():
        raise ValueError("Invalid speech model files")
    models[lang] = onnx.OfflineTts(settings)
    return models[lang]


def synthesize(text: str, speaker: str):
    lang = {"priyamvada": "hi", "amy": "amy", "kristin": "kristin"}.get(speaker, "en")
    clean = re.sub(r"https?://\S+", "लिंक" if lang == "hi" else "link", text)
    clean = re.sub(r"[*#_`]+", "", clean).strip()
    if lang == "hi":
        clean = re.sub(r"\bVoxa\b", "वॉक्सा", clean, flags=re.I)
    if not clean or not any(c.isalnum() for c in clean):
        raise ValueError("Missing speech text")
    if speaker in ("maya", "nicole", "sky", "kristin"):
        clean = re.sub(r"\bVoxa\b", "Vocksa", clean, flags=re.I)
    speed = {"maya": 1.04, "nicole": 0.98, "priyamvada": 1.03}.get(speaker, 1.0)
    with lock:
        audio = engine(lang).generate(clean, sid=SPEAKERS[speaker], speed=speed)
    # Keep the entire phoneme tail. Only reduce excessive padding between phrases.
    x = np.asarray(audio.samples, dtype=np.float32)
    rate = audio.sample_rate
    nonzero = np.flatnonzero(np.abs(x) > 0.0006)
    if not len(nonzero):
        raise ValueError("No audio generated")
    x = x[max(0, nonzero[0] - rate // 30):nonzero[-1] + rate // 9]
    return rate, (np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def allowed(self):
        return (self.headers.get("Host") in {f"127.0.0.1:{PORT}",f"localhost:{PORT}"}
                and self.headers.get("Origin") in ORIGINS)

    def reply(self, status=200, payload=b"", rate=None):
        self.send_response(status)
        if self.allowed():
            self.send_header("Access-Control-Allow-Origin", self.headers["Origin"])
            self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type,X-Voxa")
            self.send_header("Access-Control-Expose-Headers", "X-Sample-Rate")
            self.send_header("Access-Control-Max-Age", "3600")
        if rate:
            self.send_header("X-Sample-Rate", str(rate))
        self.send_header("Content-Type", "application/octet-stream" if rate else "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_OPTIONS(self):
        self.reply(204 if self.allowed() else 403)

    def do_GET(self):
        if self.path != "/health" or self.headers.get("Host") != f"127.0.0.1:{PORT}":
            return self.reply(404)
        self.reply(200, json.dumps({"engine": "voxa-python", "voices": list(SPEAKERS)}).encode())

    def do_POST(self):
        if not self.allowed() or self.headers.get("X-Voxa") != "1" or self.path != "/speak":
            return self.reply(403)
        try:
            n = int(self.headers.get("Content-Length", 0))
            if not 0 < n <= 8192:
                return self.reply(413)
            data = json.loads(self.rfile.read(n))
            text, speaker = data["text"], data["speaker"]
            if not isinstance(text, str) or len(text) > 700 or speaker not in SPEAKERS:
                return self.reply(400)
            rate, pcm = synthesize(text, speaker)
            self.reply(200, pcm, rate)
        except (BrokenPipeError, ConnectionResetError):
            return
        except (ValueError, KeyError, TypeError):
            self.reply(400)
        except Exception:
            self.reply(503)


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", PORT), Handler) as server:
        def preload():
            for speaker, sample in (("maya", "Hi there."), ("amy", "Hello."),("priyamvada","नमस्ते।")):
                synthesize(sample,speaker)
        threading.Thread(target=preload, daemon=True).start()
        server.serve_forever()

