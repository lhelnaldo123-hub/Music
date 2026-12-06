/* =====================================================================
   LB Music · MIX ASSISTANT + VOCAL-TO-BEAT BALANCE  (add-on)  ->  window.LBASSIST
   Load BEFORE lb-multi.js (after lb-mixfx.js):  <script src="lb-assist.js"></script>

   What it really does:
   1. Renders your VOCAL track(s) and your BEAT track(s) separately (through their current mixer settings).
   2. Measures each one: loudness, 1/3-octave spectrum, dynamic range, "s" harshness, stereo width, pitch (voice range).
   3. Suggests settings for the new mixer controls, each with the measured reason, from -> to, and a tick box.
      Nothing is changed until you press Apply (one Undo step brings everything back).
   4. Vocal-to-beat balance is CLOSED-LOOP: after your choices are applied to a trial, the stems are rendered again
      and the vocal fader is set so the vocal ends up exactly the chosen number of dB above the beat. Only if the fader
      would pass 150% does the beat come down instead. It never just "turns the vocal up" or adds maximum compression.
   Starting points for the targets come from common practice; always finish by ear.
   ===================================================================== */
(function(G){
'use strict';
const cl=(v,a,b)=>Math.max(a,Math.min(b,v)),pdb=p=>10*Math.log10(p+1e-20),r1=v=>Math.round(v*10)/10;
const FC=[];for(let k=-14;k<=12;k++)FC.push(1000*Math.pow(2,k/3));            // 1/3-octave centres, 39 Hz .. 16 kHz
const NF=4096,WIN=new Float64Array(NF);for(let i=0;i<NF;i++)WIN[i]=.5-.5*Math.cos(2*Math.PI*i/NF);

/* style targets: how many dB the vocal sits ABOVE the beat (gated loudness), plus space amounts */
const STYLES={
 rap:{name:'Rap / Hip-hop',ratio:3.5,rev:10,dl:10,comp:1.15},
 afro:{name:'Afrobeats / Hiplife',ratio:1.5,rev:18,dl:14,comp:1},
 rnb:{name:'R&B',ratio:2.5,rev:24,dl:14,comp:1},
 gospel:{name:'Gospel / Highlife',ratio:2,rev:30,dl:8,comp:.9},
 pop:{name:'Pop',ratio:2.5,rev:20,dl:12,comp:1}};

/* ---------------- DSP helpers ---------------- */
function fft(re,im){const n=re.length;
 for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}}
 for(let len=2;len<=n;len<<=1){const a=-2*Math.PI/len,wr=Math.cos(a),wi=Math.sin(a),h=len>>1;
  for(let i=0;i<n;i+=len){let cr=1,ci=0;for(let j=0;j<h;j++){const p=i+j,q=p+h,tr=re[q]*cr-im[q]*ci,ti=re[q]*ci+im[q]*cr;re[q]=re[p]-tr;im[q]=im[p]-ti;re[p]+=tr;im[p]+=ti;const nr=cr*wr-ci*wi;ci=cr*wi+ci*wr;cr=nr}}}}
const pct=(a,p)=>{if(!a.length)return NaN;const s=Float64Array.from(a).sort();return s[Math.min(s.length-1,Math.floor(p*(s.length-1)))]};

/* loudness: 400 ms blocks, gated like EBU R128 (absolute -60 dB, relative -10 dB). Not K-weighted: it is for balancing, not for broadcast. */
function loudness(L,R){const sr=44100,BS=Math.round(.4*sr),HS=Math.round(.1*sr),n=L.length,blk=[];
 for(let s=0;s+BS<=n;s+=HS){let p=0;for(let i=s;i<s+BS;i+=2)p+=(L[i]*L[i]+R[i]*R[i])/2;blk.push(p/(BS/2))}
 const a=blk.filter(v=>v>1e-6);if(!a.length)return{db:-90,blocks:blk.map(pdb)};
 const m1=a.reduce((x,y)=>x+y,0)/a.length,g=a.filter(v=>v>m1*.1),m2=g.reduce((x,y)=>x+y,0)/g.length;
 return{db:pdb(m2),blocks:blk.map(pdb)}}

