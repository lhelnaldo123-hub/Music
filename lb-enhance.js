/* =====================================================================
   LB Music · VOCAL ENHANCER (add-on)  ->  window.LBENH
   Load AFTER lb-tune.js and lb-vocal.js:  <script src="lb-enhance.js"></script>
   A separate "Vocal enhancer" card appears under the recording. Every control is
   a real processor; a control at 0 (or Low-cut at its minimum) is OFF and does
   nothing. Presets only set the sliders, you can change every one afterwards.

   Signal order:  low-cut -> noise reduction -> breath control -> de-esser ->
                  parametric EQ -> warmth/saturation -> compressor -> presence + air ->
                  doubling -> reverb + delay (added) -> loudness match to your original.
   The loudness match means Before/After (Undo) are level-fair: "better" is not just "louder".
   Not included on purpose: formant shift and stereo widening (takes are mono; no honest
   high-quality formant shifter is available without a large library).
   ===================================================================== */
(function(G){
'use strict';
const yld=()=>new Promise(r=>setTimeout(r,0)),dB=x=>Math.pow(10,x/20),cl=(v,a,b)=>Math.max(a,Math.min(b,v));

/* ---------- biquads (RBJ) ---------- */
function bqc(type,f,sr,g,Q){
 f=cl(f,10,sr*.45);const A=Math.pow(10,(g||0)/40),w=2*Math.PI*f/sr,c=Math.cos(w),s=Math.sin(w),al=s/(2*(Q||.707)),sA=2*Math.sqrt(A)*al;let b0,b1,b2,a0,a1,a2;
 if(type==='hp'){b0=(1+c)/2;b1=-(1+c);b2=b0;a0=1+al;a1=-2*c;a2=1-al}
 else if(type==='lp'){b0=(1-c)/2;b1=1-c;b2=b0;a0=1+al;a1=-2*c;a2=1-al}
 else if(type==='peak'){b0=1+al*A;b1=-2*c;b2=1-al*A;a0=1+al/A;a1=-2*c;a2=1-al/A}
 else if(type==='hs'){b0=A*((A+1)+(A-1)*c+sA);b1=-2*A*((A-1)+(A+1)*c);b2=A*((A+1)+(A-1)*c-sA);a0=(A+1)-(A-1)*c+sA;a1=2*((A-1)-(A+1)*c);a2=(A+1)-(A-1)*c-sA}
 else{b0=A*((A+1)-(A-1)*c+sA);b1=2*A*((A-1)-(A+1)*c);b2=A*((A+1)-(A-1)*c-sA);a0=(A+1)+(A-1)*c+sA;a1=-2*((A-1)+(A+1)*c);a2=(A+1)+(A-1)*c-sA}
 return[b0/a0,b1/a0,b2/a0,a1/a0,a2/a0]}
function bq(x,c){const n=x.length,y=new Float32Array(n),[b0,b1,b2,a1,a2]=c;let x1=0,x2=0,y1=0,y2=0;
 for(let i=0;i<n;i++){const v=x[i],o=b0*v+b1*x1+b2*x2-a1*y1-a2*y2;x2=x1;x1=v;y2=y1;y1=o;y[i]=o}return y}

/* ---------- FFT ---------- */
function fft(re,im){const n=re.length;for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}}
 for(let l=2;l<=n;l<<=1){const a=-2*Math.PI/l,wr0=Math.cos(a),wi0=Math.sin(a);for(let i=0;i<n;i+=l){let wr=1,wi=0;for(let k=0;k<l/2;k++){const p=i+k,q=p+l/2,vr=re[q]*wr-im[q]*wi,vi=re[q]*wi+im[q]*wr;re[q]=re[p]-vr;im[q]=im[p]-vi;re[p]+=vr;im[p]+=vi;const t=wr*wr0-wi*wi0;wi=wr*wi0+wi*wr0;wr=t}}}}

