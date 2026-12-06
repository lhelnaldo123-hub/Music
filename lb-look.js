/* =====================================================================
   LB Music · LOOK + PLAYER EXTRAS  (add-on)   Load LAST:  <script src="lb-look.js"></script>
   Needs lb-look.css.  Nothing here changes the old design unless you choose it in Settings.
    1. Progress lines: filled seek bar in the player + a thin line on the mini player (tap it to jump)
    2. Settings > Look: "Classic" (the old dark design, default) or "Clean white"
    3. Settings > Mini player: "Bar" (default) or a small floating glass bubble you can drag anywhere
    4. Play speed you set yourself (0.25x to 4x) in the player, Studio and the song menu
    5. Cover pictures: from the song file, else found online (iTunes) for songs that have none
    6. Tidy names such as  Adele_-_Easy_On_Me__Official_Video_(128k)  ->  Easy On Me · Adele
    7. Android app only: floating bubble over other apps when you leave the app (Settings)
   ===================================================================== */
(()=>{
if(window.__lbLook||typeof S==='undefined'||typeof cur==='undefined')return;window.__lbLook=1;
const Q=s=>document.querySelector(s),H=document.documentElement;
const C=window.Capacitor,NM=window.LB_NATIVE&&C?((C.Plugins&&C.Plugins.LBMedia)||(C.registerPlugin&&C.registerPlugin('LBMedia'))):null;
if(!S.set.look)S.set.look='classic';
if(!S.set.miniStyle)S.set.miniStyle='bar';
if(S.set.autoArt===undefined)S.set.autoArt=true;
const save=()=>SV('set',S.set);
const wrap=(name,fn)=>{const o=window[name];if(typeof o!=='function')return;window[name]=function(){const r=o.apply(this,arguments);try{fn.apply(this,arguments)}catch(e){console.warn('lb-look',name,e)}return r}};

/* ---------------- 2. look ---------------- */
function applyLook(){
 const clean=S.set.look==='clean',r=H.style;
 H.classList.toggle('lb-clean',clean);H.classList.toggle('lb-bubble',S.set.miniStyle==='bubble');
 if(clean){
  const ac=(getComputedStyle(H).getPropertyValue('--ac')||'#1de9c6').trim();
  r.setProperty('--bg','#f4f5f7');r.setProperty('--bgg','none');r.setProperty('--card','#fff');r.setProperty('--mut','#465061');
  r.setProperty('--acd','color-mix(in srgb,'+ac+' 62%,#000)');const tc=Q('#tc');if(tc)tc.content='#f4f5f7'}
 else['--card','--mut','--acd'].forEach(k=>r.removeProperty(k));
 bubUpdate()}
wrap('applyTheme',applyLook);

/* ---------------- 1. progress lines ---------------- */
const mini=Q('#mini'),seek=Q('#seek');
const pg=document.createElement('div');pg.id='lbProg';pg.innerHTML='<i></i>';mini.append(pg);
pg.onclick=e=>{e.stopPropagation();const r=pg.getBoundingClientRect();if(au.duration&&isFinite(au.duration))au.currentTime=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*au.duration};
const ring=p=>{const f=B.querySelector('.f');if(f)f.style.strokeDashoffset=(169.6*(1-p)).toFixed(1)};
function prog(){const a=au,p=a&&a.duration&&isFinite(a.duration)?Math.min(1,a.currentTime/a.duration):0;
 mini.style.setProperty('--p',p.toFixed(4));if(seek&&!seekDrag)seek.style.setProperty('--sp',(p*100).toFixed(2)+'%');ring(p)}
let seekDrag=false;
seek.addEventListener('input',()=>{seekDrag=true;seek.style.setProperty('--sp',(seek.value/10)+'%')});
seek.addEventListener('change',()=>{seekDrag=false});
[aL,aO].forEach(a=>['timeupdate','seeked','loadedmetadata','durationchange','emptied'].forEach(ev=>a.addEventListener(ev,()=>{if(a===au)prog()})));

/* ---------------- 3. floating bubble inside the app / website ---------------- */
const B=document.createElement('div');B.id='lbBub';
B.innerHTML='<div class="bk"><svg class="rg" viewBox="0 0 60 60"><circle class="t" cx="30" cy="30" r="27"/><circle class="f" cx="30" cy="30" r="27"/></svg><div class="cv2"></div></div><div class="bb"><button data-a="prev" aria-label="Previous">⏮</button><button data-a="play" aria-label="Play or pause">⏸</button><button data-a="next" aria-label="Next">⏭</button><button data-a="open" aria-label="Open player">⤢</button></div>';
document.body.append(B);
let BP=LS('bub',{side:'r',y:.6}),ot=0,bKey='';
const setOpen=v=>{B.classList.toggle('open',v);clearTimeout(ot);if(v)ot=setTimeout(()=>setOpen(false),5000)};
function place(){const y=Math.max(8,Math.min(innerHeight-70,(BP.y||.6)*innerHeight));B.style.top=y+'px';
 B.classList.toggle('r',BP.side==='r');
 if(BP.side==='r'){B.style.left='auto';B.style.right='8px'}else{B.style.right='auto';B.style.left='8px'}}
function bubUpdate(){
 const s=cur(),full=Q('#full').classList.contains('on'),show=S.set.miniStyle==='bubble'&&!!s&&!full;
 B.classList.toggle('on',show);if(!show){setOpen(false);return}
 const a=artURL(s),k=s.id+'|'+(a||'');
 if(k!==bKey){bKey=k;const cv=B.querySelector('.cv2');cv.style.backgroundImage=a?'url('+a+')':grad(s);cv.innerHTML=(a?'':'♫')+'<b>▶</b>'}
 const pl=!!(au&&au.src&&!au.paused);B.classList.toggle('pa',!pl);B.querySelector('[data-a=play]').textContent=pl?'⏸':'▶';
 if(!dr)place()}
/* a tap on the bubble must never also tap what is under it (the song row, the player buttons…): ignore clicks for a moment after any bubble touch */
let ghost=0;document.addEventListener('click',e=>{if(Date.now()<ghost){e.stopPropagation();e.preventDefault()}},true);
let dr=null;
B.addEventListener('pointerdown',e=>{dr={x:e.clientX,y:e.clientY,r:B.getBoundingClientRect(),moved:false,b:e.target.closest('button')};try{B.setPointerCapture(e.pointerId)}catch(_){}});
B.addEventListener('pointermove',e=>{if(!dr)return;const dx=e.clientX-dr.x,dy=e.clientY-dr.y;
 if(!dr.moved){if(Math.hypot(dx,dy)<9)return;dr.moved=true;B.style.transition='none'}
 B.style.right='auto';B.style.left=Math.max(0,Math.min(innerWidth-dr.r.width,dr.r.left+dx))+'px';B.style.top=Math.max(4,Math.min(innerHeight-64,dr.r.top+dy))+'px'});
B.addEventListener('pointerup',e=>{const d=dr;dr=null;if(!d)return;ghost=Date.now()+700;try{e.preventDefault()}catch(_){}
 if(d.moved){const r=B.getBoundingClientRect(),mid=r.left+r.width/2;BP={side:mid<innerWidth/2?'l':'r',y:r.top/innerHeight};SV('bub',BP);
  B.style.transition='left .2s ease';B.style.left=(BP.side==='l'?8:innerWidth-8-r.width)+'px';setTimeout(()=>{B.style.transition='';place()},230);return}
 if(d.b){const a=d.b.dataset.a;if(a==='prev')prev();else if(a==='next')next();else if(a==='play')toggle();else if(a==='open'){openFull();setOpen(false);return}setOpen(true)}
 else setOpen(!B.classList.contains('open'))});
B.addEventListener('pointercancel',()=>{dr=null;place()});
addEventListener('resize',()=>{if(B.classList.contains('on'))place()});
new MutationObserver(bubUpdate).observe(Q('#full'),{attributes:true,attributeFilter:['class']});

/* ---------------- 4. play speed (set it yourself) ---------------- */
const SPD=[.5,.75,1,1.25,1.5,2,2.5,3,4],spb=document.createElement('button');
spb.id='lbSpd';spb.className='lbspd';spb.setAttribute('aria-label','Play speed');
Q('#tTot').parentElement.insertBefore(spb,Q('#tTot'));
function spdLabel(){spb.textContent='⏩ '+(+(+S.set.speed).toFixed(2))+'x';spb.classList.toggle('on',+S.set.speed!==1)}
function syncPanel(box){const v=+S.set.speed||1;box.querySelector('.big').textContent=(+v.toFixed(2))+'x';
 const r=box.querySelector('input');r.value=v;r.style.setProperty('--sp',((v-.25)/3.75*100)+'%');
 box.querySelectorAll('[data-v]').forEach(b=>b.classList.toggle('on',+b.dataset.v===v))}
function setSp(v){v=Math.round(Math.max(.25,Math.min(4,+v||1))*100)/100;S.set.speed=v;save();
 [aL,aO].forEach(a=>{try{a.playbackRate=v}catch(e){}});spdLabel();document.querySelectorAll('.lbsp').forEach(syncPanel)}
function panel(box){box.classList.add('lbsp');
 box.innerHTML='<div class="big"></div><div class="row2"><button class="step" data-d="-.05" aria-label="Slower">−</button><input type="range" min=".25" max="4" step=".05"><button class="step" data-d=".05" aria-label="Faster">+</button></div><div class="chips">'+SPD.map(v=>'<button class="chip" data-v="'+v+'">'+v+'x</button>').join('')+'</div><small>Any speed from 0.25x to 4x. The voice keeps its normal sound.</small>';
 box.querySelector('input').oninput=e=>setSp(e.target.value);
 box.querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>setSp((+S.set.speed||1)+ +b.dataset.d));
 box.querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>setSp(b.dataset.v));syncPanel(box)}