function analyzeStem(L,R,sr,full){
 const out=Object.assign({},loudness(L,R)),n=L.length;out.sr=sr;
 const st=out.blocks.filter(v=>v>-60);out.p10=pct(st,.1);out.p60=pct(st,.6);out.p95=pct(st,.95);out.range=out.p95-out.p10;
 const top=Math.max(...st,-90);out.gapFrac=st.length?st.filter(v=>v<top-18).length/st.length:0;
 if(!full)return out;
 /* stereo */
 let ll=0,rr=0,lr=0,ss=0,mm=0;for(let i=0;i<n;i+=2){const a=L[i],b=R[i];ll+=a*a;rr+=b*b;lr+=a*b;ss+=(a-b)*(a-b);mm+=(a+b)*(a+b)}
 out.corr=lr/Math.sqrt(ll*rr+1e-20);out.sideMid=pdb(ss/(mm+1e-20));out.mono=ss<=1e-7*(mm+1e-20)||ss<1e-9;
 /* long-term average spectrum in 1/3-octave bands (mid signal), loud frames only */
 const binBand=new Int16Array(NF/2).fill(-1),df=sr/NF;
 for(let k=1;k<NF/2;k++){const f=k*df;for(let b=0;b<FC.length;b++){if(f>=FC[b]*Math.pow(2,-1/6)&&f<FC[b]*Math.pow(2,1/6)){binBand[k]=b;break}}}
 const re=new Float64Array(NF),im=new Float64Array(NF),bp=new Float64Array(FC.length),sb=new Float64Array(FC.length);let frames=0,sibN=0;const rmsF=[];
 for(let s=0;s+NF<=n;s+=NF/2){let p=0;for(let i=0;i<NF;i+=4){const v=(L[s+i]+R[s+i])/2;p+=v*v}rmsF.push(pdb(p/(NF/4)))}
 const mx=Math.max(...rmsF,-90),gate=Math.max(-70,mx-40),sib=[],fr=[];
 let fi=0;for(let s=0;s+NF<=n;s+=NF/2,fi++){if(rmsF[fi]<gate)continue;
  for(let i=0;i<NF;i++){re[i]=(L[s+i]+R[s+i])/2*WIN[i];im[i]=0}fft(re,im);
  const pw=new Float64Array(NF/2);let e1=0,e2=0;for(let k=1;k<NF/2;k++){pw[k]=re[k]*re[k]+im[k]*im[k];const f=k*df;if(f>=1000&&f<4000)e1+=pw[k];else if(f>=5000&&f<9000)e2+=pw[k];if(binBand[k]>=0)bp[binBand[k]]+=pw[k]}
  frames++;const ratio=pdb(e2)-pdb(e1);sib.push(ratio);fr.push(pw)}
 out.bands=Array.from(bp,v=>pdb(v/Math.max(1,frames)));
 out.sib95=pct(sib,.95);
 if(sib.length){const th=pct(sib,.9);fr.forEach((pw,i)=>{if(sib[i]>=th){sibN++;for(let k=1;k<NF/2;k++)if(binBand[k]>=0)sb[binBand[k]]+=pw[k]}});
  let best=-1,bv=-1;for(let b=0;b<FC.length;b++)if(FC[b]>=4000&&FC[b]<=10000&&sb[b]>bv){bv=sb[b];best=b}out.sibFreq=best>=0?FC[best]:6500}
 return out}

async function voiceF0(mono,sr){const T=G.LBTUNE;if(!T||!T.analyze)return null;
 try{const det=await T.analyze(mono,sr,{}),nt=T.segment(det).map(x=>x.med).filter(v=>isFinite(v));if(nt.length<3)return null;nt.sort((a,b)=>a-b);const m=nt[Math.floor(nt.length/2)];return 440*Math.pow(2,(m-69)/12)}catch(e){return null}}

/* ---------------- planning ---------------- */
const clearance=fc=>fc<250?-6:fc<500?-3:fc<1000?0:fc<4000?2:0;       // how far the vocal should sit above the beat, per band (dB)
const getp=(o,p)=>p.split('.').reduce((a,k)=>a==null?a:a[k],o);
function setp(o,p,v){const a=p.split('.'),l=a.pop();let c=o;for(const k of a){if(c[k]==null)c[k]={};c=c[k]}c[l]=v}