/* ---------- noise reduction: spectral gate, noise profile from the quietest 10% of the take ---------- */
async function denoise(x,sr,amt,o){
 const N=1024,H=256,n=x.length,out=new Float32Array(n),win=new Float64Array(N);for(let i=0;i<N;i++)win[i]=.5-.5*Math.cos(2*Math.PI*i/N);
 const nf=Math.max(0,Math.floor((n-N)/H)+1);if(nf<8)return x;
 const en=new Float32Array(nf);for(let f=0;f<nf;f++){let e=0;for(let i=0;i<N;i+=4){const v=x[f*H+i];e+=v*v}en[f]=e}
 const idx=Array.from(en.keys()).sort((a,b)=>en[a]-en[b]).slice(0,Math.max(4,Math.floor(nf*.1))),K=N/2+1,nm=new Float64Array(K),re=new Float64Array(N),im=new Float64Array(N);
 for(const f of idx){for(let i=0;i<N;i++){re[i]=x[f*H+i]*win[i];im[i]=0}fft(re,im);for(let k=0;k<K;k++)nm[k]+=Math.hypot(re[k],im[k])/idx.length}
 const floor=dB(-(8+amt*22)),beta=1+amt*1.6,prev=new Float64Array(K).fill(1),g=new Float64Array(K),wsum=new Float32Array(n);
 for(let f=0;f<nf;f++){
  if(o&&o.ctl&&o.ctl.cancel)throw new Error('cancelled');
  const b=f*H;for(let i=0;i<N;i++){re[i]=x[b+i]*win[i];im[i]=0}fft(re,im);
  for(let k=0;k<K;k++){const m=Math.hypot(re[k],im[k])+1e-12;g[k]=Math.max(floor,1-beta*nm[k]/m)}
  for(let k=1;k<K-1;k++){const s=(g[k-1]+2*g[k]+g[k+1])/4;g[k]=Math.max(s,prev[k]*.75);}          // smoothing: no "musical noise" warble
  for(let k=0;k<K;k++){prev[k]=g[k];re[k]*=g[k];im[k]*=g[k];if(k>0&&k<N/2){re[N-k]=re[k];im[N-k]=-im[k]}}
  for(let k=0;k<N;k++)im[k]=-im[k];fft(re,im);                                                       // inverse via conjugate trick
  for(let i=0;i<N;i++){out[b+i]+=re[i]/N*win[i];wsum[b+i]+=win[i]*win[i]}
  if((f&255)===0){o&&o.onP&&o.onP(f/nf);await yld()}}
 for(let i=0;i<n;i++)out[i]=wsum[i]>1e-3?out[i]/wsum[i]:x[i];return out}

/* ---------- breath control: unvoiced, quiet frames get turned down (uses the LBTUNE pitch/voicing analysis) ---------- */
async function breath(x,sr,amt,o){
 if(!G.LBTUNE)return x;const det=await G.LBTUNE.analyze(x,sr,{ctl:o&&o.ctl}),hs=det.hopS,n=x.length,fr=new Float32Array(det.n);
 for(let f=0;f<det.n;f++){const a=Math.max(0,det.c0+f*hs-(hs>>1)*2),b=Math.min(n,a+hs*2);let e=0,c=0;for(let i=a;i<b;i+=2){e+=x[i]*x[i];c++}fr[f]=Math.sqrt(e/Math.max(1,c))}   // full-band level (the pitch tracker's copy has no highs)
 const vr=[];for(let f=0;f<det.n;f++)if(!isNaN(det.midi[f]))vr.push(fr[f]);if(vr.length<5)return x;
 vr.sort((a,b)=>a-b);const p90=vr[Math.floor(vr.length*.9)],lim=p90*.12,tg=dB(-amt*14),y=new Float32Array(n),tgt=new Float32Array(det.n);
 for(let f=0;f<det.n;f++)tgt[f]=(isNaN(det.midi[f])&&fr[f]<lim&&fr[f]>p90*.003)?tg:1;      // unvoiced AND much quieter than the singing = breath (louder "s" / "t" are left alone)
 const a=1-Math.exp(-1/(sr*.012));let gn=1;
 for(let i=0;i<n;i++){const f=Math.min(det.n-1,Math.max(0,Math.round((i-det.c0)/hs))),t=tgt[f];gn+=(t-gn)*a;y[i]=x[i]*gn}
 return y}