window.setSpeed=setSp;
window.speedSheet=()=>{const w=document.createElement('div');panel(w);sheet('⏩ Play speed',[],w)};
spb.onclick=()=>window.speedSheet();
wrap('buildLive',()=>{const sp=Q('#speeds');if(sp){sp.classList.remove('chips');panel(sp)}});
{const sp=Q('#speeds');if(sp){sp.classList.remove('chips');panel(sp)}}
spdLabel();

/* ---------------- 6. tidy names ---------------- */
const NOISE='[\\(\\[]\\s*(?:official\\s*)?(?:music\\s*)?(?:lyrics?\\s*)?(?:video|audio|visuali[sz]er|hd|hq|4k|mv|lyrics?)\\s*[\\)\\]]|[\\(\\[]\\s*\\d{2,3}\\s*k(?:bps)?\\s*[\\)\\]]|\\bofficial\\s*(?:music\\s*)?(?:lyric\\s*)?(?:video|audio)\\b';
const NG=new RegExp(NOISE,'gi'),NT=new RegExp(NOISE,'i');
const cleanName=t=>String(t||'').replace(/_+/g,' ').replace(NG,' ').replace(/\s*[-–|]\s*(?:youtube|ytmp3\S*|y2mate\S*)\s*$/i,'').replace(/\s{2,}/g,' ').replace(/^[\s\-–]+|[\s\-–]+$/g,'').trim();
const unk=a=>!a||/^<?unknown( artist)?>?$/i.test(a);
function tidyOne(s){
 if(s.tdy||s.online)return false;s.tdy=1;
 const raw=s.title||'';if(!(/_/.test(raw)||NT.test(raw)||/_/.test(s.artist||'')))return false;
 let t=cleanName(raw),a=/_/.test(s.artist||'')?cleanName(s.artist):(s.artist||'');
 if(unk(a)){const i=t.indexOf(' - ');if(i>0){a=t.slice(0,i).trim();t=t.slice(i+3).trim()}}
 else{const pre=a.toLowerCase()+' - ';if(t.toLowerCase().startsWith(pre))t=t.slice(pre.length).trim()}
 if(!t)t=raw;const na=a||'Unknown artist';
 if(t===s.title&&na===s.artist)return false;
 s.title=t;s.artist=na;return true}