function plan(P,vIds,iIds,A,B,sty,f0){
 const S=STYLES[sty],items=[],vT=P.tracks.filter(t=>vIds.includes(t.id)),iT=P.tracks.filter(t=>iIds.includes(t.id));
 const T=S.ratio,cur=A.db-B.db,gain0=T-cur,fcOf=b=>FC[b],bandIdx=f=>FC.reduce((bi,x,i)=>Math.abs(x-f)<Math.abs(FC[bi]-f)?i:bi,0);
 const mk=(id,title,why,rows,on,note)=>{if(rows.length)items.push({id,title,why,rows,on:on!==false,note})},
  rowsFor=(tr,list)=>tr.flatMap(t=>list.map(([path,to,label,unit])=>({t:t.id,tn:t.name,path,from:getp(t,path),to,label,unit}))),
  custom=(t,p,def)=>{const v=getp(t,p);return v!=null&&Math.abs(v-def)>1e-6};
 /* 1 low-cut from the voice range */
 {const hp=f0?cl(Math.round(f0*.55/5)*5,60,140):90;
  mk('hp','Low-cut on the vocal',`${f0?'Your voice sits around '+Math.round(f0)+' Hz. ':''}Everything under ${hp} Hz is rumble and breath that only fights the kick and bass.`,
   rowsFor(vT,[['fx.hp',hp,'Low-cut','Hz']]),!vT.some(t=>custom(t,'fx.hp',30)),vT.some(t=>custom(t,'fx.hp',30))?'You already set a low-cut, so this is unticked.':'')}
 /* 2 masking: where the beat sits on top of the vocal (with the vocal at the balance level) */
 const ex=[];FC.forEach((fc,b)=>{if(fc<160||fc>5000)return;const c=A.bands[b]+gain0-B.bands[b],e=clearance(fc)-c;ex.push({b,fc,e,c})});
 const worst=ex.slice().sort((a,b)=>b.e-a.e),regs=[];
 for(const w of worst){if(w.e<1.5||regs.length>=2)break;if(regs.every(r=>Math.abs(Math.log2(r.fc/w.fc))>=1))regs.push(w)}
 const used=new Map();
 regs.forEach(r=>{const cut=r1(Math.min(4,r.e*.6)),fcR=Math.round(r.fc);
  const rows=[];iT.forEach(t=>{const u=used.get(t.id)||{};let band=fcR<=1200?'lm':'mid';
   const free=b=>!(b==='lm'?custom(t,'fx.lmG',0):custom(t,'fx.mid',0))&&!u[b];
   if(!free(band))band=band==='lm'?'mid':'lm';if(!free(band))return;
   if(band==='mid'&&(fcR<800||fcR>6000))return;if(band==='lm'&&(fcR<150||fcR>1500))return;
   u[band]=1;used.set(t.id,u);const g=band==='lm'?'fx.lmG':'fx.mid',f=band==='lm'?'fx.lmF':'fx.midF',q=band==='lm'?'fx.lmQ':'fx.midQ';
   rows.push({t:t.id,tn:t.name,path:g,from:getp(t,g),to:-cut,label:'Cut at '+fcR+' Hz',unit:' dB'},{t:t.id,tn:t.name,path:f,from:getp(t,f),to:fcR,label:'Frequency',unit:' Hz'},{t:t.id,tn:t.name,path:q,from:getp(t,q),to:1.2,label:'Q',unit:''})});
  r.cut=cut;r.fcR=fcR;
  mk('mask'+fcR,'Make room in the beat at '+fcR+' Hz',`At the balance level the beat is ${r1(r.e)} dB too strong here compared with the vocal (the vocal clearance is ${r1(r.c)} dB, it should be about ${clearance(r.fc)>0?'+':''}${clearance(r.fc)} dB). A small cut in the beat opens a gap for the voice.`,rows,true)});
 /* 3 vocal mud */
 {const avg=(lo,hi)=>{const v=FC.map((f,i)=>f>=lo&&f<=hi?A.bands[i]:null).filter(x=>x!=null);return v.reduce((a,b)=>a+b,0)/v.length},mud=avg(250,400),mid=avg(500,3200),e=mud-mid;
  if(e>3){const cut=r1(Math.min(4,e-1.5)),rows=rowsFor(vT.filter(t=>!custom(t,'fx.lmG',0)),[['fx.lmG',-cut,'Cut at 315 Hz',' dB'],['fx.lmF',315,'Frequency',' Hz'],['fx.lmQ',1,'Q','']]);
   mk('mud','Clear the muddy low-mids in the vocal',`The vocal has ${r1(e)} dB more energy at 250-400 Hz than in its main 500-3200 Hz range. That is "boxy" or "muddy".`,rows)}}
 /* 4 presence: where masking is still left after the beat has been cut */
 {const rem=ex.filter(x=>x.fc>=1600&&x.fc<=5000).map(x=>{const reg=regs.find(r=>Math.abs(Math.log2(r.fc/x.fc))<.5);return{fc:x.fc,e:x.e-(reg?reg.cut:0)}}).sort((a,b)=>b.e-a.e)[0];
  if(rem&&rem.e>1.5){const lift=r1(Math.min(3.5,rem.e*.5)),fcR=Math.round(rem.fc),rows=rowsFor(vT.filter(t=>!custom(t,'fx.mid',0)),[['fx.mid',lift,'Presence at '+fcR+' Hz',' dB'],['fx.midF',fcR,'Frequency',' Hz'],['fx.midQ',.9,'Q','']]);
   mk('pres','Vocal presence',`Even after making room, the vocal is about ${r1(rem.e)} dB short of the clarity it needs around ${fcR} Hz. A small lift helps words cut through without turning the whole vocal up.`,rows)}}
 /* 5 de-esser */
 if(A.sib95>-6){const amt=Math.round(cl(25+(A.sib95+6)*7,25,80)),fq=Math.round(A.sibFreq/100)*100;
  mk('des','De-esser',`The sharpest "s" sounds are ${r1(A.sib95)} dB against the body of the voice, and they peak near ${Math.round(A.sibFreq)} Hz.`,rowsFor(vT.filter(t=>!custom(t,'fx.ds.amt',0)),[['fx.ds.amt',amt,'Amount','%'],['fx.ds.f',fq,'Frequency',' Hz']]))}
 /* 6 compression */
 if(A.range>8){const ra=r1(cl((1.8+(A.range-8)*.3)*S.comp,2,5)),th=Math.round(cl(A.p60+4,-45,-8)),busy=vT.some(t=>t.fx.adv||custom(t,'fx.comp',0));
  mk('cmp','Even out the vocal level',`The vocal swings ${r1(A.range)} dB between its quiet and loud parts. A ${ra}:1 compressor above ${th} dB keeps quiet words audible without squashing the performance. The level is set afterwards by the balance step, not by makeup gain.`,
   rowsFor(vT,[['fx.adv',1,'Mode',''],['fx.cm.th',th,'Threshold',' dB'],['fx.cm.ra',ra,'Ratio',':1'],['fx.cm.at',15,'Attack',' ms'],['fx.cm.rl',160,'Release',' ms'],['fx.cm.mk',0,'Makeup',' dB'],['fx.cm.mix',100,'Mix','%']]),!busy,busy?'The vocal already has compression, so this is unticked.':'')}
 else items.push({id:'cmp-none',title:'Compression',why:`The vocal only swings ${r1(A.range)} dB, which is already steady, so no extra compression is suggested.`,rows:[],on:true});
 /* 7 space */
 {const dense=B.p60>-14?.8:B.p60<-22?1.2:1,gap=.6+cl(A.gapFrac,0,.6)*1.5,rev=Math.round(cl(S.rev*dense,0,60)),dl=Math.round(cl(S.dl*gap,0,35));
  mk('rev','Reverb on the vocal',`${S.name} starting point, ${dense<1?'lowered because the beat is dense and loud':dense>1?'raised because the beat is sparse':'for a medium-dense beat'}.`,rowsFor(vT,[['fx.rev',rev,'Reverb send','%']]),!vT.some(t=>custom(t,'fx.rev',0)));
  mk('dly','Delay on the vocal',`${S.name} starting point, ${gap<.9?'kept low because the vocal has few gaps between phrases':'there is room between phrases for echoes'}. It follows the project tempo.`,rowsFor(vT,[['fx.dl',dl,'Delay send','%']]),!vT.some(t=>custom(t,'fx.dl',0)))}
 /* 8 stereo placement */
 {const off=vT.filter(t=>t.pan!==0);if(off.length)mk('pan','Keep the lead vocal in the centre',`The lead vocal is panned off-centre. A lead sits in the middle so it stays solid on every speaker.`,rowsFor(off,[['pan',0,'Pan','']]));
  if(!B.mono&&B.sideMid<-14)mk('wid','Widen the beat a little',`The beat is narrow (side level ${r1(B.sideMid)} dB below the middle). A little width leaves the centre free for the voice. Optional.`,rowsFor(iT.filter(t=>!custom(t,'fx.wd',100)),[['fx.wd',125,'Width','%']]),false);
  else if(B.mono)items.push({id:'wid-n',title:'Stereo',why:'The beat is mono (both sides identical), so it cannot be widened. The vocal stays in the centre.',rows:[],on:true})}
 /* 9 optional ducking */
 {const total=regs.reduce((s,r)=>s+r.e,0);const tg=iT.filter(t=>!t.duck.on);
  mk('duck','Let the beat dip under the vocal (ducking)',`Another way to make room: the beat gets a little quieter only while the voice is singing. ${total>3?'Your beat masks the voice in several places, so this may help. ':''}Optional, the dip is not included in the balance maths.`,
   [...rowsFor(tg,[['duck.on',1,'Ducking',''],['duck.depth',3,'Depth',' dB'],['duck.thr',-35,'Starts at',' dB']]),...rowsFor(vT.filter(t=>!t.key),[['key',1,'Mark as vocal key','']])],false)}
 return{items,T,cur,gain0,regs}}

