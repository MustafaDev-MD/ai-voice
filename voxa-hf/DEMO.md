---
title: Voxa Voice Demo
emoji: 🎙️
colorFrom: purple
colorTo: blue
sdk: static
app_file: index.html
pinned: false
short_description: Talk or type with 16 on-device voices
---
# Voxa Voice Demo

Use **Try voices** to hear 16 samples without an API key. Each runs longer than 30 seconds. Try **River Expressive** to hear how the same speaker responds to good news, a train about to leave, a loss and a surprise. The sample shows the message behind each reaction. In chat, local rules read the latest message or transcript and the reply. They steer the speech model’s rhythm, emphasis, volume and pauses. Sarcasm and ambiguous wording can be misread. The other English voices read the same story for comparison, and Priyamvada tells it in Hindi. Tap a playing voice again to stop it. Nova, Jessica, River, Alloy, Aoede and Kore are marked **New**. The on-device Aoede and Kore voices use Kokoro. For chat, choose a device model or use your own Gemini or Vapi credentials. Device models use llama.cpp in your browser and require a one-time download of about 800 MB to 1.1 GB. No personal database is connected. Conversations stay in your current browser profile. Clear them in History on shared devices. Provider keys are held in the tab until reload. Selected cloud providers may receive your conversation and relevant memories, and browser dictation may use an online service. Provider limits and costs apply.

For Vapi use only a public client key for this demo's origin. Never enter a private Vapi key. A public key restricted to this public origin can be used by anyone who knows that key. Prefer the key-free device voices on shared computers.

This is a non-commercial demo. US voices use [Kokoro](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) under Apache 2.0 and [Piper](https://huggingface.co/rhasspy/piper-voices). [Kristin](https://brycebeattie.com/files/tts/) uses a single US narrator’s public-domain recordings. Maya is a mix of three Kokoro styles. Priyamvada uses [AI4Bharat](https://github.com/AI4Bharat/indicnlp_corpus) data under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Its sample is offered under that same license. Model attribution is included in the engines folder. Browser inference uses [wllama](https://github.com/ngxson/wllama), [ONNX Runtime](https://github.com/microsoft/onnxruntime) and [Piper WASM](https://github.com/diffusion-studio/piper-wasm).
