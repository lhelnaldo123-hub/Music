/* =====================================================================
   LB Music · VOICE STYLES  (pure DSP, no UI)   -> window.LBVOICE
   Load after lb-tune.js (index.html loads it right after).

   A "voice style" changes YOUR recorded voice in three honest ways:
     1. pitch  – PSOLA (lb-tune.js) moves the pitch and keeps the voice natural (no chipmunk)
     2. formant – the "size of the throat": higher = lighter / girl-like, lower = bigger / deeper man
     3. tone   – EQ, air, warmth, grit (saturation), rasp, light compression
   It does not copy any real singer. Style names only say what kind of sound you are going for.
   ===================================================================== */
(function(G){
'use strict';
const yld=()=>new Promise(r=>setTimeout(r,0));

/* st = pitch (semitones), fm = formant (semitones), low/mud/pres/sib/air = EQ dB, hp = low cut Hz,
   sat 0-1 grit, rasp 0-1 breathy rasp, comp = compressor make-up dB (0 = off), fx = suggested studio effect */
const LIST=[
 {id:'polish', g:'Nicer sound', e:'✨', l:'Polished (nicer)',       d:'Same voice, cleaner and more expensive: less mud, clearer words, a little air, even volume. Good for everyone.', st:0, fm:0, hp:80, low:0, mud:-2.5, pres:2.5, sib:-1.5, air:2.5, sat:.05, rasp:0, comp:3, fx:'Clean Studio'},
 {id:'warm',   g:'Nicer sound', e:'🔥', l:'Warm & smooth',          d:'Rounder and softer, like a good radio voice.', st:0, fm:-.5, hp:70, low:2.5, mud:-1, pres:1, sib:-2.5, air:.5, sat:.12, rasp:0, comp:3, fx:'Warm Radio'},
 {id:'airy',   g:'Nicer sound', e:'☁️', l:'Airy & close',           d:'Soft, close to the mic, breathy shine on top.', st:0, fm:0, hp:100, low:-1, mud:-2, pres:1.5, sib:-2, air:5, sat:0, rasp:.12, comp:4, fx:'Clean Studio'},

 {id:'girl',   g:'Girl voices', e:'👩', l:'Soft girl',              d:'A gentle higher voice. Best on a lower or male voice.', st:5, fm:3.5, hp:130, low:-2, mud:-2, pres:1.5, sib:-1.5, air:3.5, sat:.03, rasp:0, comp:3, fx:'Clean Studio'},
 {id:'popgirl',g:'Girl voices', e:'🌟', l:'Bright pop girl',        d:'Clear, sparkly pop-star girl sound (the bright pop-singer style).', st:6, fm:4.5, hp:140, low:-2.5, mud:-2.5, pres:3, sib:-2, air:4.5, sat:.08, rasp:0, comp:4, fx:'Big Hall'},
 {id:'sweet',  g:'Girl voices', e:'🎀', l:'Sweet & light',          d:'Very light, high and airy girl sound.', st:7.5, fm:5.5, hp:160, low:-3, mud:-2.5, pres:1, sib:-2.5, air:5, sat:0, rasp:.06, comp:3, fx:'Clean Studio'},
 {id:'soulw',  g:'Girl voices', e:'💃', l:'Soulful woman',          d:'A richer, warmer woman’s voice with body.', st:4, fm:2.5, hp:110, low:1, mud:-1, pres:2, sib:-1.5, air:2, sat:.15, rasp:.05, comp:4, fx:'Warm Radio'},

 {id:'ballad', g:'Man voices',  e:'🎸', l:'Raspy ballad man',       d:'Big, raspy, emotional pop-ballad voice (the raspy ballad-singer style).', st:0, fm:-1, hp:75, low:2, mud:-1, pres:3.5, sib:-1, air:1.5, sat:.4, rasp:.35, comp:4, fx:'Big Hall'},
 {id:'crooner',g:'Man voices',  e:'🎷', l:'Smooth deep crooner',    d:'Deep, warm and smooth.', st:-3, fm:-2.5, hp:60, low:3, mud:-.5, pres:1.5, sib:-2.5, air:0, sat:.12, rasp:0, comp:3, fx:'Warm Radio'},
 {id:'bass',   g:'Man voices',  e:'🔊', l:'Deep bass',              d:'Big low voice with weight (trap / rap / narrator).', st:-5, fm:-4, hp:55, low:4, mud:-1, pres:2, sib:-2, air:-.5, sat:.2, rasp:0, comp:4, fx:'Trap Echo'},
 {id:'rock',   g:'Man voices',  e:'🤘', l:'Gritty rock',            d:'Dirty, loud, aggressive.', st:-1.5, fm:-1, hp:90, low:1, mud:-1.5, pres:4.5, sib:-1, air:1, sat:.65, rasp:.28, comp:5, fx:'Radio Loud'},
 {id:'tenor',  g:'Man voices',  e:'🧑‍🎤', l:'High tenor',            d:'Lighter, higher male pop voice.', st:3, fm:1.5, hp:100, low:-1, mud:-2, pres:2.5, sib:-1.5, air:3.5, sat:.06, rasp:0, comp:3, fx:'Clean Studio'},
 {id:'falset', g:'Man voices',  e:'🕊️', l:'Falsetto-light',        d:'Floaty, light, high and breathy.', st:7, fm:2.5, hp:130, low:-2, mud:-2, pres:1, sib:-2, air:5, sat:0, rasp:.12, comp:3, fx:'Big Hall'},

 {id:'radio',  g:'Special',     e:'📻', l:'Old radio',              d:'Narrow, crunchy, like an old radio.', gate:.5, st:0, fm:0, hp:400, low:-8, mud:3, pres:4, sib:-4, air:-9, sat:.5, rasp:0, comp:5, fx:'Raw / Dry'},
 {id:'whisp',  g:'Special',     e:'🤫', l:'Whisper',                d:'Very soft, breathy, close and intimate.', gate:.35, st:0, fm:.5, hp:140, low:-3, mud:-2, pres:2, sib:-1, air:4, sat:0, rasp:.7, comp:6, fx:'Clean Studio'}
];
const get=id=>LIST.find(x=>x.id===id)||null;

/* ---------------- tone: EQ + compressor + grit (browser audio engine, offline) ---------------- */
async function tone(chans,sr,c){
 const n=chans[0].length,k=chans.length,oc=new OfflineAudioContext(k,n,sr),b=oc.createBuffer(k,n,sr);
 chans.forEach((a,i)=>b.copyToChannel(a,i));
 const src=oc.createBufferSource();src.buffer=b;let node=src;
 const add=x=>{node.connect(x);node=x;return x};
 const bq=(type,f,g,q)=>{const x=oc.createBiquadFilter();x.type=type;x.frequency.value=f;if(g!=null)x.gain.value=g;if(q)x.Q.value=q;return add(x)};
 bq('highpass',c.hp||70,null,.7);
 if(c.low)bq('lowshelf',150,c.low);
 if(c.mud)bq('peaking',320,c.mud,1);
 if(c.pres)bq('peaking',2800,c.pres,.9);
 if(c.sib)bq('peaking',6800,c.sib,2);
 if(c.air)bq('highshelf',9500,c.air);
 if(c.comp){const cp=oc.createDynamicsCompressor();cp.threshold.value=-26;cp.knee.value=12;cp.ratio.value=3.2;cp.attack.value=.008;cp.release.value=.16;add(cp);
  const g=oc.createGain();g.gain.value=Math.pow(10,c.comp*.5/20);add(g)}
 if(c.sat>0){const ws=oc.createWaveShaper(),N=2048,cv=new Float32Array(N),kk=1+c.sat*6,m=Math.min(1,c.sat*1.8);
  for(let i=0;i<N;i++){const x=i/(N-1)*2-1;cv[i]=(1-m)*x+m*Math.tanh(kk*x)/Math.tanh(kk)}
  ws.curve=cv;ws.oversample='2x';add(ws)}
 node.connect(oc.destination);src.start();
 const r=await oc.startRendering();
 return chans.map((_,i)=>r.getChannelData(i).slice())}

/* ---------------- rasp: a little breathy noise that follows the loudness of the voice ---------------- */
function rasp(chans,sr,amount){
 if(!(amount>0))return;
 for(const d of chans){
  let env=0,lp=0,seed=12345;const at=1-Math.exp(-1/(sr*.004)),rl=1-Math.exp(-1/(sr*.06));
  for(let i=0;i<d.length;i++){
   const a=Math.abs(d[i]);env+=(a>env?at:rl)*(a-env);
   seed=(seed*1664525+1013904223)>>>0;const nz=seed/2147483648-1;
   lp+=(nz-lp)*.3;const hp=nz-lp;                     // noise with the low end removed
   d[i]+=amount*1.4*env*hp}}}

/* ---------------- noise gate: turns down the hiss / room noise BETWEEN words and phrases (never the singing) ---------------- */
function gate(chans,sr,amt){
 if(!(amt>0))return;const n=chans[0].length,k=chans.length,F=Math.round(sr*.02),nf=Math.floor(n/F);if(nf<10)return;
 const rms=new Float32Array(nf);
 for(let f=0;f<nf;f++){let s=0;for(let c=0;c<k;c++){const d=chans[c];for(let i=f*F;i<(f+1)*F;i++)s+=d[i]*d[i]}rms[f]=Math.sqrt(s/(F*k))}
 const so=Array.from(rms).sort((a,b)=>a-b),floor=so[Math.floor(nf*.15)],loud=so[Math.floor(nf*.9)];
 if(loud<.003||loud/Math.max(floor,1e-5)<4)return;               // already clean (or silent): leave it alone
 const thr=Math.max(floor*2.2,loud*.04),lo=thr*.6,gmin=Math.pow(10,-18*amt/20),tg=new Float32Array(nf),hg=new Float32Array(nf);
 for(let f=0;f<nf;f++)tg[f]=rms[f]>=thr?1:rms[f]<=lo?gmin:gmin+(1-gmin)*(rms[f]-lo)/(thr-lo);
 for(let f=0;f<nf;f++){let m=tg[f];for(let j=1;j<=4;j++)if(f-j>=0&&tg[f-j]>m)m=tg[f-j];for(let j=1;j<=2;j++)if(f+j<nf&&tg[f+j]>m)m=tg[f+j];hg[f]=m}   // 80 ms hold + look-ahead so word starts and tails stay
 const at=1-Math.exp(-1/(sr*.005)),rl=1-Math.exp(-1/(sr*.08));let g=1;
 for(let i=0;i<n;i++){const t=hg[Math.min(nf-1,(i/F)|0)];g+=(t>g?at:rl)*(t-g);for(let c=0;c<k;c++)chans[c][i]*=g}}

function peak(chans){let p=0;for(const d of chans)for(let i=0;i<d.length;i+=2){const v=Math.abs(d[i]);if(v>p)p=v}return p}

/* ---------------- the whole style ----------------
   buf: AudioBuffer · id: style id · opt: {extra: extra semitones from the slider, shift: shiftBuf (formant mover), onProg(0-1)} */
async function process(buf,id,opt){
 opt=opt||{};const c=get(id);if(!c)return buf;
 const sr=buf.sampleRate,n=buf.length,k=buf.numberOfChannels,prog=opt.onProg||(()=>{});
 const st=c.st+(opt.extra||0),fm=c.fm;
 let chans=[];for(let i=0;i<k;i++)chans.push(buf.getChannelData(i).slice());
 const p0=peak(chans);
 const mk=()=>{const o=new AudioBuffer({length:n,numberOfChannels:k,sampleRate:sr});chans.forEach((a,i)=>o.copyToChannel(a,i));return o};

 /* 1+2: pitch with fixed formants, then move formants (pitch + formant shift together) */
 const s1=Math.max(-10,Math.min(10,st-fm));
 if(Math.abs(s1)>.05&&G.LBTUNE){
  const mix=new Float32Array(n);for(let i=0;i<k;i++){const d=chans[i];for(let j=0;j<n;j++)mix[j]+=d[j]/k}
  const det=await G.LBTUNE.analyze(mix,sr,{fmin:65,fmax:1000,onP:f=>prog(f*.4)});
  const sh=new Float32Array(det.midi.length).fill(s1);
  const out=[];
  for(let i=0;i<k;i++){out.push(await G.LBTUNE.psola(chans[i],sr,det,sh,{force:true,onP:f=>prog(.4+.3*((i+f)/k))}));await yld()}
  chans=out}
 else if(Math.abs(st-fm)>.05&&!G.LBTUNE){chans=chans} // no pitch engine loaded: skip
 if(Math.abs(fm)>.05&&opt.shift){
  const r=await opt.shift(mk(),fm,f=>prog(.7+.15*f));
  chans=[];for(let i=0;i<k;i++)chans.push(r.getChannelData(i).slice())}
 prog(.85);

 /* 3: tone */
 gate(chans,sr,c.gate==null?1:c.gate);                 // clean the noise first, THEN tone + compress (so the compressor cannot lift it)
 chans=await tone(chans,sr,c);
 rasp(chans,sr,(c.rasp||0)*.7);
 /* keep the level the singer recorded (never louder than a safe peak) */
 const p1=peak(chans);if(p1>0){const g=Math.min(p0||p1,.95)/p1;for(const d of chans)for(let i=0;i<d.length;i++)d[i]*=g}
 prog(1);
 return mk()}

G.LBVOICE={LIST,get,process};
})(typeof window!=='undefined'?window:globalThis);