/* ---------------- run ---------------- */
async function analyseAll(api,vIds,iIds,sty,say,cancelled){
 const P=api.P(),all=P.tracks.flatMap(t=>t.clips.map(c=>[t,c]));
 const vs=P.tracks.filter(t=>vIds.includes(t.id)).flatMap(t=>t.clips);if(!vs.length)throw new Error('The vocal track has no audio yet.');
 const is=P.tracks.filter(t=>iIds.includes(t.id)).flatMap(t=>t.clips);if(!is.length)throw new Error('There is no beat audio on the other tracks.');
 const start=Math.max(0,Math.min(...vs.map(c=>c.start))-.5),sec=Math.max(2,Math.min(32,api.endOf()-start));
 say('Listening to the vocal…');const vR=await api.renderStem(vIds,start,sec);if(cancelled())return null;
 say('Listening to the beat…');const iR=await api.renderStem(iIds,start,sec);if(cancelled())return null;
 say('Measuring…');const A=analyzeStem(vR.L,vR.R,vR.sr,true),B=analyzeStem(iR.L,iR.R,iR.sr,true);
 if(A.db<-70)throw new Error('The vocal is silent in the part I listened to.');
 const mono=new Float32Array(vR.L.length);for(let i=0;i<mono.length;i++)mono[i]=(vR.L[i]+vR.R[i])/2;
 const f0=await voiceF0(mono,vR.sr),pl=plan(P,vIds,iIds,A,B,sty,f0);
 return{A,B,f0,start,sec,pl,vIds,iIds,sty}}

