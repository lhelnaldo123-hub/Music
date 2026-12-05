/* =====================================================================
   LB Music · TUNE ENGINE  (pure DSP, no UI)   -> window.LBTUNE
   Load BEFORE lb-vocal.js:  <script src="lb-tune.js"></script>

   · analyze()   YIN pitch detection (cumulative-mean-normalised difference,
                 parabolic refinement, octave-jump repair, voiced/unvoiced).
   · segment()   groups the pitch track into notes (vibrato-tolerant).
   · detectKey() Krumhansl-Schmuckler key finder (12 keys, major/minor).
   · plan()      per-note correction -> semitone shift per frame.
                 Whole notes are moved as a unit, so natural vibrato and
                 drift inside the note are kept (vibrato-keep slider).
   · psola()     TD-PSOLA pitch shifter. Grains of the singer's own waveform
                 are re-spaced, so FORMANTS (the voice colour) are untouched.
   No dependencies, no network, ~0 KB of wasm. MIT-style, own code.
   ===================================================================== */
(function(G){
'use strict';
const NN=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const SCL={Major:[0,2,4,5,7,9,11],Minor:[0,2,3,5,7,8,10],Chromatic:[0,1,2,3,4,5,6,7,8,9,10,11]};
const yld=()=>new Promise(r=>setTimeout(r,0));
const med=a=>{const b=Array.from(a).sort((x,y)=>x-y);return b.length?b[b.length>>1]:NaN};

/* ---------------- pitch detection (YIN) ---------------- */
async function analyze(d,sr,o){
 o=o||{};const fmin=o.fmin||65,fmax=o.fmax||1100,onP=o.onP,ctl=o.ctl||{};
 const ds=Math.max(1,Math.round(sr/12000)),rate=sr/ds,n2=Math.floor(d.length/ds),x=new Float32Array(n2);
 for(let i=0;i<n2;i++){let a=0;const b=i*ds;for(let k=0;k<ds;k++)a+=d[b+k];x[i]=a/ds}
 const W=Math.round(rate*.04),hop=Math.round(rate*.01),minL=Math.max(2,Math.floor(rate/fmax)),maxL=Math.ceil(rate/fmin);
 const nF=Math.max(0,Math.floor((n2-W-maxL-1)/hop));
 const midi=new Float32Array(nF).fill(NaN),conf=new Float32Array(nF),rms=new Float32Array(nF);
 for(let f=0;f<nF;f++){const b=f*hop;let e=0;for(let j=0;j<W;j+=2)e+=x[b+j]*x[b+j];rms[f]=Math.sqrt(e/(W/2))}
 const srt=Array.from(rms).sort((a,b)=>a-b),p90=srt.length?srt[Math.floor(srt.length*.9)]:0,gate=Math.max(.004,p90*.05);
 const df=new Float32Array(maxL+2),cm=new Float32Array(maxL+2);
 for(let f=0;f<nF;f++){
  if(ctl.cancel)throw new Error('cancelled');
  if(rms[f]<gate)continue;
  const o2=f*hop;
  for(let t=1;t<=maxL;t++){let s=0;for(let j=0;j<W;j++){const q=x[o2+j]-x[o2+j+t];s+=q*q}df[t]=s}
  let run=0;cm[0]=1;for(let t=1;t<=maxL;t++){run+=df[t];cm[t]=run?df[t]*t/run:1}
  let tau=-1;
  for(let t=minL;t<=maxL;t++){if(cm[t]<.15){while(t+1<=maxL&&cm[t+1]<cm[t])t++;tau=t;break}}
  if(tau<0){let b=minL;for(let t=minL;t<=maxL;t++)if(cm[t]<cm[b])b=t;if(cm[b]<.3)tau=b}   // weaker voicing (breathy / noisy)
  if(tau<2||tau>=maxL)continue;
  /* octave guard: if twice the period matches clearly better, the first dip was the half-period (strong 2nd harmonic).
     minima are compared after parabolic interpolation so short (high-pitch) periods are not penalised by integer lags */
  const imin=t=>{const a=cm[t-1],b=cm[t],c=cm[t+1],dn=a-2*b+c;return dn>0?b-(a-c)*(a-c)/(8*dn):b};
  for(let g=0;g<2;g++){const t2=tau*2;if(t2+3>maxL)break;let b2=t2-2;for(let t=t2-2;t<=t2+2;t++)if(cm[t]<cm[b2])b2=t;
   if(b2>1&&imin(b2)<.12&&imin(b2)<imin(tau)*.5)tau=b2;else break}
  if(tau<2||tau>=maxL)continue;
  const a=cm[tau-1],b=cm[tau],c=cm[tau+1],den=a-2*b+c,lag=tau+(den?.5*(a-c)/den:0);
  midi[f]=69+12*Math.log2((rate/lag)/440);conf[f]=1-b;
  if((f&127)===0){onP&&onP(f/nF);await yld()}}
 /* octave-jump repair: a lone frame ~12 semitones from its neighbours is an error */
 for(let f=0;f<nF;f++){const v=midi[f];if(isNaN(v))continue;const w=[];for(let k=-6;k<=6;k++){const u=midi[f+k];if(k&&f+k>=0&&f+k<nF&&!isNaN(u))w.push(u)}
  if(w.length>=4){const m=med(w);for(const s of[12,-12,24,-24]){if(Math.abs(v-m-s)<1.2&&Math.abs(v-m)>6){midi[f]=v-s;break}}}}
 /* median of 5 */
 const sm=new Float32Array(nF).fill(NaN);
 for(let f=0;f<nF;f++){if(isNaN(midi[f]))continue;const w=[];for(let k=-2;k<=2;k++){const v=midi[f+k];if(f+k>=0&&f+k<nF&&!isNaN(v))w.push(v)}if(w.length>=3)sm[f]=med(w)}
 /* fill gaps up to 3 frames when both sides agree, then drop islands < 4 frames */
 for(let f=1;f<nF;f++){if(!isNaN(sm[f])||isNaN(sm[f-1]))continue;let k=f;while(k<nF&&isNaN(sm[k]))k++;
  if(k<nF&&k-f<=3&&Math.abs(sm[k]-sm[f-1])<1){for(let j=f;j<k;j++)sm[j]=sm[f-1]+(sm[k]-sm[f-1])*(j-f+1)/(k-f+1)}f=k}
 for(let f=0;f<nF;){if(isNaN(sm[f])){f++;continue}let e=f;while(e<nF&&!isNaN(sm[e]))e++;if(e-f<4)for(let j=f;j<e;j++)sm[j]=NaN;f=e}
 return{midi:sm,conf,rms,hopS:hop*ds,c0:Math.round(W*ds/2),sr,n:nF}}

/* ---------------- notes ---------------- */
function segment(det){
 const m=det.midi,n=m.length,notes=[];let i=0;
 while(i<n){
  if(isNaN(m[i])){i++;continue}
  const s=i,vals=[m[i]];let j=i+1,e=i;
  while(j<n){
   if(isNaN(m[j])){let k=j;while(k<n&&isNaN(m[k]))k++;if(k>=n||k-j>4)break;j=k;continue}
   const md=med(vals.slice(-12)),dev=v=>Math.abs(v-md)>.6;
   if(dev(m[j])){const a=m[j+1],b=m[j+2];if(a!==undefined&&b!==undefined&&!isNaN(a)&&!isNaN(b)&&dev(a)&&dev(b)&&Math.abs(a-m[j])<.8)break}
   vals.push(m[j]);e=j;j++}
  if(vals.length>=4)notes.push({s,e,med:med(vals),n:vals.length});
  i=Math.max(j,e+1)}
 return notes}

/* ---------------- key detection ---------------- */
function detectKey(notes){
 const ch=new Float32Array(12);let tw=0,tun=0;
 notes.forEach(n=>{const fr=n.med-Math.round(n.med);tun+=fr*n.n;tw+=n.n});tun=tw?tun/tw:0;
 notes.forEach(n=>{ch[(((Math.round(n.med-tun))%12)+12)%12]+=n.n});
 const MA=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],MI=[6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
 const cor=(p,r)=>{let mc=0,mp=0;for(let i=0;i<12;i++){mc+=ch[i];mp+=p[i]}mc/=12;mp/=12;let a=0,b=0,c=0;
  for(let i=0;i<12;i++){const x=ch[(i+r)%12]-mc,y=p[i]-mp;a+=x*y;b+=x*x;c+=y*y}return b&&c?a/Math.sqrt(b*c):0};
 const res=[];for(let r=0;r<12;r++){res.push({root:r,scale:'Major',score:cor(MA,r)});res.push({root:r,scale:'Minor',score:cor(MI,r)})}
 res.sort((a,b)=>b.score-a.score);
 return{root:res[0].root,scale:res[0].scale,score:res[0].score,margin:res[0].score-res[1].score,name:NN[res[0].root]+' '+res[0].scale,tuning:tun*100}}

/* ---------------- correction plan ---------------- */
function nearest(v,pcs){let best=Math.round(v),bd=1e9;for(let k=-7;k<=7;k++){const q=Math.round(v)+k;if(pcs.has(((q%12)+12)%12)){const dd=Math.abs(q-v);if(dd<bd){bd=dd;best=q}}}return best}
/* P: root,scale,strength(0-1),tol(cents; notes closer than this are left alone),retuneMs,transMs,vib(0-1 keep),human(0-1)
   edits: optional {noteIndex:targetMidi} (Manual mode).  returns {shift:Float32Array(semitones/frame), info:[{tgt,med,err}]} */
function plan(det,notes,P,edits){
 const n=det.midi.length,m=det.midi,raw=new Float32Array(n),shift=new Float32Array(n),pcs=new Set((SCL[P.scale]||SCL.Chromatic).map(i=>(i+P.root)%12)),
  hopMs=det.hopS/det.sr*1000,info=[];
 notes.forEach((nt,i)=>{
  const man=edits&&edits[i]!=null,tgt=man?edits[i]:nearest(nt.med,pcs),err=tgt-nt.med;
  let k=man?1:P.strength*(1-.5*P.human);
  if(!man&&P.tol>0){const ec=Math.abs(err)*100;if(ec<P.tol)k*=ec/P.tol}            // good notes stay untouched
  info.push({tgt,med:nt.med,err,k});
  const lim=man?24:3;
  for(let f=nt.s;f<=nt.e;f++){const v=m[f];if(isNaN(v))continue;
   raw[f]=Math.max(-lim,Math.min(lim,k*(err-(v-nt.med)*(1-P.vib))))}});
 const al=t=>t<=hopMs?1:1-Math.exp(-hopMs/t);
 let st=0,last=-99;
 notes.forEach((nt,ni)=>{
  const zero=info[ni].k===0;                                       // an untouched note must not inherit the previous note's glide
  for(let f=nt.s;f<=nt.e;f++){if(isNaN(m[f]))continue;
   if(f-last>3||(zero&&f===nt.s))st=raw[f];
   else{const tau=(f-nt.s)*hopMs<P.transMs*2?Math.max(P.retuneMs,P.transMs):P.retuneMs;st+=(raw[f]-st)*al(tau)}
   shift[f]=st;last=f}});
 return{shift,info}}

/* ---------------- TD-PSOLA pitch shifter ---------------- */
/* shift: semitones per analysis frame. opt.voicedOnly: output silence in unvoiced parts (used for harmonies). Formants are NOT moved. */
async function psola(d,sr,det,shift,opt){
 opt=opt||{};const n=d.length,hopS=det.hopS,c0=det.c0,nF=det.midi.length,y=new Float32Array(n),ws=new Float32Array(n),mask=new Float32Array(n),ctl=opt.ctl||{},ramp=Math.round(.006*sr);
 const per=f=>sr/(440*Math.pow(2,(det.midi[f]-69)/12));
 const segs=[];for(let f=0;f<nF;){if(isNaN(det.midi[f])){f++;continue}const s=f;while(f<nF&&!isNaN(det.midi[f]))f++;segs.push([s,f-1])}
 let done=0;
 for(const[s,e]of segs){
  if(ctl.cancel)throw new Error('cancelled');
  done++;if(opt.onP&&(done&7)===0){opt.onP(done/segs.length);await yld()}
  if(e-s<3)continue;
  let mx=0;for(let k=s;k<=e;k++)mx=Math.max(mx,Math.abs(shift[k]));if(mx<.1&&!opt.force&&!opt.voicedOnly)continue;       // <10 cents: leave the original untouched
  const a=Math.max(0,c0+s*hopS-(hopS>>1)),b=Math.min(n-1,c0+e*hopS+(hopS>>1));
  const fi=t=>{let u=(t-c0)/hopS;u=Math.max(s,Math.min(e,u));const i=Math.floor(u);return[i,Math.min(e,i+1),u-i]};
  const T=t=>{const[i,j,r]=fi(t);return per(i)*(1-r)+per(j)*r},R=t=>{const[i,j,r]=fi(t);return Math.pow(2,(shift[i]*(1-r)+shift[j]*r)/12)};
  /* analysis pitch marks: locked to waveform peaks, one per period */
  let pp=0,pn=0;for(let i=a;i<=b;i++){const v=d[i];if(v>pp)pp=v;if(-v>pn)pn=-v}
  const pol=pp>=pn?1:-1,marks=[];
  {const T0=Math.round(T(a)),hi=Math.min(b,a+T0);let best=a,bv=-1e9;for(let i=a;i<=hi;i++){const v=pol*d[i];if(v>bv){bv=v;best=i}}marks.push(best)}
  for(;;){const last=marks[marks.length-1],Tl=T(last),pr=Math.round(last+Tl);if(pr>b)break;
   const r=Math.max(1,Math.round(Tl*.25));let best=pr,bv=-1e9;
   for(let i=pr-r;i<=pr+r;i++){if(i<=last||i>b)continue;const v=pol*d[i];if(v>bv){bv=v;best=i}}
   if(best<=last)break;marks.push(best)}
  if(marks.length<4)continue;
  /* synthesis: re-space the same grains at the new period (no change in duration) */
  let ts=marks[0],k=0;
  while(ts<=b){
   while(k+1<marks.length&&Math.abs(marks[k+1]-ts)<=Math.abs(marks[k]-ts))k++;
   const mk=marks[k],lo=k>0?marks[k-1]:mk-(marks[1]-mk),hi=k+1<marks.length?marks[k+1]:mk+(mk-marks[k-1]),L=mk-lo,Rr=hi-mk,tsi=Math.round(ts);
   for(let i=lo;i<=hi;i++){if(i<0||i>=n)continue;const o=tsi+(i-mk);if(o<0||o>=n)continue;
    const w=i<mk?.5-.5*Math.cos(Math.PI*(i-lo)/L):.5+.5*Math.cos(Math.PI*(i-mk)/Rr);y[o]+=d[i]*w;ws[o]+=w}
   ts+=Math.max(16,T(ts)/R(ts))}
  for(let i=a;i<=b;i++){const g=Math.min(1,(i-a)/ramp,(b-i)/ramp);if(g>mask[i])mask[i]=Math.max(0,g)}}
 const out=new Float32Array(n);
 for(let i=0;i<n;i++){
  const mk=mask[i];
  if(mk>0&&ws[i]>.02){const g=mk*Math.min(1,ws[i]/.35),v=y[i]/ws[i];out[i]=opt.voicedOnly?v*g:d[i]*(1-g)+v*g}
  else out[i]=opt.voicedOnly?0:d[i]}
 return out}

/* one-call helper */
async function correct(d,sr,P,pre,o){
 o=o||{};const det=pre&&pre.det||await analyze(d,sr,o),notes=pre&&pre.notes||segment(det),pl=plan(det,notes,P,o.edits);
 const y=await psola(d,sr,det,pl.shift,{onP:o.onP2,ctl:o.ctl});return{y,det,notes,plan:pl}}

G.LBTUNE={NN,SCL,analyze,segment,detectKey,plan,psola,correct,nearest};
if(typeof module!=='undefined'&&module.exports)module.exports=G.LBTUNE;
})(typeof window!=='undefined'?window:globalThis);
