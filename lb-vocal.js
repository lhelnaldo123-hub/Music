/* =====================================================================
   LB Music · VOCAL TOOLS  (add-on)  v2 — new Auto-Tune engine
   Load AFTER lb-record.js and lb-tune.js:
     <script src="lb-tune.js"></script><script src="lb-vocal.js"></script>
   Pitch: YIN detection + TD-PSOLA shifting (formants preserved, see lb-tune.js)
   Modes: Natural · Studio · Hard · Manual (piano roll, per-note edits, undo/redo)
   Key: automatic detection OR choose any of 12 keys x Major/Minor/Chromatic.
   Non-destructive: Undo always brings back your original take.
   Voice styles, doubling, harmony, reverb and echo are unchanged from v1.
   ===================================================================== */
(()=>{
if(window.__lbVoc||!window.LBREC||!window.LBTUNE)return;window.__lbVoc=1;
const $=s=>document.querySelector(s),sleep=ms=>new Promise(r=>setTimeout(r,ms)),
OAC=window.OfflineAudioContext||window.webkitOfflineAudioContext,TU=window.LBTUNE,
NN=TU.NN,SCL=TU.SCL;

/* voice presets: hp = low cut, eq = [type,Hz,dB,Q], th/ra = compressor, mk = makeup gain, rev/echo/dbl = defaults */
const PRE={
 Natural:{hp:70,eq:[],th:-20,ra:2,mk:1.1,rev:0,echo:0,dbl:0},
 Clean:{hp:90,eq:[['peaking',3000,2,1],['highshelf',10000,1,0.7]],th:-24,ra:3,mk:1.3,rev:0,echo:0,dbl:0},
 Pop:{hp:100,eq:[['peaking',250,-2,1],['peaking',4000,2,1],['highshelf',11000,1.5,0.7]],th:-26,ra:4,mk:1.5,rev:18,echo:0,dbl:1},
 Rap:{hp:110,eq:[['peaking',200,-2,1],['peaking',3500,3,1.2]],th:-30,ra:6,mk:1.8,rev:5,echo:14,dbl:0,ed:.09},
 Radio:{hp:420,lp:3400,eq:[['peaking',1800,3,1]],th:-26,ra:5,mk:1.8,rev:0,echo:0,dbl:0},
 Warm:{hp:80,lp:9000,eq:[['peaking',200,3,0.9],['highshelf',8000,-3,0.7]],th:-24,ra:3,mk:1.3,rev:12,echo:0,dbl:0}
};
const HAR={o_up:['Octave up',12],o_dn:['Octave down',-12],third:['Third',0],fifth:['Fifth',7]};

const MD={off:['Off','No pitch correction.'],nat:['Natural','Gentle. Only moves notes that are clearly off, keeps your vibrato and style.'],stu:['Studio','Full control: retune speed, glide between notes, humanize, vibrato keep.'],hard:['Hard','Fast snap to the nearest note. Lower speed = more robotic.'],man:['Manual','Detect your notes, then drag them up or down on the piano roll.']};
/* [id,label,min,max,unit,default] */
const SLD={nat:[['s','Strength',0,100,'%',60]],
 stu:[['s','Strength',0,100,'%',100],['rt','Retune speed',0,300,' ms',30],['tr','Glide between notes',0,300,' ms',40],['vb','Keep vibrato',0,100,'%',100],['hu','Humanize',0,100,'%',25]],
 hard:[['sp','Speed (0 = instant)',0,80,' ms',0]]};

let V=Object.assign({pre:'Pop',tm:'off',auto:1,root:0,scale:'Major',dbl:1,har:'',harv:40,rev:18,echo:0,mp:{}},LS('vc',null)||{});
if(!MD[V.tm])V.tm='off';if(!SCL[V.scale])V.scale='Major';if(typeof V.root!=='number'||V.root<0||V.root>11)V.root=0;if(!V.mp||typeof V.mp!=='object')V.mp={};
const sv=()=>SV('vc',V);
const mp=(m,k)=>{const d=SLD[m].find(x=>x[0]===k),v=V.mp[m]&&V.mp[m][k];return typeof v==='number'?v:d[5]};
let orig=null,cur=null,busy=false,ctl={cancel:false},ANA=null,MN={edits:{},hist:[{}],hi:0,sel:-1};

function modeP(root,scale){const g=k=>mp(V.tm,k);
 if(V.tm==='nat')return{root,scale,strength:g('s')/100,tol:15,retuneMs:80,transMs:60,vib:1,human:.3};
 if(V.tm==='stu')return{root,scale,strength:g('s')/100,tol:5,retuneMs:g('rt'),transMs:g('tr'),vib:g('vb')/100,human:g('hu')/100};
 return{root,scale,strength:1,tol:0,retuneMs:g('sp'),transMs:0,vib:0,human:0}}

/* pitch analysis is cached per take, so Manual edits and re-applies are instant */
async function getAna(buf,sr,set){
 if(ANA&&ANA.buf===buf&&ANA.sr===sr)return ANA;
 const det=await TU.analyze(buf,sr,{ctl,onP:p=>set&&set('Finding your notes… '+Math.round(p*100)+'%')}),notes=TU.segment(det);
 ANA={buf,sr,det,notes,key:notes.length?TU.detectKey(notes):null};MN={edits:{},hist:[{}],hi:0,sel:-1};return ANA}

/* ================= effects chain (EQ, compressor, doubling, reverb, echo) ================= */
/* de-esser: tames harsh s / sh / ch sounds */
/* De-esser: listens to the 5.5 kHz+ band; when it dominates the sound (s, sh, ch, t) it turns the highs down by up to about 8 dB, smoothly. */
function deEss(x,sr){
 const n=x.length,out=new Float32Array(n);
 const w0=2*Math.PI*5500/sr,cs=Math.cos(w0),al=Math.sin(w0)/(2*.7071),a0=1+al,
  b0=(1+cs)/2/a0,b1=-(1+cs)/a0,b2=b0,a1=-2*cs/a0,a2=(1-al)/a0,
  lpA=1-Math.exp(-2*Math.PI*6500/sr);
 let x1=0,x2=0,y1=0,y2=0,u1=0,u2=0,v1=0,v2=0,lp=0;
 const k=ms=>Math.exp(-1/(sr*ms/1000)),eA=k(1),eR=k(30),gA=k(1.5),gR=k(45),TH=.28,MIN=.4;
 let eh=0,ex=0,g=1;
 for(let i=0;i<n;i++){
  const s=x[i];
  const t=b0*s+b1*x1+b2*x2-a1*y1-a2*y2;x2=x1;x1=s;y2=y1;y1=t;
  const h=b0*t+b1*u1+b2*u2-a1*v1-a2*v2;u2=u1;u1=t;v2=v1;v1=h;           // detector band (not heard)
  const ah=h<0?-h:h,as=s<0?-s:s;
  eh=ah>eh?ah+(eh-ah)*eA:ah+(eh-ah)*eR;ex=as>ex?as+(ex-as)*eA:as+(ex-as)*eR;
  const r=ex>.004?eh/ex:0,tg=r>TH?Math.max(MIN,TH/r):1;
  g=tg<g?tg+(g-tg)*gA:tg+(g-tg)*gR;
  lp+=lpA*(s-lp);out[i]=lp+g*(s-lp)}                                  // smooth high-shelf cut
 return out}
async function fx(d,sr,P,opt){
 d=deEss(d,sr);
 const tail=Math.round(sr*1.4),oc=new OAC(1,d.length+tail,sr),b=oc.createBuffer(1,d.length,sr);b.copyToChannel(d,0);
 const s=oc.createBufferSource();s.buffer=b;let node=s;const chain=x=>{node.connect(x);node=x;return x};
 const f=(t,fr,g,q)=>{const x=oc.createBiquadFilter();x.type=t;x.frequency.value=fr;if(g!=null)x.gain.value=g;x.Q.value=q||.7;return chain(x)};
 f('highpass',P.hp,null,.7);P.eq.forEach(e=>f(e[0],e[1],e[2],e[3]));if(P.lp)f('lowpass',P.lp,null,.7);
 const c=oc.createDynamicsCompressor();c.threshold.value=P.th;c.knee.value=10;c.ratio.value=P.ra;c.attack.value=.005;c.release.value=.15;chain(c);
 const mk=oc.createGain();mk.gain.value=P.mk;chain(mk);
 const out=oc.createGain();mk.connect(out);
 if(opt.dbl){[[.018,.31],[.027,.43]].forEach(([dt,fq])=>{                       // two slightly moving delayed copies = a "doubled" voice
  const dl=oc.createDelay(.1);dl.delayTime.value=dt;const lf=oc.createOscillator(),ld=oc.createGain();lf.frequency.value=fq;ld.gain.value=.003;lf.connect(ld);ld.connect(dl.delayTime);lf.start();
  const g=oc.createGain();g.gain.value=.38;mk.connect(dl);dl.connect(g);g.connect(out)})}
 if(opt.rev>0){const len=Math.round(sr*1.5),ir=oc.createBuffer(1,len,sr),ch=ir.getChannelData(0);let lp=0;for(let i=0;i<len;i++){lp+=((Math.random()*2-1)-lp)*(.5-.42*i/len);ch[i]=lp*1.9*Math.pow(1-i/len,3)}
  const cv=oc.createConvolver();cv.buffer=ir;const g=oc.createGain();g.gain.value=opt.rev/100*.55;mk.connect(cv);cv.connect(g);g.connect(out)}
 if(opt.echo>0){const dl=oc.createDelay(1);dl.delayTime.value=P.ed||.18;const lp=oc.createBiquadFilter();lp.type='lowpass';lp.frequency.value=3000;
  const fb=oc.createGain();fb.gain.value=.3;const g=oc.createGain();g.gain.value=opt.echo/100*.5;mk.connect(dl);dl.connect(lp);lp.connect(g);g.connect(out);lp.connect(fb);fb.connect(dl)}
 const L=oc.createDynamicsCompressor();L.threshold.value=-2;L.knee.value=0;L.ratio.value=20;L.attack.value=.002;L.release.value=.08;out.connect(L);L.connect(oc.destination);
 s.start();const r=Float32Array.from((await oc.startRendering()).getChannelData(0));return(opt.rev>0||opt.echo>0)?r:r.slice(0,d.length)}

/* ================= apply ================= */
async function apply(){
 if(busy)return;const T=LBREC.take();if(!T)return;if(!OAC)return toast('This phone cannot process audio in the browser');
 if(V.har&&typeof isPro==='function'&&!isPro())return proGate('Harmony');
 if(!orig||T.d!==cur){orig=T.d;cur=null}
 busy=true;ctl={cancel:false};const btn=$('#vcGo'),cx=$('#vcCx'),set=t=>{if(btn)btn.textContent=t};if(cx)cx.style.display='';
 try{
  const sr=T.sr;let main=orig,shift=null,scaleUsed=V.scale;
  if(V.tm!=='off'){
   set('Finding your notes…');await sleep(30);
   const A=await getAna(orig,sr,set);
   if(!A.notes.length){toast('Could not find clear singing. Try singing louder and closer.');busy=false;if(cx)cx.style.display='none';draw();return}
   let P,edits=null;
   if(V.tm==='man'){P={root:0,scale:'Chromatic',strength:0,tol:0,retuneMs:15,transMs:25,vib:1,human:0};edits=MN.edits;
    if(!Object.keys(edits).length){toast('Move at least one note on the piano roll first.');busy=false;if(cx)cx.style.display='none';draw();return}}
   else{let root=V.root,scale=V.scale;
    if(V.auto){const k=A.key;if(k&&k.score>.35&&k.margin>.03){root=k.root;scale=k.scale}else{root=0;scale='Chromatic';toast('Key not clear in this take, so only small off-notes are fixed. Pick the key for best results.')}}
    scaleUsed=scale;P=modeP(root,scale)}
   const pl=TU.plan(A.det,A.notes,P,edits);shift=pl.shift;
   main=await TU.psola(orig,sr,A.det,shift,{ctl,onP:p=>set('Tuning… '+Math.round(p*100)+'%')})}
  if(V.har){set('Making harmony…');const iv=V.har==='third'?(scaleUsed==='Minor'?3:4):HAR[V.har][1],A=await getAna(orig,sr,set),sh=new Float32Array(A.det.midi.length);
   for(let i=0;i<sh.length;i++)sh[i]=iv+(shift?shift[i]:0);
   const h=await TU.psola(orig,sr,A.det,sh,{voicedOnly:true,ctl,onP:p=>set('Harmony… '+Math.round(p*100)+'%')}),g=V.harv/100,mix=new Float32Array(main.length);
   let pk=0;for(let i=0;i<mix.length;i++){const v=main[i]+h[i]*g;mix[i]=v;if(Math.abs(v)>pk)pk=Math.abs(v)}if(pk>.95)for(let i=0;i<mix.length;i++)mix[i]/=pk/.95;main=mix}
  if(ctl.cancel)throw new Error('cancelled');
  set('Adding effects…');await sleep(30);
  const P2=PRE[V.pre]||PRE.Natural;cur=await fx(main,sr,P2,{dbl:V.dbl,rev:V.rev,echo:V.echo});
  LBREC.set(cur);cur=LBREC.take().d;toast('Done! Press play to listen. Undo goes back to your original.')
 }catch(e){toast(e&&e.message==='cancelled'?'Cancelled. Your take is unchanged.':'Could not process this take. Try a shorter recording.')}
 busy=false;if(cx)cx.style.display='none';draw()}

function undo(){if(!orig||busy)return;cur=null;LBREC.set(orig);toast('Back to your original recording')}

/* ================= piano roll (Manual mode) ================= */
const RH=14;let RL=null;   // RL = layout of the roll currently on screen
const isBlack=m=>[1,3,6,8,10].includes(((m%12)+12)%12);
const disp=(i,A)=>MN.edits[i]!=null?MN.edits[i]:A.notes[i].med;
function drawRoll(){
 const cv=$('#vcRoll');if(!cv||!ANA||ANA.buf!==orig)return;const A=ANA,sr=A.sr,dur=orig.length/sr;
 let lo=1e9,hi=-1e9;A.notes.forEach((n,i)=>{const v=disp(i,A);lo=Math.min(lo,v,n.med);hi=Math.max(hi,v,n.med)});
 lo=Math.floor(lo)-3;hi=Math.ceil(hi)+3;
 const pps=Math.max(20,Math.min(70,7000/dur)),W=Math.max(300,Math.round(dur*pps)),H=(hi-lo+1)*RH,dpr=Math.min(2,window.devicePixelRatio||1);
 cv.width=W*dpr;cv.height=H*dpr;cv.style.width=W+'px';cv.style.height=H+'px';
 const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);
 const Y=m=>(hi-m+.5)*RH,X=f=>(A.det.c0+f*A.det.hopS)/sr*pps;
 g.fillStyle='#0d1117';g.fillRect(0,0,W,H);
 for(let m=lo;m<=hi;m++){g.fillStyle=isBlack(m)?'#ffffff0a':'#ffffff04';g.fillRect(0,(hi-m)*RH,W,RH);if(m%12===0){g.fillStyle='#ffffff30';g.fillRect(0,(hi-m)*RH+RH-1,W,1)}
  g.fillStyle='#ffffff55';g.font='9px sans-serif';if(!isBlack(m)||m%12===1)g.fillText(NN[((m%12)+12)%12]+(Math.floor(m/12)-1),2,(hi-m)*RH+10)}
 g.strokeStyle='#ffffff35';g.lineWidth=1;g.beginPath();let pen=false;
 for(let f=0;f<A.det.midi.length;f++){const v=A.det.midi[f];if(isNaN(v)){pen=false;continue}const x=X(f),y=Y(v);if(pen)g.lineTo(x,y);else g.moveTo(x,y);pen=true}g.stroke();
 RL={lo,hi,pps,W,H,boxes:[]};
 A.notes.forEach((n,i)=>{const x0=X(n.s),x1=Math.max(x0+6,X(n.e)),v=disp(i,A),ed=MN.edits[i]!=null,y=Y(v);
  if(ed){g.strokeStyle='#ffffff60';g.setLineDash([3,3]);g.strokeRect(x0,Y(n.med)-RH/2+1,x1-x0,RH-2);g.setLineDash([])}
  g.fillStyle=ed?'#2dd4bf':'#8b9bb4';g.globalAlpha=.85;g.fillRect(x0,y-RH/2+1,x1-x0,RH-2);g.globalAlpha=1;
  if(i===MN.sel){g.strokeStyle='#fff';g.lineWidth=2;g.strokeRect(x0,y-RH/2+1,x1-x0,RH-2);g.lineWidth=1}
  RL.boxes.push([x0,x1,y])})}
function rollInfo(){const e=$('#vcRInfo');if(!e||!ANA)return;const i=MN.sel,n=ANA.notes[i];
 e.textContent=n?`Note ${i+1}: detected ${NN[((Math.round(n.med)%12)+12)%12]}${Math.floor(Math.round(n.med)/12)-1} (${((n.med-Math.round(n.med))*100).toFixed(0)} cents)`+(MN.edits[i]!=null?` → moved to ${NN[((MN.edits[i]%12)+12)%12]}${Math.floor(MN.edits[i]/12)-1}`:''):'Tap a note, then drag it up or down. Scroll sideways for more.'}
function pushHist(){MN.hist=MN.hist.slice(0,MN.hi+1);MN.hist.push(Object.assign({},MN.edits));MN.hi=MN.hist.length-1;rollBtns()}
function rollBtns(){const u=$('#vcRU'),r=$('#vcRR');if(u)u.disabled=MN.hi<=0;if(r)r.disabled=MN.hi>=MN.hist.length-1;[u,r].forEach(b=>b&&(b.style.opacity=b.disabled?.5:1))}
function rollGo(h){MN.hi=h;MN.edits=Object.assign({},MN.hist[h]);drawRoll();rollInfo();rollBtns()}
function bindRoll(){
 const cv=$('#vcRoll');if(!cv)return;let drag=null;
 const pos=e=>{const r=cv.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
 cv.onpointerdown=e=>{if(!RL||busy)return;const[x,y]=pos(e);let hit=-1,bd=1e9;
  RL.boxes.forEach((b,i)=>{if(x>=b[0]-4&&x<=b[1]+4){const d=Math.abs(y-b[2]);if(d<RH*1.2&&d<bd){bd=d;hit=i}}});
  MN.sel=hit;if(hit>=0){drag={i:hit,y0:y,v0:Math.round(disp(hit,ANA)),moved:false};cv.setPointerCapture(e.pointerId)}drawRoll();rollInfo()};
 cv.onpointermove=e=>{if(!drag)return;const[,y]=pos(e),t=drag.v0-Math.round((y-drag.y0)/RH);
  if(t!==MN.edits[drag.i]&&(drag.moved||Math.abs(y-drag.y0)>RH/2)){drag.moved=true;MN.edits[drag.i]=Math.max(24,Math.min(96,t));drawRoll();rollInfo()}};
 const up=()=>{if(drag&&drag.moved)pushHist();drag=null};cv.onpointerup=up;cv.onpointercancel=up;
 const nudge=d=>{const i=MN.sel;if(i<0||!ANA)return toast('Tap a note first');MN.edits[i]=Math.round(disp(i,ANA))+d;pushHist();drawRoll();rollInfo()};
 $('#vcRUp').onclick=()=>nudge(1);$('#vcRDn').onclick=()=>nudge(-1);
 $('#vcRRs').onclick=()=>{const i=MN.sel;if(i<0||MN.edits[i]==null)return;delete MN.edits[i];pushHist();drawRoll();rollInfo()};
 $('#vcRAll').onclick=()=>{if(!Object.keys(MN.edits).length)return;MN.edits={};pushHist();drawRoll();rollInfo()};
 $('#vcRU').onclick=()=>{if(MN.hi>0)rollGo(MN.hi-1)};$('#vcRR').onclick=()=>{if(MN.hi<MN.hist.length-1)rollGo(MN.hi+1)};
 drawRoll();rollInfo();rollBtns()}

/* ================= card ================= */
function chips(sel,items,curv,fn){const e=$(sel);if(!e)return;e.innerHTML='';items.forEach(([k,l])=>{const b=document.createElement('button');b.textContent=l;if(k===curv)b.className='on';b.onclick=()=>fn(k);e.append(b)})}
function sliders(){const m=V.tm;if(!SLD[m])return'';return SLD[m].map(([k,l,mn,mx,u])=>`<div class="rl"><span>${l}</span><input type="range" class="vcSl" data-k="${k}" min="${mn}" max="${mx}" value="${mp(m,k)}"><b>${mp(m,k)}${u}</b></div>`).join('')}
function draw(){
 let box=$('#rcVoc');const T=LBREC.take();
 if(!T){if(box)box.style.display='none';orig=cur=null;ANA=null;return}
 if(T.d!==cur&&T.d!==orig){orig=T.d;cur=null}
 if(ANA&&ANA.buf!==orig)ANA=null;
 if(!box){box=document.createElement('div');box.id='rcVoc';box.className='rc';const t=$('#rcTake');if(!t)return;t.insertAdjacentElement('afterend',box)}
 box.style.display='block';const pro=typeof isPro==='function'&&isPro(),man=V.tm==='man',kd=ANA&&ANA.key?ANA.key:null;
 box.innerHTML=`<h4>🎛 VOCAL TOOLS</h4>
  <div class="mut" style="font-size:12px;margin-bottom:6px">Voice style</div><div class="rcCh" id="vcPre"></div>
  <div class="mut" style="font-size:12px;margin:10px 0 4px">Pitch correction (Auto-tune)</div><div class="rcCh" id="vcTune"></div>
  <div class="rcTip" style="margin:0 0 6px">${MD[V.tm][1]}</div>
  <div id="vcKey" style="${V.tm==='off'||man?'display:none':''}"><div class="mut" style="font-size:12px;margin:8px 0 2px">Key ${kd?`· detected: <b>${kd.name}</b>${kd.margin<.05?' (not certain)':''}`:''}</div>
   <div class="rcCh" id="vcAuto"></div><div id="vcManKey" style="${V.auto?'display:none':''}"><div class="rcCh" id="vcRoot"></div><div class="rcCh" id="vcSc"></div></div></div>
  <div id="vcSlw" style="${V.tm==='off'||man?'display:none':''}">${sliders()}</div>
  <div id="vcManW" style="${man?'':'display:none'}">
   <div class="rcAct" style="margin-top:6px"><button id="vcDet">🎯 ${ANA&&ANA.buf===orig?'Re-detect notes':'Detect notes'}</button></div>
   <div id="vcRollBox" style="${ANA&&ANA.buf===orig?'':'display:none'}">
    <div id="vcRInfo" class="rcTip" style="margin:8px 0 4px"></div>
    <div style="overflow-x:auto;border-radius:10px;max-height:300px;overflow-y:auto;-webkit-overflow-scrolling:touch"><canvas id="vcRoll" style="touch-action:pan-x pan-y;display:block"></canvas></div>
    <div class="rcCh"><button id="vcRUp">▲ Up</button><button id="vcRDn">▼ Down</button><button id="vcRRs">Reset note</button><button id="vcRU">↶ Undo edit</button><button id="vcRR">↷ Redo edit</button><button id="vcRAll">Reset all</button></div>
    <div class="rcTip">Edits change pitch only (not timing). Each moved note keeps its natural vibrato. Then press Apply.</div></div></div>
  <div class="mut" style="font-size:12px;margin:10px 0 4px">Extras</div><div class="rcCh" id="vcDbl"></div><div class="rcCh" id="vcHar"></div>
  <div class="rl" id="vcHv" style="${V.har?'':'display:none'}"><span>Harmony vol</span><input type="range" id="vcHvR" min="10" max="80" value="${V.harv}"><b id="vcHvV">${V.harv}%</b></div>
  <div class="rl"><span>Reverb</span><input type="range" id="vcRev" min="0" max="100" value="${V.rev}"><b id="vcRevV">${V.rev}%</b></div>
  <div class="rl"><span>Echo</span><input type="range" id="vcEch" min="0" max="100" value="${V.echo}"><b id="vcEchV">${V.echo}%</b></div>
  <div class="rcAct"><button class="pr" id="vcGo">✨ Apply to my take</button><button id="vcCx" style="display:none">✖ Cancel</button><button id="vcUn" ${orig&&cur?'':'disabled style="opacity:.5"'}>↩ Undo</button></div>
  <div class="rcTip">Tip: Auto key works best on a clear solo voice recorded without the beat in the mic. If it picks the wrong key, switch Auto off and choose yours. Chromatic only fixes small off-notes.</div>`;
 const pre=()=>chips('#vcPre',Object.keys(PRE).map(k=>[k,k]),V.pre,k=>{V.pre=k;V.rev=PRE[k].rev;V.echo=PRE[k].echo;V.dbl=PRE[k].dbl;sv();draw()}),
  tu=()=>chips('#vcTune',Object.keys(MD).map(k=>[k,MD[k][0]]),V.tm,k=>{V.tm=k;sv();draw()}),
  au=()=>chips('#vcAuto',[[1,'🎯 Auto'],[0,'Choose key']],V.auto,k=>{V.auto=k;sv();draw()}),
  ro=()=>chips('#vcRoot',NN.map((n,i)=>[i,n]),V.root,k=>{V.root=k;sv();ro()}),
  sc=()=>chips('#vcSc',Object.keys(SCL).map(k=>[k,k]),V.scale,k=>{V.scale=k;sv();sc()}),
  db=()=>chips('#vcDbl',[[1,'👥 Doubling: on'],[0,'Doubling: off']],V.dbl,k=>{V.dbl=k;sv();db()}),
  ha=()=>chips('#vcHar',[['','No harmony'],...Object.keys(HAR).map(k=>[k,HAR[k][0]+(pro?'':' 👑')])],V.har,k=>{V.har=k;sv();ha();$('#vcHv').style.display=k?'':'none'});
 pre();tu();au();ro();sc();db();ha();
 document.querySelectorAll('#rcVoc .vcSl').forEach(el=>el.oninput=e=>{const k=el.dataset.k,u=SLD[V.tm].find(x=>x[0]===k)[4];(V.mp[V.tm]=V.mp[V.tm]||{})[k]=+el.value;el.nextElementSibling.textContent=el.value+u;sv()});
 $('#vcHvR').oninput=e=>{V.harv=+e.target.value;$('#vcHvV').textContent=V.harv+'%';sv()};
 $('#vcRev').oninput=e=>{V.rev=+e.target.value;$('#vcRevV').textContent=V.rev+'%';sv()};
 $('#vcEch').oninput=e=>{V.echo=+e.target.value;$('#vcEchV').textContent=V.echo+'%';sv()};
 $('#vcGo').onclick=apply;$('#vcUn').onclick=undo;$('#vcCx').onclick=()=>{ctl.cancel=true};
 $('#vcDet').onclick=async()=>{if(busy)return;busy=true;ctl={cancel:false};const b=$('#vcDet'),cx=$('#vcCx');if(cx)cx.style.display='';ANA=null;
  try{const A=await getAna(orig,LBREC.take().sr,t=>{if(b)b.textContent=t});if(!A.notes.length)toast('Could not find clear singing. Try singing louder and closer.')}
  catch(e){toast(e&&e.message==='cancelled'?'Cancelled':'Could not analyse this take')}busy=false;draw()};
 if(man&&ANA&&ANA.buf===orig)bindRoll()}

LBREC.hooks.push(draw);
})();