/* apply rows to the project (used for the trial render and for the real apply) */
function applyRows(P,rows){rows.forEach(r=>{const t=P.tracks.find(x=>x.id===r.t);if(t)setp(t,r.path,r.to)})}
const snapT=P=>JSON.stringify(P.tracks.map(t=>({id:t.id,fx:t.fx,vol:t.vol,pan:t.pan,duck:t.duck,key:t.key})));
function restoreT(P,js){JSON.parse(js).forEach(s=>{const t=P.tracks.find(x=>x.id===s.id);if(t){t.fx=s.fx;t.vol=s.vol;t.pan=s.pan;t.duck=s.duck;t.key=s.key}})}

async function finish(api,R,chosen,say){
 const P=api.P(),rows=chosen.flatMap(i=>i.rows),before=snapT(P);
 /* trial: with the chosen settings (fader untouched), what do vocal and beat measure? */
 const prep=()=>{const b=snapT(P);applyRows(P,rows);return()=>restoreT(P,b)};
 say('Testing your choices…');
 const vR=await api.renderStem(R.vIds,R.start,R.sec,prep),iR=await api.renderStem(R.iIds,R.start,R.sec,prep);
 const Lv=loudness(vR.L,vR.R).db,Li=loudness(iR.L,iR.R).db,T=R.pl.T,delta=T-(Lv-Li);
 return{rows,before,Lv,Li,delta,T,Lv0:R.A.db,Li0:R.B.db}}