let tdT=0;
function tidyAll(){let ch=0;for(const s of S.songs)if(!s.tdy&&tidyOne(s)){ch++;dbPut(s)}else if(!s.tdy)s.tdy=1;
 if(ch){clearTimeout(tdT);tdT=setTimeout(()=>refresh(),50)}}

/* ---------------- 5. cover pictures ---------------- */
const artQ=[];let artBusy=false,artPause=0,artEnq=0,artRf=0;
const wantArt=s=>s&&!s.online&&!s.art&&!s.artUrl&&!s.noArt;
const nrm=x=>String(x||'').toLowerCase().replace(/[^\p{L}\p{N} ]+/gu,' ').replace(/\s+/g,' ').trim();
function artFor(s,first){if(!S.set.autoArt||!wantArt(s)||artQ.includes(s))return;first?artQ.unshift(s):artQ.push(s);artPump()}
async function artPump(){if(artBusy)return;artBusy=true;
 try{while(artQ.length){const w=artPause-Date.now();if(w>0)await new Promise(r=>setTimeout(r,w));
  const s=artQ.shift();if(!wantArt(s)||!S.songs.includes(s))continue;const net=await artOne(s);await new Promise(r=>setTimeout(r,net?3200:120))}}
 finally{artBusy=false}}
async function itunesArt(s){
 const a=unk(s.artist)?'':s.artist,t=s.title,q=(a+' '+t).trim();if(!q||!navigator.onLine)return{skip:1};
 const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),9000);
 try{const r=await fetch('https://itunes.apple.com/search?media=music&entity=song&limit=6&term='+encodeURIComponent(q),{signal:ac.signal});
  if(r.status===403||r.status===429)return{wait:1};if(!r.ok)return{skip:1};
  const j=await r.json(),nt=nrm(t),na=nrm(a);
  const hit=(j.results||[]).find(x=>{const tt=nrm(x.trackName),aa=nrm(x.artistName);
   const tmatch=nt.length>=2&&tt&&(tt===nt||tt.includes(nt)||nt.includes(tt)),amatch=!na||aa.includes(na.split(' ')[0])||na.includes(aa.split(' ')[0]);return tmatch&&amatch});
  if(!hit||!hit.artworkUrl100)return{none:1};
  const url=hit.artworkUrl100.replace('100x100','600x600');
  try{const b=await(await fetch(url,{signal:ac.signal})).blob(),sm=await smallArt(b);if(sm)return{blob:sm}}catch(e){}
  return{url}}
 catch(e){return{skip:1}}finally{clearTimeout(tm)}}