/* ---------- de-esser (5.5 kHz band detector, smooth high-shelf cut) ---------- */
function deess(x,sr,amt){
 const n=x.length,out=new Float32Array(n),w0=2*Math.PI*5500/sr,cs=Math.cos(w0),al=Math.sin(w0)/(2*.7071),a0=1+al,
  b0=(1+cs)/2/a0,b1=-(1+cs)/a0,b2=b0,a1=-2*cs/a0,a2=(1-al)/a0,lpA=1-Math.exp(-2*Math.PI*6500/sr);
 let x1=0,x2=0,y1=0,y2=0,u1=0,u2=0,v1=0,v2=0,lp=0,eh=0,ex=0,g=1;
 const k=ms=>Math.exp(-1/(sr*ms/1000)),eA=k(1),eR=k(30),gA=k(1.5),gR=k(45),TH=.28,MIN=1-amt*.78;
 for(let i=0;i<n;i++){const s=x[i];
  const t=b0*s+b1*x1+b2*x2-a1*y1-a2*y2;x2=x1;x1=s;y2=y1;y1=t;
  const h=b0*t+b1*u1+b2*u2-a1*v1-a2*v2;u2=u1;u1=t;v2=v1;v1=h;
  const ah=h<0?-h:h,as=s<0?-s:s;eh=ah>eh?ah+(eh-ah)*eA:ah+(eh-ah)*eR;ex=as>ex?as+(ex-as)*eA:as+(ex-as)*eR;
  const r=ex>.004?eh/ex:0,tg=r>TH?Math.max(MIN,TH/r):1;g=tg<g?tg+(g-tg)*gA:tg+(g-tg)*gR;
  lp+=lpA*(s-lp);out[i]=lp+g*(s-lp)}
 return out}

/* ---------- saturation (2x oversampled tanh with slight even-harmonic bias = tube-like warmth) ---------- */
function saturate(x,amt){
 const n=x.length,y=new Float32Array(n),d=1+amt*3.5,b=.12*amt,off=Math.tanh(d*b),norm=1/d;let prev=x[0]||0,dc=0;
 for(let i=0;i<n;i++){const v=x[i],m=(prev+v)*.5;
  const a=(Math.tanh(d*(m+b))-off)*norm*.5,c=(Math.tanh(d*(v+b))-off)*norm*.5,w=(a+c);
  const o=v*(1-amt*.85)+w*(amt*.85)*1;dc+=(o-dc)*.0005;y[i]=o-dc;prev=v}
 return y}

/* ---------- compressor (soft knee, program-dependent release) ---------- */
function compress(x,sr,amt){
 const n=x.length,y=new Float32Array(n),thr=-14-amt*18,ratio=1.5+amt*4.5,knee=6,aA=Math.exp(-1/(sr*.006)),aR=Math.exp(-1/(sr*.12));
 let env=0,gr=0;
 for(let i=0;i<n;i++){const a=Math.abs(x[i]);env=a>env?a+(env-a)*aA:a+(env-a)*.9995;
  const l=20*Math.log10(env+1e-9),o=l-thr;let c;
  if(o<=-knee/2)c=0;else if(o>=knee/2)c=o*(1-1/ratio);else{const t=o+knee/2;c=(1-1/ratio)*t*t/(2*knee)}
  gr=c>gr?c+(gr-c)*aA:c+(gr-c)*aR;y[i]=x[i]*dB(-gr)}
 return y}

/* ---------- doubling: two slightly moving, delayed copies ---------- */
function doubler(x,sr,amt){
 const n=x.length,y=new Float32Array(n);[[.017,.31,.0025],[.026,.43,.003]].forEach(([dt,fq,dp])=>{
  for(let i=0;i<n;i++){const p=i-(dt+dp*Math.sin(2*Math.PI*fq*i/sr))*sr,j=Math.floor(p),fr=p-j,v=j>=0&&j+1<n?x[j]*(1-fr)+x[j+1]*fr:0;y[i]+=v*amt*.45}});
 for(let i=0;i<n;i++)y[i]+=x[i];return y}

/* ---------- reverb (Freeverb-style combs + allpass; wet is level-calibrated to the dry) ---------- */
function reverbWet(x,sr,size){
 const k=sr/44100,cd=[1116,1188,1277,1356,1422,1491,1557,1617].map(v=>Math.round(v*k)),ad=[556,441,341,225].map(v=>Math.round(v*k)),
  fb=.74+size*.13,damp=.35,n=x.length,y=new Float32Array(n);
 // pre-filter: no low mud into the reverb
 const hp=bq(x,bqc('hp',300,sr,0,.707)),cb=cd.map(l=>({b:new Float32Array(l),i:0,s:0}));const al=ad.map(l=>({b:new Float32Array(l),i:0}));
 for(let i=0;i<n;i++){const inp=hp[i]*.15;let s=0;
  for(const c of cb){const v=c.b[c.i];c.s=v*(1-damp)+c.s*damp;c.b[c.i]=inp+c.s*fb;if(++c.i>=c.b.length)c.i=0;s+=v}
  for(const a of al){const v=a.b[a.i],o=-s+v;a.b[a.i]=s+v*.5;if(++a.i>=a.b.length)a.i=0;s=o}
  y[i]=s}
 return y}
