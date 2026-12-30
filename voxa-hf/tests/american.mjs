// Run after prepare.mjs. Uses the library's Node runtime for ONNX inference.
import {readFile} from 'node:fs/promises'
import {KokoroTTS} from 'kokoro-js'
import {env} from '@huggingface/transformers'
import assert from 'node:assert/strict'
const root=new URL('../public/',import.meta.url)
const original=fetch
global.self=global
global.location={origin:root.href.slice(0,-1)}
global.caches={open:async()=>undefined}
global.fetch=async(url,...args)=>String(url).startsWith('file:')?new Response(await readFile(new URL(url))):original(url,...args)
const load=KokoroTTS.from_pretrained.bind(KokoroTTS)
KokoroTTS.from_pretrained=async (id,opts)=>load(id,{...opts,device:'cpu'})
env.useBrowserCache=false
env.backends.onnx.wasm??={}
await import('../src/voice-worker.ts')
for(const speaker of ['maya','heart','bella','sarah','nicole','sky']){
 const res=await new Promise(resolve=>{global.postMessage=resolve;global.onmessage({data:{speaker,text:'Your coffee is ready.',id:1}})})
 assert.equal(res.error,undefined)
 assert.ok(res.bytes.byteLength>24000)
 console.log(speaker,res.rate,(res.bytes.byteLength/(res.rate*2)).toFixed(2),'seconds')
}