async function artOne(s){
 let got=null,net=false;
 try{const r=await tx('blobs','readonly',b=>b.get(s.id));if(r&&r.blob){const t=await tags(r.blob);if(t.art)got={blob:t.art}}}catch(e){}
 if(!got){net=true;const r=await itunesArt(s);
  if(r.wait){artPause=Date.now()+60000;artQ.unshift(s);return false}
  if(r.blob||r.url)got=r;else if(r.none)got={none:1};else return net}
 if(got.blob)s.art=got.blob;else if(got.url)s.artUrl=got.url;else s.noArt=1;
 try{await dbPut(s)}catch(e){}
 if(got.blob||got.url){delete ART[s.id];clearTimeout(artRf);artRf=setTimeout(()=>{bKey='';refresh()},500)}
 return net}
function artEnqueue(){const n=Date.now();if(n-artEnq<3000||!S.set.autoArt)return;artEnq=n;
 const c=cur();if(c)artFor(c,true);
 S.songs.filter(wantArt).sort((a,b)=>b.added-a.added).slice(0,30).forEach(s=>artFor(s))}

/* ---------------- hooks ---------------- */
wrap('ui',()=>{bubUpdate();prog();spdLabel()});
wrap('refresh',()=>{if(!S.songs.length)return;clearTimeout(tdT);tdT=setTimeout(()=>{tidyAll();artEnqueue()},120)});
wrap('load',()=>{setTimeout(()=>{const c=cur();if(c){bKey='';artFor(c,true);bubUpdate()}},800)});

/* ---------------- settings boxes ---------------- */
function box(t,d){const x=document.createElement('div');x.className='set';x.innerHTML='<b>'+t+'</b><div class="mut">'+(d||'')+'</div>';return x}
function btn(x,t,fn,on){const y=document.createElement('button');y.className='pill'+(on?' sel':'');y.textContent=t;y.onclick=fn;x.append(y);return y}
async function nbToggle(forceOn){
 if(!NM)return;try{const st=await NM.bubbleStatus(),on=forceOn===true?true:!st.enabled;await NM.setBubble({enabled:on});
  if(on&&!st.granted)toast('Allow “Display over other apps” for LB Music, then come back.','Open',()=>{try{NM.openOverlaySettings()}catch(e){}});
  else toast(on?'Bubble is on. Leave the app to see it 🫧':'Bubble is off');
  if(PAGE==='settings')renderSettings()}catch(e){toast('Could not change that: '+String((e&&e.message)||e).slice(0,60))}}