/* ---------- delay (filtered feedback echo) ---------- */
function delayWet(x,sr,ms){
 const n=x.length,L=Math.max(1,Math.round(sr*ms/1000)),buf=new Float32Array(L),y=new Float32Array(n);let p=0,lp=0;
 for(let i=0;i<n;i++){const v=buf[p];lp+=(v-lp)*.35;y[i]=v;buf[p]=x[i]+lp*.32;if(++p>=L)p=0}return y}

const rms=(x,a,b)=>{let s=0,c=0;for(let i=a;i<b;i+=2){s+=x[i]*x[i];c++}return Math.sqrt(s/Math.max(1,c))};
function activeRms(x,n){let e=[],W=2048;for(let i=0;i+W<=n;i+=W)e.push(rms(x,i,i+W));if(!e.length)return rms(x,0,n);const t=Math.max(...e)*.1;let s=0,c=0;for(const v of e)if(v>=t){s+=v*v;c++}return Math.sqrt(s/Math.max(1,c))}

/* ---------- parameters ---------- */
/* [key, label, min, max, unit, default(0 = off)] */
const CTRL=[
 ['lc','Low-cut',20,300,' Hz',20,'Low-cut (20 = off)'],
 ['nr','Noise reduction',0,100,'%',0],['br','Breath control',0,100,'%',0],['ds','De-esser',0,100,'%',0],
 ['ef','EQ frequency',100,8000,' Hz',1000],['eg','EQ gain',-12,12,' dB',0],['eq','EQ width (Q)',3,40,'',10],
 ['wm','Warmth / saturation',0,100,'%',0],['cp','Compression',0,100,'%',0],
 ['pr','Presence (3.5 kHz)',-6,6,' dB',0],['ai','Air (12 kHz)',-6,6,' dB',0],
 ['db','Vocal doubling',0,100,'%',0],['rv','Reverb',0,100,'%',0],['dl','Delay',0,100,'%',0],['dt','Delay time',80,600,' ms',280]];
const DEF={};CTRL.forEach(c=>DEF[c[0]]=c[5]);
const GROUPS=[['Clean up',['lc','nr','br','ds']],['Tone',['ef','eg','eq','wm','pr','ai']],['Dynamics',['cp']],['Space',['db','rv','dl','dt']]];
const P=(o)=>Object.assign({},DEF,o);
const PRESETS={
 'Natural Studio':P({lc:80,nr:30,br:20,ds:30,cp:25,pr:1,ai:1,rv:10}),
 'Sweet Female Vocal':P({lc:120,nr:30,br:25,ds:45,ef:300,eg:-2,eq:10,cp:35,pr:1.5,ai:3,db:20,rv:22,dl:8,dt:300}),
 'Warm Male Vocal':P({lc:70,nr:30,br:20,ds:25,ef:220,eg:2,eq:8,wm:30,cp:40,pr:1,ai:1,rv:12}),
 'Afrobeats Vocal':P({lc:100,nr:30,br:20,ds:35,ef:250,eg:-2,eq:10,wm:20,cp:45,pr:2,ai:2.5,db:35,rv:18,dl:18,dt:320}),
 'Ghanaian Highlife':P({lc:90,nr:25,br:15,ds:30,ef:3000,eg:1.5,eq:8,wm:25,cp:35,pr:1,ai:1.5,db:25,rv:20,dl:10,dt:260}),
 'Gospel Vocal':P({lc:80,nr:25,br:15,ds:30,ef:200,eg:1.5,eq:8,wm:20,cp:40,pr:1.5,ai:2,db:30,rv:32,dl:10,dt:300}),
 'R&B Vocal':P({lc:90,nr:30,br:25,ds:40,ef:250,eg:-1.5,eq:10,wm:25,cp:40,pr:1,ai:3,db:30,rv:24,dl:16,dt:340}),
 'Rap Vocal':P({lc:110,nr:35,br:35,ds:40,ef:250,eg:-2.5,eq:10,wm:20,cp:60,pr:2.5,ai:1,db:15,rv:6,dl:12,dt:180}),
 'Hiplife Vocal':P({lc:100,nr:30,br:30,ds:40,ef:300,eg:-2,eq:10,wm:20,cp:55,pr:2,ai:1.5,db:20,rv:12,dl:14,dt:240}),
 'Afro-fusion Vocal':P({lc:95,nr:30,br:20,ds:35,ef:260,eg:-1.5,eq:10,wm:25,cp:45,pr:1.5,ai:2.5,db:30,rv:22,dl:16,dt:330}),
 'Drill Vocal':P({lc:120,nr:40,br:40,ds:45,ef:300,eg:-3,eq:10,wm:30,cp:65,pr:2.5,ai:0,db:10,rv:5,dl:10,dt:200}),
 'Acoustic Vocal':P({lc:75,nr:20,br:10,ds:25,ef:180,eg:1,eq:8,wm:10,cp:20,pr:0.5,ai:1.5,rv:20})};