function commit(api,F){
 const P=api.P();api.snap();applyRows(P,F.rows);
 const vT=P.tracks.filter(t=>F.vIds.includes(t.id)),iT=P.tracks.filter(t=>F.iIds.includes(t.id));
 /* vocal fader first; if it would pass 150%, the rest of the move is taken from the beat */
 let need=F.delta,vf=Math.pow(10,need/20);const maxV=Math.max(...vT.map(t=>t.vol));let note='';
 if(maxV*vf>150){const allowed=150/maxV,usedDb=20*Math.log10(allowed),rest=need-usedDb;vf=allowed;iT.forEach(t=>t.vol=Math.max(5,Math.round(t.vol*Math.pow(10,-rest/20))));note=' The vocal fader reached its limit, so the beat was lowered by '+r1(rest)+' dB as well.'}
 vT.forEach(t=>t.vol=cl(Math.round(t.vol*vf),5,150));
 vT.forEach(t=>{t.key=1});
 api.commit();return note}

/* ---------------- UI ---------------- */
const css=`#mxAsO{position:fixed;inset:0;background:#000b;z-index:210;display:none;align-items:flex-end}#mxAsO.on{display:flex}
#mxAsB{background:#161b22;color:#fff;border-radius:22px 22px 0 0;width:100%;max-height:90vh;overflow:auto;padding:18px 16px calc(26px + env(safe-area-inset-bottom))}
#mxAsB h3{margin:0 0 6px;font-size:19px}#mxAsB .m{color:#9aa4b2;font-size:13px;line-height:1.5;margin:4px 0 10px}
#mxAsB .ch{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 12px}#mxAsB .ch button{padding:9px 14px;border-radius:18px;background:#ffffff14;color:#fff;font-size:14px;font-weight:700}#mxAsB .ch button.on{background:var(--ac,#1de9c6);color:#04201c}
#mxAsB .go{width:100%;height:48px;border-radius:14px;background:var(--ac,#1de9c6);color:#04201c;font-size:16px;font-weight:800;margin-top:6px}#mxAsB .go.s{background:#ffffff14;color:#fff}
#mxAsB .it{background:#ffffff0a;border-radius:14px;padding:12px;margin:8px 0}#mxAsB .it label{display:flex;gap:10px;align-items:flex-start;font-weight:800;font-size:14px}#mxAsB .it input{width:20px;height:20px;margin-top:1px;flex:none;accent-color:var(--ac,#1de9c6)}
#mxAsB .it .w{color:#9aa4b2;font-size:12.5px;line-height:1.5;margin:6px 0 4px 30px}#mxAsB .it .c{font-size:12.5px;margin:2px 0 0 30px;color:#cfe}#mxAsB .it .c i{font-style:normal;color:#9aa4b2}
#mxAsB .bar{height:10px;border-radius:6px;background:#ffffff14;position:relative;margin:8px 0 4px}#mxAsB .bar b{position:absolute;top:-3px;width:3px;height:16px;border-radius:2px}
#mxAsB .sp{height:3px;border-radius:2px;background:#ffffff14;overflow:hidden;margin:10px 0}#mxAsB .sp i{display:block;height:100%;width:40%;background:var(--ac,#1de9c6);animation:mxas 1.2s infinite ease-in-out}@keyframes mxas{0%{margin-left:-40%}100%{margin-left:100%}}`;
const st=document.createElement('style');st.textContent=css;document.head.append(st);
const E=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let O=null,B=null,state={};
function ensure(){if(O)return;O=document.createElement('div');O.id='mxAsO';O.innerHTML='<div id="mxAsB"></div>';document.body.append(O);B=O.firstChild;
 O.onclick=e=>{if(e.target===O)closeAll()}}
