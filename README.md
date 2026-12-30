# Voxa

## Internet par Voxa

- [Personal Voxa](https://huggingface.co/spaces/M-Mustafa-57/voxa-personal) owner ke liye hai. Hugging Face se login karein. **Open private Voxa** se nayi tab mein sign-in complete karein. Mobile aur computer par ek hi account se Neon par saved chats aur memory milengi. Pehle ka PC database alag hai.
- [Public demo](https://m-mustafa-57-voxa-voice-demo.static.hf.space/) login ke baghair khulta hai. **Try voices** se 16 samples turant sun sakte hain. Har demo sample 30 seconds se lamba hai. Doosri baar tap karne se playback rukta hai. Demo ki history aur memory us browser profile ke IndexedDB mein hain. Shared device par History clear karein. Demo keys tab reload par clear ho jaati hain.
- Online Gemma 3 1B aur Qwen3 1.7B browser mein llama.cpp se chalte hain. Pehli baar model, phir selected voice ka download hoga. Private app mein Ollama Cloud ki key bhi de sakte hain. Ismein Neon function request ko Ollama tak bhejta hai. Public demo mein on-device models ya apni Gemini aur Vapi keys use karein. Vapi origin wahi rakhein jo Settings mein dikh raha hai.
- Gemini ki 6 female voices Ollama replies ko bhi padh sakti hain. Google ko reply text jaata hai aur Gemini TTS ka quota lagta hai. PC ka purana server chal raha ho to temporary speech key ka option milega. Naye server mein saved Gemini key bhi use hoti hai.
- Gemini aur Vapi ka apna quota hai. First download aur free hardware par 2–3 second ki guarantee nahi hai. Online voice processing ke liye PC ka Python server nahi chahiye.

Web source aur private API `voxa-hf` mein hain. Private build ke liye `npm run build` aur public demo ke liye `npm run demo` use karein. `prepare.mjs` web assets taiyar karta hai. Private app ke chhote samples `samples.py` se bante hain. Public demo ke liye desktop Python environment mein `voxa-hf/demo_samples.py` chalaayein. Sirf ek voice ka sample banana ho to uski ID dein, jaise `demo_samples.py nova`. River Expressive ka sample banane ke liye pehle `voxa-hf` mein `npm run demo` aur phir `node tests/american.mjs --expressive` chalaayein. Yeh browser waale speech worker ko use karta hai. `publish.py --demo` sirf public output bhejta hai. Personal API ya credentials usmein shamil nahi honi chahiye.

Voxa aapka personal voice assistant hai. Default language English hai. Hindi, Hinglish, Urdu aur Auto bhi chun sakte hain. Voice menu mein sirf female voices hain.

## Shuru kaise karein

1. Windows mein **Start Voxa.cmd** par double-click karein. [Voxa kholein](http://127.0.0.1:4317/). Chrome ya Edge use karein.
2. **Settings** mein ek provider chunein. Neeche uska setup diya hai.
3. **Save settings** dabayein. Mic button ya Space se call shuru karein. Browser jab pooche tab microphone allow karein.
4. “Mera naam Riya hai” bolkar dekhein. Call khatam karke **Memory** mein naam dekhein. Agli call mein poochhein “Mera naam kya hai?”

Message type karke Enter dabayein. Speaker on ho to jawab sunai dega. Typed chat mein mic shuru karne ke liye mic button dabayein. Gemini aur Ollama mein **Stop reply** se jawab beech mein rok sakte hain. Speaker ka echo sun kar awaaz na kate isliye jawab ke dauran mic input roka jaata hai. Red phone button call khatam karta hai.

Timer ke saath dikhne wala number pehli awaaz tak ka approximate waqt hai. Pehle typed message mein connection ka waqt bhi shamil hai. Gemini Live mein voice ke liye mic par aakhri detected speech se playback tak ka waqt dikhaya jaata hai. Ollama mein browser ki speech recognition ka waqt shamil nahi hai. Device, network, model aur service load ka farq padta hai.

## Is PC par local setup

- **Settings → Ollama** mein Gemma 3 1B aur Qwen3 1.7B available hain. Tez English replies ke liye Gemma 3 1B aur Amy chun sakte hain. **Play sample** se awaaz sun kar setting save karein. Cloud key ki zaroorat nahi hai.
- **Amy** tez American English option hai. **Heart, Bella, Sarah, Nicole aur Sky** [Kokoro](https://k2-fsa.github.io/sherpa/onnx/tts/all/Chinese-English/kokoro-multi-lang-v1_0.html) ki US voices hain. **Priyamvada** Hindi voice hai. Auto mode mein English ke liye Amy, Hindi aur Hinglish ke liye Priyamvada select hoti hai. Urdu ke liye matching female system voice chahiye.
- Python 3.14, Sherpa-ONNX aur NumPy local audio banate hain. Amy, Kristin aur Priyamvada Piper models hain. Naye PC par [Kristin ka Sherpa model](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-kristin-medium.tar.bz2) extract karke `runtime/vits-piper-en_US-kristin-medium` folder rakhein. Inke model cards aur Kokoro ka license `runtime` mein rakhe hain. Priyamvada ke training data ka license non-commercial hai. Native Gemini apni audio stream karta hai. Gemini mein local voice select karne par Python uska transcript padhta hai. Yeh preference isi browser mein rehti hai.
- Windows launcher portable Ollama ko `127.0.0.1:11434` aur Python voice service ko `127.0.0.1:4318` par start karta hai. App `127.0.0.1:4317` par khulti hai. `runtime` ke models aur Python environment D drive par hain aur Git mein include nahi hain. Is folder ko delete karne se local models hat jaayenge. Python packages `server/requirements.txt` mein hain.
- Speed PC load, model, speech recognition, network aur context par depend karti hai. 2–3 second pehle audio ka target hai. Cold start mein zyada time lag sakta hai.

### Gemini Live

- [Google AI Studio se key lein](https://aistudio.google.com/apikey). Key sirf **Settings → Gemini → Gemini API key** mein daalein. **Test connection** models ki list check karta hai. Live audio ka actual test mic se hota hai.
- Natural voice ke liye Leda, Aoede ya Sulafat try karein. Model ko Automatic par chhod sakte hain. [Gemini Live](https://ai.google.dev/gemini-api/docs/live) mein native voice use karne se extra speech processing ki zaroorat nahi hoti.
- Key default mein server band hone tak rehti hai. Windows par **Remember key on this PC** use karne se key Windows DPAPI ke through aapke user account ke liye encrypt karke store hoti hai. Server environment mein `GEMINI_API_KEY` bhi de sakte hain.
- Agar model ya quota error aaye, **Test connection** dobara chala kar available Live model chunein aur apne Google project ka quota check karein.

### Vapi aur Savannah

**Maya** Kokoro ki teen American female voice styles ka local mix hai. Gemini aur Ollama mein ek jaisi awaaz ke liye **Maya** use karein. Voice isi PC par banti hai. Original Vapi Savannah alag option hai. Vapi se insufficient credits ki pehchaani hui error milne par app local Ollama aur Maya par switch karne ki koshish karti hai. Last message dobara bhejna hoga. Manual switch ke liye **Local · Maya** dabayein.

- [Voxa mein Savannah kholein](http://127.0.0.1:4317/?voice=savannah). Official sample bina call kiye sun sakte hain. [Vapi library](https://dashboard.vapi.ai/library/voice) ki American English female voice **Savannah v2** default hai.
- [Vapi API Keys](https://dashboard.vapi.ai/org/api-keys) mein **Public API keys** se key lein. Private key kabhi na daalein. Built-in assistant ke liye allowed origin `http://127.0.0.1:4317` rakhein, Transient Assistant on karein aur Allowed Assistants khaali rakhein. [Vapi key settings](https://docs.vapi.ai/security-and-privacy/api-keys).
- Public key paste karke **Use Savannah** dabayein. Assistant ID optional hai. Khaali chhodne par har web call ke liye temporary assistant banta hai. Vapi par Gemini 3.1 Flash Lite aur Deepgram Nova 3 use hote hain. Web call par Vapi charges lag sakte hain. Red phone se call band karein.
- Pehle connection mein kuch seconds lag sakte hain. **Connect** se mic band rakh kar call shuru kar sakte hain. **Type and listen** aane par send karein ya mic on karein. Har reply ke baad reconnect karne ki zaroorat nahi hai. Vapi credits connected call par lagte hain, page kholne se call shuru nahi hoti.
- Apna Assistant ID dene par [Savannah](https://docs.vapi.ai/providers/voice/vapi-voices) ka voice override bheja jaata hai. Iske liye key par assistant overrides allow hone chahiye. Dono modes mein app Vapi call recording off rakhne ki request bhejti hai. [Assistant overrides ka guide](https://docs.vapi.ai/assistants/assistant-overrides).
- Vapi assistant ke client messages mein `transcript` aur `speech-update` enable rakhein. Hindi ya Urdu ke liye compatible multilingual transcriber aur assistant instructions set karein. Local history ke liye Voxa ko final transcripts milna zaroori hai. Vapi ka assistant apna model use karta hai.
- Gemini ki API key aur Ollama se Vapi ki Savannah unlock nahi hoti.

### Naye PC par Ollama

1. [Ollama for Windows](https://ollama.com/download/windows) install karke chalaayein. Agar koi chat model installed nahi hai, PowerShell mein `ollama pull qwen3:4b` chala sakte hain. Download size aur speed model par depend karte hain.
2. **Settings → Ollama → Refresh models** dabayein. Installed model aur browser voice chunein. App `http://127.0.0.1:11434` use karti hai.
3. [Ollama jawab stream karta hai](https://docs.ollama.com/capabilities/streaming). Speech recognition browser deta hai. English ke liye US English recognition use hota hai. Agar local voice models install nahi hain, app matching female browser voice dhoondhegi. Is mode mein bolne ke liye assistant ka jawab khatam hone dein ya **Stop reply** dabayein.

## Personal database aur learning

- **History** mein conversation ka text, time aur provider save hote hain. Conversation kholkar JSON export ya delete kar sakte hain. Voxa raw microphone audio file save nahi karti. Voice transcript galat ya adhura ho sakta hai, khaas kar agar call jaldi band ho jaaye.
- **Memory** on ho to user ke messages se naam, pasand aur kuch aur details automatically save hoti hain. “Yaad rakhna …” keh sakte hain ya manually bhi add kar sakte hain.
- Har eligible user message se ek chhota local model paas mein aaye shabdon ke associations seekhta hai. Isse purani related baatein dhoondhne mein madad milti hai. Auto language recent use se adjust hoti hai. Ollama har sawaal ke liye aur Gemini zaroorat par purani baatein search kar sakta hai. Vapi ko call start par context milta hai. Base Gemini, Ollama ya Vapi model ke weights change nahi hote.
- **Memory off** se nayi learning aur purani baaton ka automatic use rukta hai. History phir bhi save hoti hai. **Reset memory** saved details, search index aur learned associations clear karta hai. **History** se chat delete karne par usse judi learning bhi hat jaati hai.
- `data/voxa.sqlite` ek single-user local database hai. Transcripts encrypted nahi hain. Is folder ko private rakhein. Agar backup lena ho to server band karke poora `data` folder copy karein. Ismein credentials aur personal data ho sakte hain. Password ya OTP conversation mein share na karein.
- Google aur Vapi calls mein audio aur enabled memory ka relevant context selected service ko jaata hai. Provider apne rules ke hisaab se data rakh sakta hai aur charges laga sakta hai. Local history delete karne se provider ka record delete nahi hota. Ollama ke browser speech features bhi internet use kar sakte hain. Sirf local text processing ke liye local Ollama model, keyboard aur muted speaker use karein.

## Development

Node.js 24 ya newer chahiye. Dependencies aur build pehle se available hon to launcher seedha start hota hai. Fresh checkout mein project folder se ye commands chalaayein.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd test
npm.cmd start
```

Server sirf IPv4 loopback par sunta hai. Isse public network par expose na karein. Server console mein Ctrl+C se band hota hai. Source files edit karne ke baad build dobara chalaayein aur server restart karein. Automated tests isolated SQLite databases, synthetic audio packets aur simulated provider responses use karte hain. Live calls ke liye apna setup chahiye.

## Online release

Web app ka code `voxa-hf/src` mein hai. [Public demo](https://m-mustafa-57-voxa-voice-demo.static.hf.space/) mein **Try voices** se sabhi 16 samples sun sakte hain. **River Expressive** original River ki awaaz mein aapki baat aur jawab ke lafzon se lehja, speed, zor aur pauses badalti hai. Aam baat mein River apni normal speed par bolti hai. Khushkhabri, train chhootne ki jaldi, udaasi aur tasalli ke examples demo mein message ke saath dikhte hain. Browser input ke lafzon se situation samajhta hai. Kabhi kabhi tone ka andaaza galat ho sakta hai. [Kristin](https://brycebeattie.com/files/tts/) ek US narrator ki public-domain recordings par trained Piper voice hai. Demo mein Nova, Jessica, River, Alloy, Aoede aur Kore ke liye **New** label hai. Nicole ka tone soft hai aur Sky ka halka hai. Dono poore phrases bolti hain. Chat history isi browser mein rehti hai.

`MustafaDev-MD/ai-voice` ke `main` par push karne se [GitHub Actions](https://github.com/MustafaDev-MD/ai-voice/actions/workflows/deploy.yml) tests ke baad dono web builds alag Hugging Face Spaces par publish karta hai. Publish job OIDC use karti hai. API keys, history aur database files Git mein na daalein. Private Neon function aur database migrations alag deploy hote hain. Desktop code ke changes ke liye local build bhi chalayein.