function addSettings(){
 const b=Q('#setBody');if(!b||b.querySelector('.lbset'))return;
 const ref=[...b.children].find(c=>/Colour themes/.test(c.textContent));
 const put=x=>{x.classList.add('lbset');ref?b.insertBefore(x,ref):b.append(x)};
 let x=box('🖼️ Look','Pick how the app looks. You can change it back any time.');
 btn(x,'Classic (dark)'+(S.set.look!=='clean'?' ✓':''),()=>{S.set.look='classic';save();applyTheme();renderSettings()},S.set.look!=='clean');
 btn(x,'Clean white'+(S.set.look==='clean'?' ✓':''),()=>{S.set.look='clean';save();applyTheme();renderSettings()},S.set.look==='clean');put(x);
 x=box('🎵 Mini player','Bar sits above the menu. Bubble is a small glass icon you drag anywhere, tap it for ⏮ ⏯ ⏭.');
 btn(x,'Bar'+(S.set.miniStyle!=='bubble'?' ✓':''),()=>{S.set.miniStyle='bar';save();applyLook();renderSettings()},S.set.miniStyle!=='bubble');
 btn(x,'Floating bubble'+(S.set.miniStyle==='bubble'?' ✓':''),()=>{S.set.miniStyle='bubble';save();applyLook();renderSettings()},S.set.miniStyle==='bubble');put(x);
 if(NM){x=box('🫧 Bubble outside the app','Shows the floating bubble over other apps when you leave LB Music, so you can change songs from anywhere. Needs “Display over other apps”.');
  const bt=btn(x,'…',()=>nbToggle());put(x);
  NM.bubbleStatus().then(st=>{bt.textContent=st.enabled?(st.granted?'On ✓ (tap to turn off)':'Waiting for permission — tap to retry'):'Turn on';bt.classList.toggle('sel',!!st.enabled);
   if(st.enabled&&!st.granted)bt.onclick=()=>{try{NM.openOverlaySettings()}catch(e){}}}).catch(()=>{bt.textContent='Turn on'})}
 x=box('🖼️ Cover pictures','Finds each song’s picture from the song file, or online, when it has none.');
 btn(x,S.set.autoArt?'Auto-find: On ✓':'Auto-find: Off',()=>{S.set.autoArt=!S.set.autoArt;save();if(S.set.autoArt)artEnqueue();renderSettings()},S.set.autoArt);
 btn(x,'Find covers now',()=>{const l=S.songs.filter(s=>!s.online&&!s.art&&!s.artUrl);l.forEach(s=>{delete s.noArt});S.set.autoArt=true;save();
  if(!l.length)return toast('Every song already has a picture ✅');l.forEach(s=>artFor(s));toast('Looking for '+l.length+' covers in the background…')});put(x)}
if(typeof R!=='undefined'){wrap('renderSettings',addSettings);R.settings=window.renderSettings}

/* ---------------- Android: offer the outside bubble once ---------------- */
if(NM){let asked=false;aL.addEventListener('play',()=>{if(asked)return;asked=true;try{if(LS('bubAsk',0))return;SV('bubAsk',1)}catch(e){}
 setTimeout(()=>{NM.bubbleStatus().then(st=>{if(!st.enabled)toast('Show a floating music bubble when you leave the app?','Turn on',()=>nbToggle(true))}).catch(()=>{})},5000)})}

applyLook();
if(window.LB_BOOTED){tidyAll();artEnqueue()}
else{const iv=setInterval(()=>{if(window.LB_BOOTED){clearInterval(iv);tidyAll();artEnqueue();bubUpdate()}},400)}
bubUpdate();prog();
})();

/* =====================================================================
   LB Music · MINI VIDEO  (add-on, lives at the very end of lb-look.js)
   Tap ⌄ (or the phone's back button) on a video: instead of stopping, the video shrinks into a small
   floating window that keeps playing while you browse any page. Drag it by its top strip.
   Buttons: ⏯ play/pause · ⏭ next video · ⤢ open big again · ✕ close.
   Playing a song pauses the video, and playing a video pauses the song (one at a time).
   ===================================================================== */
