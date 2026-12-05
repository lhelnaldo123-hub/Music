/* =====================================================================
   LB Music · MIXER ENGINE  (add-on)  ->  window.LBMIX
   Load BEFORE lb-multi.js:  <script src="lb-mixfx.js"></script>
   Real processors only. Every control below changes the sound; each effect
   has its own bypass, and "A/B" bypasses them all (loudness-matched).

   Signal order for every track (live playback AND the exported mix):
     input gain -> low-cut -> parametric EQ (4 bands: freq / gain / Q)
       -> de-esser (split-band) -> saturation -> compressor (+ parallel mix)
       -> sidechain ducking -> volume automation -> fader
       -> [post-fader sends: reverb, delay]
       -> stereo width (mid/side) -> pan -> output gain -> master.

   Ducking: the "key" tracks (your vocal) are measured from their audio and the
   other tracks are turned down while the key is playing. The measurement looks
   ahead, so the beat gets out of the way BEFORE the voice comes in.
   No dependencies, no network.
   ===================================================================== */
(function(G){
'use strict';
const dB=x=>Math.pow(10,x/20),cl=(v,a,b)=>Math.max(a,Math.min(b,v)),LAT=.006;   // DynamicsCompressorNode look-ahead is 6 ms
const EQD={loF:200,lmF:500,lmQ:1,lmG:0,midF:2500,midQ:.8,hiF:8000};
const DT={'1/4':1,'1/8':.5,'1/8d':.75,'1/16':.25};

/* The browser's compressor adds its own automatic makeup gain (louder the lower the threshold / the higher the ratio).
   For the de-esser and the full-control compressor we compute that gain (same maths as the browser) and cancel it,
   so "threshold" really means threshold and the Makeup slider is the only makeup. */
function autoMakeup(th,knee,ratio){
 const lin=x=>Math.pow(10,x/20),dbf=x=>20*Math.log10(x),lt=lin(th),kt=lin(th+knee),ktDb=th+knee,slope=1/ratio;
 const kc=(x,k)=>x<lt?x:lt+(1-Math.exp(-k*(x-lt)))/k;
 const sl=(x,k)=>{if(x<lt)return 1;const x2=x*1.001;return(dbf(kc(x2,k))-dbf(kc(x,k)))/(dbf(x2)-dbf(x))};
 let lo=.1,hi=10000,k=5;for(let i=0;i<15;i++){if(sl(kt,k)<slope)hi=k;else lo=k;k=Math.sqrt(lo*hi)}
 const yk=dbf(kc(kt,k)),sat=x=>{if(x<kt)return kc(x,k);const xd=dbf(x);return lin(yk+slope*(xd-ktDb))};
 return Math.pow(1/sat(1),.6)}

function satTrim(k){const a=.35;let s=0;const N=720;for(let i=0;i<N;i++){const y=Math.tanh(k*a*Math.sin(2*Math.PI*i/N));s+=y*y}return(a/Math.SQRT2)/Math.sqrt(s/N)}

/* ---------------- defaults (old saved projects get them added, sound unchanged) ---------------- */
function fix(t){
 t.ing=+t.ing||0;t.outg=+t.outg||0;t.grp=t.grp||'';t.key=t.key?1:0;t.auto=Array.isArray(t.auto)?t.auto:[];t.autoOn=t.autoOn?1:0;
 const f=t.fx=t.fx||{};if(f.hp==null)f.hp=30;['lo','mid','hi','comp','rev'].forEach(k=>{if(f[k]==null)f[k]=0});
 for(const k in EQD)if(f[k]==null)f[k]=EQD[k];
 f.by=Object.assign({eq:0,cmp:0,des:0,sat:0,wid:0,rv:0,dl:0,duck:0,auto:0},f.by||{});
 f.adv=f.adv?1:0;f.cm=Object.assign({th:-18,ra:3,at:10,rl:180,mk:0,mix:100},f.cm||{});
 f.ds=Object.assign({f:6500,amt:0},f.ds||{});f.sa=Object.assign({drive:0},f.sa||{});
 f.wd=f.wd==null?100:f.wd;f.dl=f.dl||0;
 t.duck=Object.assign({on:0,depth:6,at:30,rl:250,thr:-35},t.duck||{});
 return t}
function fixP(P){P.mx=Object.assign({dt:'1/8d',df:35},P.mx||{});P.tracks.forEach(fix);return P}

/* ---------------- per-track graph ---------------- */
function build(ctx,t,env){
 fix(t);const f=t.fx,n={},g=()=>ctx.createGain(),bq=(ty,fr,q)=>{const x=ctx.createBiquadFilter();x.type=ty;x.frequency.value=fr;x.Q.value=(ty==='lowpass'||ty==='highpass')?-3.0103:(q||.7071);return x}   /* low/high-pass Q is in dB in Web Audio: -3.01 dB = Butterworth (flat) */,
  lnk=(a,b)=>{a.connect(b);return b};
 n.in=g();n.inG=g();n.hp=bq('highpass',30);n.lo=bq('lowshelf',200);n.lm=bq('peaking',500,1);n.mid=bq('peaking',2500,.8);n.hi=bq('highshelf',8000);
 let c=lnk(n.in,n.inG);c=lnk(c,n.hp);c=lnk(c,n.lo);c=lnk(c,n.lm);c=lnk(c,n.mid);c=lnk(c,n.hi);
 /* de-esser: Linkwitz-Riley 4 crossover; only the high band is compressed. The other band is delayed by the same 6 ms */
 if(f.ds.amt>0){
  const lp1=bq('lowpass',6500),lp2=bq('lowpass',6500),hp1=bq('highpass',6500),hp2=bq('highpass',6500),dl=ctx.createDelay(.05),dr=ctx.createDelay(.05),
   cm=ctx.createDynamicsCompressor(),cmk=g(),sw=g(),sd=g(),out=g();dl.delayTime.value=LAT;dr.delayTime.value=LAT;
  cm.knee.value=2;cm.attack.value=.0015;cm.release.value=.06;
  c.connect(lp1);lp1.connect(lp2);lp2.connect(dl);dl.connect(sw);c.connect(hp1);hp1.connect(hp2);hp2.connect(cm);cm.connect(cmk);cmk.connect(sw);sw.connect(out);
  c.connect(dr);dr.connect(sd);sd.connect(out);Object.assign(n,{dsLp1:lp1,dsLp2:lp2,dsHp1:hp1,dsHp2:hp2,dsC:cm,dsK:cmk,dsW:sw,dsD:sd});c=out}
 else{const al=ctx.createDelay(.05);al.delayTime.value=LAT;c=lnk(c,al)}   // keeps every track time-aligned
 /* saturation: soft clipper (tanh); drive sets the pre-gain and the output is trimmed so the level at normal singing volume stays the same */
 if(f.sa.drive>0){
  const sh=ctx.createWaveShaper(),N=8192,cv=new Float32Array(N);for(let i=0;i<N;i++){const u=i/(N-1)*2-1;cv[i]=Math.tanh(6*u)}
  sh.curve=cv;sh.oversample='4x';const pre=g(),post=g(),w=g(),d=g(),out=g();
  c.connect(pre);pre.connect(sh);sh.connect(post);post.connect(w);w.connect(out);c.connect(d);d.connect(out);Object.assign(n,{saPre:pre,saPost:post,saW:w,saD:d});c=out}
 /* compressor: wet path through the compressor, dry path delayed by the same 6 ms so parallel mixing does not phase */
 {const cm=ctx.createDynamicsCompressor(),mk=g(),w=g(),dr=ctx.createDelay(.05),d=g(),out=g();dr.delayTime.value=LAT;
  c.connect(cm);cm.connect(mk);mk.connect(w);w.connect(out);c.connect(dr);dr.connect(d);d.connect(out);Object.assign(n,{cm,mk,cW:w,cD:d});c=out}
 /* ducking, automation: each has a bypass crossfade */
 {const dk=g(),dkP=g(),dkR=g(),o=g();c.connect(dk);dk.connect(dkP);dkP.connect(o);c.connect(dkR);dkR.connect(o);Object.assign(n,{dk,dkP,dkR});c=o}
 {const au=g(),auP=g(),auR=g(),o=g();c.connect(au);au.connect(auP);auP.connect(o);c.connect(auR);auR.connect(o);Object.assign(n,{au,auP,auR});c=o}
 n.vol=g();c.connect(n.vol);c=n.vol;
 /* post-fader sends (so mute / solo / fader also control the reverb and delay of that track) */
 n.send=g();c.connect(n.send);if(env.rv)n.send.connect(env.rv);
 if(env.dlIn&&f.dl>0){n.sendD=g();c.connect(n.sendD);n.sendD.connect(env.dlIn)}
 /* stereo width (mid/side); only built when width is not 100% */
 if(f.wd!==100){
  const wi=g();wi.channelCount=2;wi.channelCountMode='explicit';wi.channelInterpretation='speakers';c.connect(wi);
  const sp=ctx.createChannelSplitter(2),mg=ctx.createChannelMerger(2),mL=g(),mR=g(),sL=g(),sR=g(),sw=g(),ni=g();
  mL.gain.value=.5;mR.gain.value=.5;sL.gain.value=.5;sR.gain.value=-.5;ni.gain.value=-1;
  wi.connect(sp);sp.connect(mL,0);sp.connect(mR,1);sp.connect(sL,0);sp.connect(sR,1);
  mL.connect(mg,0,0);mR.connect(mg,0,0);mL.connect(mg,0,1);mR.connect(mg,0,1);          // mid -> L and R
  sL.connect(sw);sR.connect(sw);sw.connect(mg,0,0);sw.connect(ni);ni.connect(mg,0,1);    // side -> L, and inverted -> R
  n.wd=sw;c=mg}
 if(ctx.createStereoPanner){n.pan=ctx.createStereoPanner();c.connect(n.pan);c=n.pan}else n.pan={pan:{value:0,setTargetAtTime(){}}};
 n.outG=g();c.connect(n.outG);n.outG.connect(env.mg);
 if(env.live){n.an=ctx.createAnalyser();n.an.fftSize=512;n.outG.connect(n.an)}
 n.has={des:f.ds.amt>0,sat:f.sa.drive>0,wid:f.wd!==100,dl:!!n.sendD};
 return n}

/* ---------------- parameter updates (live). Returns false if a module is missing and the graph must be rebuilt ---------------- */
function apply(n,t,ctx,st){
 fix(t);st=st||{};const f=t.fx,ab=!!st.ab,by=k=>ab||f.by[k],at=ctx.currentTime,T=.012,set=(p,v)=>{if(st.init)p.value=v;else p.setTargetAtTime(v,at,T)};let ok=true;   /* st.init: first call after build sets the values at once (no fade-in of the effect paths) */
 set(n.inG.gain,ab?1:dB(t.ing));set(n.outG.gain,ab?1:dB(t.outg));
 /* EQ + low-cut */
 set(n.hp.frequency,by('eq')?20:Math.max(20,f.hp));
 const eg=k=>by('eq')?0:f[k];
 set(n.lo.frequency,f.loF);set(n.lo.gain,eg('lo'));set(n.lm.frequency,f.lmF);set(n.lm.Q,f.lmQ);set(n.lm.gain,eg('lmG'));
 set(n.mid.frequency,f.midF);set(n.mid.Q,f.midQ);set(n.mid.gain,eg('mid'));set(n.hi.frequency,f.hiF);set(n.hi.gain,eg('hi'));
 /* de-esser */
 if(n.has.des){const on=!by('des')&&f.ds.amt>0,a=f.ds.amt;
  [n.dsLp1,n.dsLp2,n.dsHp1,n.dsHp2].forEach(x=>set(x.frequency,f.ds.f));
  {const th=-10-a*.35,ra=Math.min(20,4+a*.12);n.dsC.threshold.value=th;n.dsC.ratio.value=ra;n.dsK.gain.value=1/autoMakeup(th,2,ra)}
  
  set(n.dsW.gain,on?1:0);set(n.dsD.gain,on?0:1)}
 else if(!by('des')&&f.ds.amt>0)ok=false;
 /* saturation */
 if(n.has.sat){const on=!by('sat')&&f.sa.drive>0,m=f.sa.drive/100,k=1+m*3;
  set(n.saPre.gain,k/6);set(n.saPost.gain,satTrim(k));set(n.saW.gain,on?m:0);set(n.saD.gain,on?1-m:1)}
 else if(!by('sat')&&f.sa.drive>0)ok=false;
 /* compressor */
 {const cm=n.cm,adv=f.adv,c=f.comp;let th,ra,atk,rl,kn,mk,mix=1;
  if(adv){th=f.cm.th;ra=f.cm.ra;atk=f.cm.at/1000;rl=f.cm.rl/1000;kn=6;mk=dB(f.cm.mk)/autoMakeup(th,kn,ra);mix=f.cm.mix/100}
  else{th=c?-10-c*.3:0;ra=c?2+c/100*6:1;atk=.008;rl=.18;kn=10;mk=1+c/100*.5}
  cm.threshold.value=th;cm.ratio.value=ra;cm.attack.value=atk;cm.release.value=rl;cm.knee.value=kn;
  const off=by('cmp');set(n.mk.gain,mk);set(n.cW.gain,off?0:mix);set(n.cD.gain,off?1:1-mix);if(off)set(n.cW.gain,0)}
 /* ducking + automation switches (the curves themselves are scheduled in sched()) */
 {const dOn=!by('duck')&&t.duck.on&&!t.key;set(n.dkP.gain,dOn?1:0);set(n.dkR.gain,dOn?0:1);
  const aOn=!by('auto')&&t.autoOn&&t.auto.length>0;set(n.auP.gain,aOn?1:0);set(n.auR.gain,aOn?0:1)}
 /* fader, sends, width, pan */
 set(n.vol.gain,st.eff==null?1:st.eff);
 set(n.send.gain,by('rv')?0:f.rev/100*.8);
 if(n.sendD)set(n.sendD.gain,by('dl')?0:f.dl/100*.8);else if(!by('dl')&&f.dl>0&&st.hasDelay!==false)ok=false;
 if(n.wd)set(n.wd.gain,by('wid')?1:f.wd/100);else if(!by('wid')&&f.wd!==100)ok=false;
 if(n.pan.pan)set(n.pan.pan,t.pan/100);
 return ok}

/* ---------------- master side: reverb IR + delay bus ---------------- */
function reverbIR(ctx){const len=Math.round(ctx.sampleRate*1.8),ir=ctx.createBuffer(2,len,ctx.sampleRate);
 for(let c=0;c<2;c++){const d=ir.getChannelData(c);let lp=0;for(let i=0;i<len;i++){lp+=((Math.random()*2-1)-lp)*(.5-.42*i/len);d[i]=lp*1.9*Math.pow(1-i/len,3)}}return ir}
function delayBus(ctx,P,mg){
 const beat=60/(P.bpm||100),time=cl(beat*(DT[P.mx.dt]||.75),.05,1.9),inp=ctx.createGain(),d=ctx.createDelay(2),fb=ctx.createGain(),lp=ctx.createBiquadFilter(),hp=ctx.createBiquadFilter(),out=ctx.createGain();
 d.delayTime.value=time;fb.gain.value=cl(P.mx.df/100,0,.85);lp.type='lowpass';lp.frequency.value=4500;hp.type='highpass';hp.frequency.value=200;out.gain.value=.8;
 inp.connect(d);d.connect(lp);lp.connect(hp);hp.connect(out);hp.connect(fb);fb.connect(d);out.connect(mg);return{in:inp,fb,d,time}}

/* ---------------- clip fades (fade-in / fade-out) ---------------- */
function clipEnv(gp,when,d,skip,v,fi,fo){
 const full=d+skip,h=full/2;fi=Math.min(fi||0,h);fo=Math.min(fo||0,h);
 const a=fi>.01?fi:.006,b=fo>.01?fo:.008,lv=cp=>v*Math.max(0,Math.min(1,cp/a,(full-cp)/b));
 gp.setValueAtTime(lv(skip),when);
 [a,full-b].sort((x,y)=>x-y).forEach(bp=>{if(bp>skip+1e-4&&bp<full-1e-4)gp.linearRampToValueAtTime(lv(bp),when+bp-skip)});
 gp.linearRampToValueAtTime(0,when+d)}

/* ---------------- ducking curves (measured from the key tracks' audio) ---------------- */
const HOP=.01;
function powTable(b){if(b.rp)return b.rp;const sr=b.sampleRate,h=Math.round(sr*HOP),n=Math.floor(b.length/h),out=new Float32Array(n),nc=b.numberOfChannels,ch=[];
 for(let c=0;c<nc;c++)ch.push(b.getChannelData(c));
 for(let k=0;k<n;k++){let s=0;for(let c=0;c<nc;c++){const x=ch[c];for(let i=k*h,e=i+h;i<e;i+=2)s+=x[i]*x[i]}out[k]=s/(h/2)/nc}
 return b.rp=out}
let DCACHE={sig:'',val:null};
function duckCurves(P,BUF,effFn){
 const keys=P.tracks.filter(t=>t.key),tg=P.tracks.filter(t=>t.duck&&t.duck.on&&!t.key);if(!keys.length||!tg.length)return{};
 const sig=JSON.stringify([keys.map(t=>[t.id,effFn(t),t.clips.map(c=>[c.src,c.start,c.off,c.dur,c.gain])]),tg.map(t=>[t.id,t.duck])]);
 if(DCACHE.sig===sig)return DCACHE.val;
 let end=0;keys.forEach(t=>t.clips.forEach(c=>end=Math.max(end,c.start+c.dur)));const maxRl=Math.max(...tg.map(t=>t.duck.rl)),N=Math.ceil(end/HOP)+60+Math.ceil(maxRl*6/1000/HOP),pw=new Float32Array(N);   /* tail long enough for the release to finish */
 keys.forEach(t=>{const e=effFn(t);if(e<=0)return;t.clips.forEach(c=>{const b=BUF[c.src];if(!b||!b.buf)return;const tab=powTable(b.buf),k0=Math.floor(c.start/HOP),k1=Math.min(N-1,Math.ceil((c.start+c.dur)/HOP)),gg=Math.pow(c.gain/100*e,2);
  for(let k=k0;k<k1;k++){const si=Math.floor((c.off+(k*HOP-c.start))/HOP);if(si>=0&&si<tab.length)pw[k]+=tab[si]*gg}})});
 const keyDb=new Float32Array(N);for(let k=0;k<N;k++)keyDb[k]=10*Math.log10(pw[k]+1e-12);
 const out={};
 tg.forEach(t=>{const d=t.duck,la=Math.max(0,Math.round(d.at/1000/HOP)),aA=1-Math.exp(-HOP/Math.max(.005,d.at/1000)),aR=1-Math.exp(-HOP/Math.max(.02,d.rl/1000)),cur=new Float32Array(N);let s=0;
  for(let k=0;k<N;k++){const kd=keyDb[Math.min(N-1,k+la)],tgt=d.depth*cl((kd-d.thr)/6,0,1);s+=(tgt-s)*(tgt>s?aA:aR);cur[k]=Math.pow(10,-s/20)}
  cur[N-1]=1;cur[N-2]=Math.max(cur[N-2],.999);out[t.id]=cur});
 DCACHE={sig,val:out};return out}

/* ---------------- scheduling of ducking + automation (called after the clips are scheduled) ---------------- */
function autoAt(pts,x){if(!pts.length)return 1;if(x<=pts[0].t)return pts[0].v;for(let i=1;i<pts.length;i++){if(x<=pts[i].t){const a=pts[i-1],b=pts[i],r=(x-a.t)/Math.max(1e-6,b.t-a.t);return a.v+(b.v-a.v)*r}}return pts[pts.length-1].v}
function sched(Gr,P,pos0,t0,BUF,effFn){
 const cur=duckCurves(P,BUF,effFn);
 P.tracks.forEach(t=>{const n=Gr.tr[t.id];if(!n)return;
  const dk=n.dk.gain,au=n.au.gain;dk.cancelScheduledValues(0);au.cancelScheduledValues(0);
  const cv=cur[t.id];
  if(cv&&cv.length>2){const k0=Math.min(cv.length-2,Math.floor(pos0/HOP)),sl=cv.subarray(k0),start=t0+Math.max(0,k0*HOP-pos0);dk.setValueAtTime(sl[0],0);dk.setValueCurveAtTime(sl,start,(sl.length-1)*HOP)}
  else dk.setValueAtTime(1,0);
  const pts=(t.auto||[]).slice().sort((a,b)=>a.t-b.t);
  if(pts.length){const a0=autoAt(pts,pos0);au.setValueAtTime(a0,0);au.setValueAtTime(a0,t0);pts.forEach(p=>{if(p.t>pos0)au.linearRampToValueAtTime(p.v,t0+(p.t-pos0))})}
  else au.setValueAtTime(1,0)})}

/* ---------------- loudness (approximate, gated) to match A/B ---------------- */
function loudDb(chs,sr){const n=chs[0].length,S=Math.round(sr*.4),nb=Math.floor(n/S),e=[];
 for(let k=0;k<nb;k++){let s=0;for(const x of chs)for(let i=k*S,E=i+S;i<E;i+=2)s+=x[i]*x[i];e.push(s/(S/2)/chs.length)}
 const a=e.filter(v=>v>1e-8);if(!a.length)return null;const m1=a.reduce((p,q)=>p+q,0)/a.length,g=a.filter(v=>v>m1*.1);if(!g.length)return null;
 return 10*Math.log10(g.reduce((p,q)=>p+q,0)/g.length)}

/* ---------------- meters ---------------- */
function peakOf(an,buf){an.getFloatTimeDomainData(buf);let p=0;for(let i=0;i<buf.length;i++){const v=Math.abs(buf[i]);if(v>p)p=v}return p}
const toPct=p=>p<=1e-4?0:cl((20*Math.log10(p)+60)/60*100,0,100);

/* ---------------- UI for the track sheet ---------------- */
const FM={db:v=>(v>0?'+':'')+(+v).toFixed(1)+' dB',pct:v=>Math.round(v)+'%',hz:v=>v>=1000?(v/1000).toFixed(v%1000?1:0)+' k':Math.round(v)+' Hz',ms:v=>Math.round(v)+' ms',q:v=>(+v).toFixed(1),x:v=>(+v).toFixed(1)+':1',n:v=>String(Math.round(v))};
const get=(o,p)=>p.split('.').reduce((a,k)=>a==null?a:a[k],o),setp=(o,p,v)=>{const a=p.split('.'),l=a.pop();let c=o;for(const k of a){if(c[k]==null)c[k]={};c=c[k]}c[l]=v};
function row(t,l,k,min,max,fmt,step){const v=get(t,k);return`<div class="rl"><span>${l}</span><input type="range" data-k="${k}" data-f="${fmt}" min="${min}" max="${max}" step="${step||1}" value="${v}"><b>${FM[fmt](v)}</b></div>`}
function sec(t,id,title,byKey,inner,hint,open){
 const on=byKey?!t.fx.by[byKey]:true;
 return`<details class="mxS" ${open?'open':''}><summary><b>${title}</b>${byKey?`<button class="mxB ${on?'on':''}" data-by="${byKey}">${on?'On':'Bypassed'}</button>`:''}</summary>${hint?`<div class="mut mxH">${hint}</div>`:''}${inner}</details>`}
function sheetHTML(t,P){fix(t);const f=t.fx;
 const lvl=`${row(t,'Input gain','ing',-24,24,'db',.5)}${row(t,'Volume','vol',0,150,'pct')}${row(t,'Pan (L / R)','pan',-100,100,'n')}${row(t,'Output gain','outg',-24,24,'db',.5)}
  <div class="rl"><span>Group</span><div class="ch" style="margin:0">${['','A','B','C','D'].map(g=>`<button data-grp="${g}" class="${t.grp===g?'on':''}">${g||'None'}</button>`).join('')}</div></div>
  <div class="mut mxH">Tracks in the same group move together: volume, mute and solo.</div>`;
 const eq=`${row(t,'Low-cut','fx.hp',20,400,'hz')}${row(t,'Low shelf','fx.lo',-12,12,'db',.5)}${row(t,'  freq','fx.loF',40,500,'hz')}
  ${row(t,'Low-mid','fx.lmG',-12,12,'db',.5)}${row(t,'  freq','fx.lmF',150,1500,'hz')}${row(t,'  Q','fx.lmQ',.3,6,'q',.1)}
  ${row(t,'Mid','fx.mid',-12,12,'db',.5)}${row(t,'  freq','fx.midF',800,6000,'hz')}${row(t,'  Q','fx.midQ',.3,6,'q',.1)}
  ${row(t,'High shelf','fx.hi',-12,12,'db',.5)}${row(t,'  freq','fx.hiF',3000,16000,'hz')}`;
 const cm=`<div class="ch"><button data-adv="0" class="${f.adv?'':'on'}">Simple</button><button data-adv="1" class="${f.adv?'on':''}">Full control</button></div>`+
  (f.adv?`${row(t,'Threshold','fx.cm.th',-60,0,'db',1)}${row(t,'Ratio','fx.cm.ra',1,20,'x',.5)}${row(t,'Attack','fx.cm.at',1,100,'ms')}${row(t,'Release','fx.cm.rl',20,1000,'ms')}${row(t,'Makeup gain','fx.cm.mk',0,24,'db',.5)}${row(t,'Parallel mix','fx.cm.mix',0,100,'pct')}
   <div class="mut mxH">Parallel mix 100% = normal compression. Lower it to blend the compressed sound with the untouched sound (parallel compression).</div>`
  :`${row(t,'Amount','fx.comp',0,100,'pct')}`)+`<div class="mut mxH" id="mxGR">Gain reduction: shown while playing</div>`;
 const ds=`${row(t,'Amount','fx.ds.amt',0,100,'pct')}${row(t,'Frequency','fx.ds.f',4000,10000,'hz')}`;
 const sa=`${row(t,'Drive','fx.sa.drive',0,100,'pct')}`;
 const sp=`${row(t,'Reverb send','fx.rev',0,100,'pct')}${row(t,'Delay send','fx.dl',0,100,'pct')}
  <div class="rl"><span>Delay time</span><div class="ch" style="margin:0">${Object.keys(DT).map(k=>`<button data-dt="${k}" class="${P.mx.dt===k?'on':''}">${k.replace('d',' dotted')}</button>`).join('')}</div></div>
  <div class="rl"><span>Echoes</span><input type="range" data-pk="mx.df" data-f="pct" min="0" max="80" value="${P.mx.df}"><b>${P.mx.df}%</b></div>
  <div class="mut mxH">Delay time and echoes are shared by all tracks (they follow the project tempo).</div>`;
 const wd=`${row(t,'Width','fx.wd',0,200,'pct')}<div class="mut mxH">0% = mono, 100% = as recorded, 200% = extra wide. It changes stereo audio; a mono vocal stays in the middle.</div>`;
 const dk=`<div class="ch"><button data-tg="key" class="${t.key?'on':''}">🎤 This is the vocal (key)</button><button data-tg="duck.on" class="${t.duck.on?'on':''}" ${t.key?'disabled style="opacity:.4"':''}>Duck this track</button></div>
  ${t.duck.on&&!t.key?`${row(t,'Depth','duck.depth',0,18,'db',.5)}${row(t,'Starts at','duck.thr',-60,-15,'db')}${row(t,'Attack','duck.at',5,200,'ms')}${row(t,'Release','duck.rl',50,1000,'ms')}`:''}
  <div class="mut mxH">Mark your vocal track as the key. Then switch on "Duck this track" on the beat, bass or any instrument: it dips while the vocal sings and comes back after.</div>`;
 const au=`<div class="ch"><button data-tg="autoOn" class="${t.autoOn?'on':''}">${t.autoOn?'Automation on':'Automation off'}</button></div>
  <canvas id="mxAu" height="120" style="width:100%;height:120px;background:#0003;border-radius:10px;touch-action:none"></canvas>
  <div class="ch"><button id="mxAuDel">Delete point</button><button id="mxAuClr">Clear</button></div>
  <div class="mut mxH">Tap the graph to add a point, drag to move it. Up = louder (top is 150%). The line follows the track's own volume.</div>`;
 return`<div class="rl" style="margin-top:0"><span></span><div class="mxAB"><button id="mxPeak" class="mxPk">Peak: –</button></div></div>
  ${sec(t,'lvl','Level, pan and group',null,lvl,'',true)}<div class="mut" style="font-size:12px;margin:10px 0 2px">Starting points</div><div class="ch" id="tPre"></div>
  ${sec(t,'eq','Equalizer','eq',eq,'4 bands. Each has a frequency; the middle two also have Q (narrow / wide).')}
  ${sec(t,'cm','Compressor','cmp',cm)}${sec(t,'ds','De-esser','des',ds,'Turns down harsh "s" and "t" sounds (split-band).')}
  ${sec(t,'sa','Saturation','sat',sa,'Adds warmth and light grit.')}${sec(t,'sp','Reverb, delay','rv',sp)}${sec(t,'wd','Stereo width','wid',wd)}
  ${sec(t,'dk','Ducking (make room for the vocal)','duck',dk)}${sec(t,'au','Volume automation','auto',au)}`}

/* wire the sheet. hooks: {changed(kind), vol(t,newVol), toggle(t,key), redrawSheet()}  kind: 'live' | 'resched' */
function bindSheet(root,t,P,hooks,len){
 const fmtOf=r=>FM[r.dataset.f]||FM.n;
 root.querySelectorAll('input[type=range][data-k]').forEach(r=>{r.oninput=()=>{const v=+r.value,k=r.dataset.k;
  if(k==='vol'){hooks.vol(t,v)}else setp(t,k,v);
  if(k.startsWith('fx.')&&!k.startsWith('fx.cm')&&!k.startsWith('fx.ds')&&!k.startsWith('fx.sa')&&!k.startsWith('fx.wd')&&!k.startsWith('fx.dl')&&!k.startsWith('fx.rev'))t.fx.pre='Custom';
  r.nextElementSibling.textContent=fmtOf(r)(v);hooks.changed(k.startsWith('duck')?'resched':'live')};
  r.onchange=()=>{if(r.dataset.k.startsWith('duck'))hooks.changed('resched')}});
 root.querySelectorAll('input[type=range][data-pk]').forEach(r=>r.oninput=()=>{const v=+r.value;setp(P,r.dataset.pk,v);r.nextElementSibling.textContent=v+'%';hooks.changed('mx')});
 root.querySelectorAll('[data-by]').forEach(b=>b.onclick=e=>{e.preventDefault();e.stopPropagation();t.fx.by[b.dataset.by]=t.fx.by[b.dataset.by]?0:1;const on=!t.fx.by[b.dataset.by];b.classList.toggle('on',on);b.textContent=on?'On':'Bypassed';hooks.changed(b.dataset.by==='duck'||b.dataset.by==='auto'?'live':'live')});
 root.querySelectorAll('[data-adv]').forEach(b=>b.onclick=()=>{t.fx.adv=+b.dataset.adv;hooks.changed('live');hooks.redrawSheet()});
 root.querySelectorAll('[data-grp]').forEach(b=>b.onclick=()=>{t.grp=b.dataset.grp;hooks.changed('save');hooks.redrawSheet()});
 root.querySelectorAll('[data-dt]').forEach(b=>b.onclick=()=>{P.mx.dt=b.dataset.dt;hooks.changed('mx');hooks.redrawSheet()});
 root.querySelectorAll('[data-tg]').forEach(b=>b.onclick=()=>{if(b.disabled)return;const k=b.dataset.tg;setp(t,k,get(t,k)?0:1);hooks.changed('resched');hooks.redrawSheet()});
 /* automation editor */
 const cv=root.querySelector('#mxAu');if(!cv)return;
 const W=()=>cv.clientWidth||300,H=120,X=tm=>tm/len*W(),Y=v=>H-6-v/1.5*(H-12),tm=x=>cl(x/W()*len,0,len),vv=y=>cl((H-6-y)/(H-12)*1.5,0,1.5);let selI=-1;
 const draw=()=>{cv.width=W();const c=cv.getContext('2d');c.clearRect(0,0,cv.width,H);c.strokeStyle='#ffffff22';c.beginPath();c.moveTo(0,Y(1));c.lineTo(cv.width,Y(1));c.stroke();
  const pts=t.auto.slice().sort((a,b)=>a.t-b.t);c.strokeStyle='#1de9c6';c.lineWidth=2;c.beginPath();
  if(!pts.length){c.moveTo(0,Y(1));c.lineTo(cv.width,Y(1))}else{c.moveTo(0,Y(pts[0].v));pts.forEach(p=>c.lineTo(X(p.t),Y(p.v)));c.lineTo(cv.width,Y(pts[pts.length-1].v))}c.stroke();
  t.auto.forEach((p,i)=>{c.fillStyle=i===selI?'#fff':'#1de9c6';c.beginPath();c.arc(X(p.t),Y(p.v),i===selI?8:6,0,7);c.fill()})};
 let drag=-1;
 cv.onpointerdown=e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;let bi=-1,bd=24;
  t.auto.forEach((p,i)=>{const d=Math.hypot(X(p.t)-x,Y(p.v)-y);if(d<bd){bd=d;bi=i}});
  if(bi<0){t.auto.push({t:tm(x),v:vv(y)});bi=t.auto.length-1}selI=bi;drag=bi;cv.setPointerCapture(e.pointerId);draw()};
 cv.onpointermove=e=>{if(drag<0)return;const r=cv.getBoundingClientRect();t.auto[drag]={t:tm(e.clientX-r.left),v:vv(e.clientY-r.top)};draw()};
 cv.onpointerup=()=>{if(drag<0)return;drag=-1;t.auto.sort((a,b)=>a.t-b.t);selI=-1;if(!t.autoOn)t.autoOn=1;draw();hooks.changed('resched');hooks.redrawSheet()};
 root.querySelector('#mxAuDel').onclick=()=>{if(selI>=0)t.auto.splice(selI,1);else t.auto.pop();selI=-1;hooks.changed('resched');hooks.redrawSheet()};
 root.querySelector('#mxAuClr').onclick=()=>{t.auto=[];hooks.changed('resched');hooks.redrawSheet()};
 draw()}

const css=`.mxS{background:#ffffff0a;border-radius:14px;margin:8px 0;padding:0 12px}.mxS summary{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 0;font-size:14px;cursor:pointer;list-style:none}
.mxS summary::-webkit-details-marker{display:none}.mxS[open] summary{border-bottom:1px solid #ffffff12;margin-bottom:6px}.mxB{padding:6px 12px;border-radius:14px;background:#ffffff14;color:#9aa;font-size:12px;font-weight:700}.mxB.on{background:var(--ac);color:#04201c}
.mxH{font-size:11.5px;line-height:1.45;margin:2px 0 8px}.mxS .rl span{white-space:pre}.mxS .rl b{width:60px}.mxPk{padding:6px 12px;border-radius:12px;background:#ffffff14;color:#fff;font-size:12px;font-weight:700}.mxPk.clip{background:#e5384f}
.mtH .mt{position:relative}.mtH .cl{position:absolute;right:6px;top:7px;width:9px;height:9px;border-radius:50%;background:#e5384f;box-shadow:0 0 6px #e5384f;display:none}`;
const st=document.createElement('style');st.textContent=css;document.head.append(st);

G.LBMIX={autoMakeup,fix,fixP,build,apply,reverbIR,delayBus,clipEnv,duckCurves,sched,loudDb,peakOf,toPct,sheetHTML,bindSheet,dB,ab:false,DT};
})(window);