/* ---------- full chain ---------- */
async function enhance(x,sr,p,o){
 o=o||{};p=Object.assign({},DEF,p);const ctl=o.ctl||{},step=(t,f)=>{o.onS&&o.onS(t)},n0=x.length;let y=x,any=false;
 const chk=()=>{if(ctl.cancel)throw new Error('cancelled')};
 if(p.lc>25){step('Low-cut…');y=bq(y,bqc('hp',p.lc,sr,0,.707));any=true;chk()}
 if(p.nr>0){step('Noise reduction…');y=await denoise(y,sr,p.nr/100,{ctl,onP:q=>o.onS&&o.onS('Noise reduction '+Math.round(q*100)+'%')});any=true;chk()}
 if(p.br>0){step('Breath control…');y=await breath(y,sr,p.br/100,{ctl});any=true;chk();await yld()}
 if(p.ds>0){step('De-esser…');y=deess(y,sr,p.ds/100);any=true;await yld();chk()}
 if(Math.abs(p.eg)>=.1){step('EQ…');y=bq(y,bqc('peak',p.ef,sr,p.eg,p.eq/10));any=true}
 if(p.wm>0){step('Warmth…');y=saturate(y,p.wm/100);any=true;await yld();chk()}
 if(p.cp>0){step('Compression…');y=compress(y,sr,p.cp/100);any=true;await yld();chk()}
 if(Math.abs(p.pr)>=.1){y=bq(y,bqc('peak',3500,sr,p.pr,.8));any=true}
 if(Math.abs(p.ai)>=.1){y=bq(y,bqc('hs',12000,sr,p.ai,.7));any=true}
 if(p.db>0){step('Doubling…');y=doubler(y,sr,p.db/100);any=true;await yld();chk()}
 const dry=y;let tail=0,out=y;
 if(p.rv>0||p.dl>0){tail=Math.round(sr*(p.rv>0?1.8:0)+(p.dl>0?p.dt/1000*5*sr:0));tail=Math.min(tail,Math.round(sr*3.5));
  const ext=new Float32Array(n0+tail);ext.set(dry);out=new Float32Array(n0+tail);out.set(dry);const dr=activeRms(dry,n0)||1e-6;
  if(p.rv>0){step('Reverb…');const w=reverbWet(ext,sr,.5),wr=activeRms(w,n0)||1e-6,g=dr/wr*.55*(p.rv/100);for(let i=0;i<out.length;i++)out[i]+=w[i]*g;await yld();chk()}
  if(p.dl>0){step('Delay…');const w=delayWet(ext,sr,p.dt),g=.55*(p.dl/100);for(let i=0;i<out.length;i++)out[i]+=w[i]*g}
  any=true}
 if(!any)return{y:x,gainDb:0,changed:false};
 /* loudness match to the original (speech-active RMS), then never exceed -0.2 dBFS */
 const a0=activeRms(x,n0),a1=activeRms(out,n0);let gn=a1>1e-9?cl(a0/a1,.2,5):1,pk=0;
 const r=new Float32Array(out.length);for(let i=0;i<out.length;i++){const v=out[i]*gn;r[i]=v;const a=v<0?-v:v;if(a>pk)pk=a}
 if(pk>.977){const s=.977/pk;for(let i=0;i<r.length;i++)r[i]*=s;gn*=s}
 return{y:r,gainDb:20*Math.log10(gn),changed:true}}

G.LBENH={CTRL,DEF,PRESETS,enhance,bq,bqc,denoise,breath,deess,saturate,compress,doubler,reverbWet,delayWet,activeRms};
if(typeof module!=='undefined'&&module.exports)module.exports=G.LBENH;