(()=>{
if(window.__lbMiniVid)return;window.__lbMiniVid=1;
const $=s=>document.querySelector(s),vid=$('#vid'),vF=$('#vF'),vX=$('#vX');
if(!vid||!vF||!vX)return;

const css=document.createElement('style');
css.textContent=`
#vid.on.mini{display:block;inset:auto;left:auto;top:auto;right:10px;bottom:calc(158px + env(safe-area-inset-bottom,0px));width:min(250px,64vw);height:auto;padding:0;background:#000;border-radius:14px;overflow:hidden;z-index:70;box-shadow:0 10px 28px #000b;border:1px solid #ffffff28}
#vid.mini>*:not(#vF):not(#mvBar){display:none!important}
#vid.mini #vF{border-radius:0;width:100%;margin:0}
#mvBar{display:none}
#vid.mini #mvBar{display:flex;align-items:center;gap:2px;height:36px;padding:0 4px 0 10px;background:#12161d;touch-action:none;user-select:none;-webkit-user-select:none}
#mvBar b{flex:1;min-width:0;font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff}
#mvBar button{width:32px;height:32px;border-radius:8px;background:transparent;color:#fff;font-size:16px;display:grid;place-items:center;flex:none}
#mvBar button:active{background:#ffffff22}`;
document.head.append(css);

vid.insertAdjacentHTML('afterbegin','<div id="mvBar"><b id="mvT"></b><button id="mvP" aria-label="Play or pause">⏸</button><button id="mvN" aria-label="Next video">⏭</button><button id="mvE" aria-label="Open big">⤢</button><button id="mvC" aria-label="Close video">✕</button></div>');
const bar=$('#mvBar'),mvT=$('#mvT'),mvP=$('#mvP');
const isMini=()=>vid.classList.contains('mini');
const send=fn=>{const fr=$('#vIf');try{fr&&fr.contentWindow.postMessage(JSON.stringify({event:'command',func:fn,args:''}),'*')}catch(e){}};
const title=()=>{const t=$('#vT');mvT.textContent=(t&&t.textContent)||'Video'};
let POS=null,userAct=0,playing=true;
try{POS=JSON.parse(localStorage.getItem('lb_mvpos')||'null')}catch(e){}

function setXY(x,y){
 const w=vid.offsetWidth,h=vid.offsetHeight;
 x=Math.max(4,Math.min(innerWidth-w-4,x));y=Math.max(4,Math.min(innerHeight-h-4,y));
 vid.style.left=x+'px';vid.style.top=y+'px';vid.style.right='auto';vid.style.bottom='auto';POS={x,y}}
function applyPos(){if(POS&&isFinite(POS.x)&&isFinite(POS.y))setXY(POS.x,POS.y)}
function icon(){mvP.textContent=playing?'⏸':'▶'}

/* ---- Android app: tell the phone a video is playing, so it keeps going outside the app and the floating bubble shows (same as songs) ---- */
const NP=window.lbNP;let vpos=0,vdur=0,lastPush=0,keepBg=false;
const vActive=()=>vid.classList.contains('on')&&!!$('#vIf');
function vPush(force){
 if(!NP||!vActive())return;const t=Date.now();if(!force&&t-lastPush<4000)return;lastPush=t;
 const f=$('#vIf'),m=((f&&f.src||'').match(/embed\/([\w-]{11})/)||[])[1]||'';
 try{NP.M.setNowPlaying({id:'v:'+m,title:($('#vT')&&$('#vT').textContent)||'Video',artist:'Music video',album:'',playing:playing,pos:Math.round(vpos*1000),dur:Math.round(vdur*1000),speed:1})}catch(e){}}
window.LBVid={
 active:()=>vActive()&&playing,
 act:a=>{
  let mine=false;try{mine=vActive()&&(playing||au.paused)}catch(e){}
  if(!mine)return false;
  if(a==='play'&&!playing){playing=true;send('playVideo');icon();vPush(true)}
  else if(a==='pause'&&playing){keepBg=false;playing=false;send('pauseVideo');icon();vPush(true)}
  else if(a==='next'){const n=$('#vNext');if(n){n.click();userAct=0}}
  return true}
};

function minimize(){vid.classList.add('mini');vid.style.cssText='';title();icon();requestAnimationFrame(applyPos)}
function expand(){vid.classList.remove('mini');vid.style.cssText=''}
function closeMini(){send('pauseVideo');vid.classList.remove('mini','on');vid.style.cssText='';vF.innerHTML='';playing=false;if(NP)NP.push()}

/* ⌄ and the phone's back button both click #vX: shrink instead of stopping the video */
document.addEventListener('click',e=>{
 if(e.target.closest('#mvBar'))return;
 userAct=Date.now();
 if(e.target.closest('#vX')&&vid.classList.contains('on')&&!isMini()&&$('#vIf')){e.stopImmediatePropagation();e.preventDefault();minimize()}
},true);

/* buttons on the little window */
mvP.onclick=()=>{playing=!playing;send(playing?'playVideo':'pauseVideo');icon()};
$('#mvN').onclick=()=>{const n=$('#vNext');if(n){n.click();userAct=0}};
$('#mvE').onclick=expand;
$('#mvC').onclick=closeMini;

/* drag it by the top strip */
let dr=null;
bar.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;const r=vid.getBoundingClientRect();dr={x:e.clientX,y:e.clientY,l:r.left,t:r.top};try{bar.setPointerCapture(e.pointerId)}catch(_){}});
bar.addEventListener('pointermove',e=>{if(dr)setXY(dr.l+e.clientX-dr.x,dr.t+e.clientY-dr.y)});
const endDrag=()=>{if(!dr)return;dr=null;try{localStorage.setItem('lb_mvpos',JSON.stringify(POS))}catch(e){}};
bar.addEventListener('pointerup',endDrag);bar.addEventListener('pointercancel',endDrag);
addEventListener('resize',()=>{if(isMini()&&POS)applyPos()});