function closeAll(){if(state.cancel)state.cancel.v=true;O.classList.remove('on');if(state.api){if(state.cmp&&state.cmp.show==='before'){restoreT(state.api.P(),state.cmp.afterJs);state.api.refresh()}state.api.compare(0)}state={}}
const fmtV=(v,u)=>v==null?'–':(typeof v==='number'?(Math.round(v*10)/10):v)+(u||'');

function open(api){
 ensure();state={api,cancel:{v:false}};const P=api.P();
 const guess=P.tracks.filter(t=>t.key||/vocal|vox|voice|lead|rap|sing/i.test(t.name)).map(t=>t.id);
 state.v=new Set(guess.length?guess:P.tracks.filter(t=>t.arm).map(t=>t.id));state.sty='afro';B.innerHTML='';O.classList.add('on');setup()}
function setup(){
 const api=state.api,P=api.P();
 B.innerHTML=`<h3>🎚 Mix Assistant</h3><div class="m">It listens to your vocal and your beat separately, measures them, and suggests settings so the voice sits inside the beat. Nothing changes until you press Apply, and you can undo it.</div>
  <div class="m"><b>Which track is the vocal?</b> (tick more than one for a lead and doubles)</div><div class="ch" id="asV">${P.tracks.map(t=>`<button data-id="${t.id}" class="${state.v.has(t.id)?'on':''}" ${t.clips.length?'':'style="opacity:.4"'}>${E(t.name)}</button>`).join('')}</div>
  <div class="m"><b>Style</b> (sets the target balance)</div><div class="ch" id="asS">${Object.keys(STYLES).map(k=>`<button data-k="${k}" class="${state.sty===k?'on':''}">${STYLES[k].name}</button>`).join('')}</div>
  <button class="go" id="asGo">Listen and suggest</button><button class="go s" id="asX">Close</button>`;
 B.querySelectorAll('#asV button').forEach(b=>b.onclick=()=>{const id=b.dataset.id;state.v.has(id)?state.v.delete(id):state.v.add(id);b.classList.toggle('on')});
 B.querySelectorAll('#asS button').forEach(b=>b.onclick=()=>{state.sty=b.dataset.k;B.querySelectorAll('#asS button').forEach(x=>x.classList.toggle('on',x===b))});
 $('#asX').onclick=closeAll;$('#asGo').onclick=run}
const $=s=>B.querySelector(s);
function busy(msg){B.innerHTML=`<h3>🎚 Mix Assistant</h3><div class="m" id="asM">${msg}</div><div class="sp"><i></i></div><button class="go s" id="asC">Cancel</button>`;$('#asC').onclick=()=>{state.cancel.v=true;setup()}}
const say=m=>{const e=B&&B.querySelector('#asM');if(e)e.textContent=m};

async function run(){
 const api=state.api,P=api.P(),vIds=[...state.v].filter(id=>P.tracks.find(t=>t.id===id&&t.clips.length)),
  iIds=P.tracks.filter(t=>!state.v.has(t.id)&&t.clips.length).map(t=>t.id);
 if(!vIds.length)return api.toast('Pick the vocal track first (it needs audio on it)');
 if(!iIds.length)return api.toast('Add the beat on another track first');
 if(api.playing())api.stop();
 state.cancel={v:false};busy('Starting…');const c=state.cancel;
 try{const R=await analyseAll(api,vIds,iIds,state.sty,say,()=>c.v);if(!R||c.v)return;state.R=R;results()}
 catch(e){B.innerHTML=`<h3>🎚 Mix Assistant</h3><div class="m">${E(e.message||'Something went wrong')}</div><button class="go s" id="asB">Back</button>`;$('#asB').onclick=setup}}

