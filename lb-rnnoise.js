/* =====================================================================
   LB Music · NOISE REMOVER (RNNoise)   — add-on, loaded from lb-addons.json
   Cleans your voice WHILE YOU RECORD in Song Lab, so hiss, fan, room noise
   and background sounds never get into the take.
   Uses RNNoise (@sapphi-red/web-noise-suppressor) from the jsDelivr CDN.
   First use needs internet (the files are small); if it cannot load, the app
   simply records normally. On / Off switch is on the Song Lab page.
   ===================================================================== */
(()=>{
if(window.__lbRn)return;window.__lbRn=1;
const V='0.4.2',CDN='https://cdn.jsdelivr.net/npm/@sapphi-red/web-noise-suppressor@'+V+'/',
 LIB=CDN+'+esm',                         // ready-made ES module (loadRnnoise, RnnoiseWorkletNode)
 WORKLET=CDN+'dist/rnnoise/workletProcessor.js',
 WASM=CDN+'dist/rnnoise.wasm',WASM_SIMD=CDN+'dist/rnnoise_simd.wasm';
const note=t=>{try{typeof toast==='function'&&toast(t)}catch(e){}};
const isOn=()=>{try{return(LS('clean',null)||{}).rn!==false}catch(e){return true}};
let lib=null,wasm=null,loading=null,failed=false;const done=new WeakSet();

function load(){
 if(wasm)return Promise.resolve();
 return loading||(loading=(async()=>{
  lib=await import(LIB);
  wasm=await lib.loadRnnoise({url:WASM,simdUrl:WASM_SIMD});
 })().catch(e=>{loading=null;throw e}))}

/* returns an AudioWorkletNode to put between the mic and the recorder, or null (= record normally) */
async function make(ctx){
 if(!isOn()||failed)return null;
 if(!ctx.audioWorklet)return null;
 if(Math.abs(ctx.sampleRate-48000)>1){console.warn('RNNoise needs 48 kHz, got',ctx.sampleRate);note('Noise remover needs the app restarted once');return null}
 try{
  await load();
  if(!done.has(ctx)){
   const r=await fetch(WORKLET);if(!r.ok)throw new Error('worklet '+r.status);
   const u=URL.createObjectURL(new Blob([await r.text()],{type:'text/javascript'}));
   await ctx.audioWorklet.addModule(u);done.add(ctx)}
  return new lib.RnnoiseWorkletNode(ctx,{maxChannels:1,wasmBinary:wasm})
 }catch(e){
  failed=true;console.warn('lb-rnnoise off',e);
  note('Noise remover could not load (check internet). Recording normally.');
  return null}}

window.LBRN={on:isOn,make,preload:()=>{if(isOn())load().catch(()=>{})}};
setTimeout(()=>window.LBRN.preload(),2500);          // warm up in the background so the first recording is not delayed

/* ---- On / Off switch, shown on the Song Lab page above "Lite mode" ---- */
function card(){
 const lab=document.getElementById('lab');if(!lab||document.getElementById('lbRnCard'))return;
 const lite=lab.querySelector('[data-lite]');if(!lite)return;
 const on=isOn(),d=document.createElement('div');d.className='lc';d.id='lbRnCard';
 d.innerHTML='<b>🎧 Noise remover (AI)</b><p class="mut" style="margin:6px 0">Removes background noise from your voice while you record. Best with headphones on, so the beat does not leak into the mic. Switching restarts the app once.</p><div class="chips" style="margin:10px 0 0"><button class="chip'+(on?' on':'')+'" data-n="1">On</button><button class="chip'+(on?'':' on')+'" data-n="0">Off</button></div>';
 (lite.closest('label')||lite).insertAdjacentElement('beforebegin',d)}
document.addEventListener('click',e=>{
 const b=e.target.closest('#lbRnCard [data-n]');if(!b)return;
 const v=b.dataset.n==='1';if(v===isOn())return;
 try{SV('clean',Object.assign({},LS('clean',null)||{},{rn:v}))}catch(x){}
 b.parentNode.querySelectorAll('.chip').forEach(c=>c.classList.toggle('on',c===b));
 note(v?'Noise remover ON — restarting…':'Noise remover OFF — restarting…');
 setTimeout(()=>location.reload(),1100)});
try{const lab=document.getElementById('lab');if(lab){new MutationObserver(card).observe(lab,{childList:true,subtree:true});card()}}catch(e){}
})();