/* =====================================================================  UI  */
if(typeof document==='undefined'||!G.LBREC||G.__lbEnh)return;G.__lbEnh=1;
const $=s=>document.querySelector(s);
let S=Object.assign({pre:'Natural Studio',v:Object.assign({},PRESETS['Natural Studio']),open:0},LS('ve',null)||{});
S.v=Object.assign({},DEF,S.v||{});if(!PRESETS[S.pre])S.pre='Natural Studio';
const sv=()=>SV('ve',S);
let orig=null,cur=null,busy=false,ctl={cancel:false};
function fmt(c,v){return v+c[4]}
function draw(){
 let box=$('#rcEnh');const T=G.LBREC.take();
 if(!T){if(box)box.style.display='none';orig=cur=null;return}
 if(T.d!==cur&&T.d!==orig){orig=T.d;cur=null}
 if(!box){box=document.createElement('div');box.id='rcEnh';box.className='rc';const a=$('#rcVoc')||$('#rcTake');if(!a)return;a.insertAdjacentElement('afterend',box)}
 box.style.display='block';
 const grp=GROUPS.map(([t,ks])=>`<div class="mut" style="font-size:12px;margin:12px 0 2px">${t}</div>`+ks.map(k=>{const c=CTRL.find(x=>x[0]===k),v=S.v[k];
  return`<div class="rl"><span>${c[6]||c[1]}</span><input type="range" class="enSl" data-k="${k}" min="${c[2]}" max="${c[3]}" step="${k==='pr'||k==='ai'||k==='eg'?.5:1}" value="${v}"><b>${fmt(c,v)}</b></div>`}).join('')).join('');
 box.innerHTML=`<h4>🎚 VOCAL ENHANCER</h4>
  <div class="mut" style="font-size:12px;margin-bottom:6px">Starting point (you can change every control)</div><div class="rcCh" id="enPre"></div>
  <details id="enDet" ${S.open?'open':''}><summary style="font-size:13px;margin:10px 0;cursor:pointer">Fine-tune controls</summary>${grp}</details>
  <div class="rcAct"><button class="pr" id="enGo">✨ Enhance my take</button><button id="enCx" style="display:none">✖ Cancel</button><button id="enUn" ${orig&&cur?'':'disabled style="opacity:.5"'}>↩ Undo</button></div>
  <div class="rcTip">Loudness is matched to your original, so Undo vs Enhanced is a fair comparison. Controls at 0 are off. Order: low-cut → noise → breath → de-esser → EQ → warmth → compressor → presence/air → doubling → reverb/delay.</div>`;
 chips('#enPre',Object.keys(PRESETS),S.pre,k=>{S.pre=k;S.v=Object.assign({},PRESETS[k]);sv();draw()});
 $('#enDet').ontoggle=e=>{S.open=e.target.open?1:0;sv()};
 document.querySelectorAll('#rcEnh .enSl').forEach(el=>el.oninput=()=>{const k=el.dataset.k,c=CTRL.find(x=>x[0]===k);S.v[k]=+el.value;el.nextElementSibling.textContent=fmt(c,el.value);sv()});
 $('#enGo').onclick=apply;$('#enUn').onclick=undo;$('#enCx').onclick=()=>{ctl.cancel=true}}
function chips(sel,items,curv,fn){const e=$(sel);if(!e)return;e.innerHTML='';items.forEach(k=>{const b=document.createElement('button');b.textContent=k;if(k===curv)b.className='on';b.onclick=()=>fn(k);e.append(b)})}
async function apply(){
 if(busy)return;const T=G.LBREC.take();if(!T)return;if(!orig||T.d!==cur){orig=T.d;cur=null}
 busy=true;ctl={cancel:false};const btn=$('#enGo'),cx=$('#enCx');if(cx)cx.style.display='';
 try{
  const r=await enhance(orig,T.sr,S.v,{ctl,onS:t=>{if(btn)btn.textContent=t}});
  if(!r.changed){toast('Every control is off, so nothing was changed.')}
  else{cur=r.y;G.LBREC.set(r.y);cur=G.LBREC.take().d;toast('Done! Press play. Level matched to your original ('+(r.gainDb>=0?'+':'')+r.gainDb.toFixed(1)+' dB). Undo goes back.')}
 }catch(e){toast(e&&e.message==='cancelled'?'Cancelled. Your take is unchanged.':'Could not process this take. Try a shorter recording.')}
 busy=false;draw()}
function undo(){if(!orig||busy)return;cur=null;G.LBREC.set(orig);toast('Back to your original recording')}
G.LBREC.hooks.push(draw);
})(typeof window!=='undefined'?window:globalThis);