function results(){
 const R=state.R,pl=R.pl,S=STYLES[R.sty],cur=pl.cur,T=pl.T,pos=v=>cl((v+12)/24*100,0,100);
 B.innerHTML=`<h3>🎚 Mix Assistant</h3>
  <div class="m">I listened to ${Math.round(R.sec)} seconds from ${Math.round(R.start)}s. ${R.f0?'Voice range around '+Math.round(R.f0)+' Hz. ':''}Right now the vocal is <b>${r1(Math.abs(cur))} dB ${cur>=0?'above':'below'}</b> the beat. For ${S.name} a good starting point is <b>${T>0?'+':''}${T} dB</b>.</div>
  <div class="bar"><b style="left:${pos(cur)}%;background:#ffd54a"></b><b style="left:${pos(T)}%;background:var(--ac,#1de9c6)"></b></div><div class="m" style="margin-top:2px"><span style="color:#ffd54a">■</span> now &nbsp; <span style="color:var(--ac,#1de9c6)">■</span> target. The vocal level is set last, after your choices, so it lands exactly on the target.</div>
  <div id="asL">${pl.items.map((it,i)=>`<div class="it"><label><input type="checkbox" data-i="${i}" ${it.on?'checked':''} ${it.rows.length?'':'disabled'}><span>${E(it.title)}</span></label><div class="w">${E(it.why)}${it.note?' <i>'+E(it.note)+'</i>':''}</div>
   ${[...new Set(it.rows.map(r=>r.tn))].map(tn=>`<div class="c"><b>${E(tn)}</b>: ${it.rows.filter(r=>r.tn===tn&&!['Q','Mode','Frequency'].includes(r.label)).slice(0,6).map(r=>`${r.label} <i>${fmtV(r.from,r.unit)}</i> → <b>${fmtV(r.to,r.unit)}</b>`).join(' · ')}</div>`).join('')}</div>`).join('')}</div>
  <button class="go" id="asAp">Apply selected</button><button class="go s" id="asBk">Back</button>`;
 $('#asBk').onclick=setup;$('#asAp').onclick=apply}

async function apply(){
 const api=state.api,R=state.R,items=R.pl.items;
 const chosen=[...B.querySelectorAll('#asL input[type=checkbox]')].filter(x=>x.checked).map(x=>items[+x.dataset.i]);
 state.cancel={v:false};busy('Testing your choices…');
 try{const F=await finish(api,R,chosen,say);if(state.cancel.v)return;F.vIds=R.vIds;F.iIds=R.iIds;
  /* snapshot for before/after */
  const P=api.P();const beforeJs=snapT(P);const note=commit(api,F);const afterJs=snapT(P);
  state.cmp={beforeJs,afterJs,F,show:'after'};
  const Lt=(a,b)=>pdb(Math.pow(10,a/10)+Math.pow(10,b/10)),tAfter=Lt(F.Lv+F.delta,F.Li),tBefore=Lt(F.Lv0,F.Li0);state.cmp.matchDb=tAfter-tBefore;
  B.innerHTML=`<h3>✅ Applied</h3><div class="m">The vocal is now set <b>${F.T>0?'+':''}${F.T} dB</b> against the beat (it was ${r1(F.Lv0-F.Li0)} dB). The vocal fader moved by ${F.delta>=0?'+':''}${r1(F.delta)} dB.${note}</div>
   <div class="m">Press play and use the button below to hear the mix before and after. The level of the "before" is matched to the "after" so you judge the sound, not the volume.</div>
   <button class="go" id="asAB">🔁 Hear: after (tap for before)</button><button class="go s" id="asDone">Done</button><button class="go s" id="asUn">Undo everything</button>`;
  $('#asAB').onclick=()=>{const s=state.cmp,P=api.P();if(s.show==='after'){restoreT(P,s.beforeJs);api.compare(s.matchDb);s.show='before'}else{restoreT(P,s.afterJs);api.compare(0);s.show='after'}
   $('#asAB').textContent=s.show==='after'?'🔁 Hear: after (tap for before)':'🔁 Hear: before (tap for after)';api.refresh()};
  $('#asDone').onclick=()=>{const s=state.cmp;if(s&&s.show==='before'){restoreT(api.P(),s.afterJs);api.refresh()}closeAll()};
  $('#asUn').onclick=()=>{const s=state.cmp;api.compare(0);restoreT(api.P(),s.beforeJs);api.refresh();closeAll();api.toast('Back to how it was')}}
 catch(e){B.innerHTML=`<h3>🎚 Mix Assistant</h3><div class="m">${E(e.message||'Something went wrong')}</div><button class="go s" id="asB">Back</button>`;$('#asB').onclick=setup}}

G.LBASSIST={open,analyzeStem,plan,loudness,STYLES,fft,FC};
})(window);