/* keep the title in step, and the play/pause icon in step with the real video */
new MutationObserver(title).observe($('#vT'),{childList:true,characterData:true,subtree:true});
addEventListener('message',e=>{
 if(!/youtube/.test(e.origin))return;
 let d;try{d=typeof e.data==='string'?JSON.parse(e.data):e.data}catch(x){return}
 if(!d)return;
 let s=null;
 if(d.event==='infoDelivery'&&d.info&&typeof d.info.playerState==='number')s=d.info.playerState;
 else if(d.event==='onStateChange'&&typeof d.info==='number')s=d.info;
 if(d.event==='infoDelivery'&&d.info){if(typeof d.info.currentTime==='number')vpos=d.info.currentTime;if(typeof d.info.duration==='number'&&d.info.duration>0)vdur=d.info.duration}
 if(s===2&&document.hidden&&keepBg){setTimeout(()=>{if(document.hidden&&keepBg)send('playVideo')},400)}   /* YouTube paused itself while the app is left: start it again */
 if(s!==null&&s>=0){const was=playing;playing=(s===1||s===3);icon();if(was!==playing)vPush(true);else if(playing)vPush(false)}
 else if(playing)vPush(false);
});

/* a new video was loaded: if you tapped it yourself, open it big; if it was autoplay / ⏭, stay small */
new MutationObserver(()=>{
 if(!$('#vIf'))return;
 vpos=0;vdur=0;lastPush=0;playing=true;icon();vPush(true);
 if(isMini()&&Date.now()-userAct<2000)expand()
}).observe(vF,{childList:true});

/* the video overlay was closed some other way (🎧 Play song only): leave small mode */
new MutationObserver(()=>{if(vid.classList.contains('on'))return;if(isMini()){vid.classList.remove('mini');vid.style.cssText=''}playing=false;if(NP)NP.push()}).observe(vid,{attributes:true,attributeFilter:['class']});

document.addEventListener('visibilitychange',()=>{keepBg=document.hidden&&playing&&vActive()});

/* one at a time: a song starting pauses the video */
try{[aL,aO].forEach(a=>a.addEventListener('play',()=>{if(vid.classList.contains('on')&&$('#vIf')){send('pauseVideo');playing=false;icon()}}))}catch(e){}
})();
