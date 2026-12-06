/* =====================================================================
   LB Music · ANDROID APP glue  (does nothing in a normal browser / PWA)
   Inside the Android app (Capacitor) this:
    - finds the music on the phone by itself (Android MediaStore), no folder to pick
    - lists it at once, then copies each song into the app the first time it is played or used
    - checks again whenever you open the app (and when you come back to it)
    - removes songs from the list when you delete them from the phone
   ===================================================================== */
(function(){
'use strict';
if(!window.LB_NATIVE)return;
const C=window.Capacitor,M=C.registerPlugin?C.registerPlugin('LBMedia'):(C.Plugins||{}).LBMedia;
if(!M){console.warn('LBMedia plugin missing');return}
let busy=false;
const clean=v=>{v=(v||'').trim();return!v||/^<?unknown>?$/i.test(v)?'':v};

/* hide the "pick a folder" things; they are not needed in the app */
const st=document.createElement('style');st.textContent='#syncB{display:none!important}';document.head.append(st);
function relabel(){const b=document.querySelector('.action button[onclick="connectFolder()"]');if(b){b.innerHTML='📱<br>Sync phone music';b.onclick=()=>nativeSync(true)}}
relabel();setTimeout(relabel,500);
window.connectFolder=()=>nativeSync(true);

async function nativeSync(ask){
 if(busy)return;busy=true;
 try{
  if(ask)toast('Looking for music on your phone…');
  const r=await M.scan(),list=(r&&r.songs)||[],seen=new Set(),fresh=[];
  for(const x of list){const k=x.name+'|'+x.size;seen.add(k);if(!KEY.has(k))fresh.push(x)}
  let n=0;
  for(const x of fresh){
   const p=parse(x.name),s={id:Date.now()+'_'+Math.random().toString(36).slice(2,7),name:x.name,size:x.size,title:clean(x.title)||p.title,artist:clean(x.artist)||p.artist,album:clean(x.album),dur:x.dur||0,added:Date.now(),plays:0,src:'device',uri:x.uri,mime:x.mime||'audio/mpeg',art:null};
   await dbPut(s);S.songs.push(s);KEY.add(key(s));n++;
   if(n%100===0){refresh();toast(`Adding your phone music… ${n} of ${fresh.length}`)}}
  const gone=S.songs.filter(s=>s.src==='device'&&!seen.has(key(s)));
  for(const s of gone)await delSong(s,true);
  refresh();
  if(n||gone.length)toast(`${n} new song${n===1?'':'s'} from your phone${gone.length?', '+gone.length+' removed':''} 🎵`);
  else if(ask)toast('Everything from your phone is already here ✅');
 }catch(e){
  const m=String((e&&e.message)||e);
  if(/denied/i.test(m))toast('Music access is off. Allow it so your songs can show up.','Settings',()=>{try{M.openSettings()}catch(_){}});
  else if(ask)toast('Could not read the phone music: '+m.slice(0,80));
 }finally{busy=false}}

/* the audio itself: straight from the phone's media store; if the app cannot stream it, the phone copies it to a temporary file first */
async function nativeFetch(s){
 const wrap=b=>new Blob([b],{type:s.mime||b.type||'audio/mpeg'});
 try{const r=await fetch(C.convertFileSrc(s.uri));if(r.ok){const b=await r.blob();if(b.size>0)return wrap(b)}}catch(e){}
 const t=await M.stage({uri:s.uri});
 try{const r=await fetch(C.convertFileSrc(t.path));if(!r.ok)throw new Error('read');return wrap(await r.blob())}
 finally{try{await M.unstage({path:t.path})}catch(e){}}}

let hid=0;document.addEventListener('visibilitychange',()=>{if(document.hidden)hid=Date.now();else if(hid&&Date.now()-hid>15000)nativeSync(false)});
window.nativeSync=nativeSync;window.nativeFetch=nativeFetch;
window.nativeExit=()=>{npDead=true;clearTimeout(npT);try{aL.pause();aO.pause()}catch(e){}try{M.clearNowPlaying()}catch(e){}try{M.exitApp()}catch(e){history.back()}};

/* ---- the "now playing" bar: Android notification / lock screen with previous, play-pause, next ---- */
let npT=0,npArtFor='',npAsked=false,npDead=false;
function npState(s){const a=au,playing=!!a.src&&!a.paused&&!a.ended,dur=isFinite(a.duration)&&a.duration>0?a.duration:(s.dur||0);
 return{id:String(s.id),title:s.title||'LB Music',artist:s.artist||'',album:s.album||'',playing,pos:Math.round((a.currentTime||0)*1000),dur:Math.round(dur*1000),speed:a.playbackRate||1}}
function npArt(s){return new Promise(res=>{try{const u=artURL(s);if(!u)return res('');const im=new Image();
 im.onload=()=>{try{const z=256,c=document.createElement('canvas');c.width=c.height=z;const k=Math.max(z/im.width,z/im.height),w=im.width*k,h=im.height*k;c.getContext('2d').drawImage(im,(z-w)/2,(z-h)/2,w,h);res((c.toDataURL('image/jpeg',.85).split(',')[1])||'')}catch(e){res('')}};
 im.onerror=()=>res('');im.src=u}catch(e){res('')}})}
function npPush(){if(npDead)return;clearTimeout(npT);npT=setTimeout(async()=>{
 if(npDead)return;if(window.LBVid&&window.LBVid.active())return;   /* a video is playing: it owns the notification / bubble */
 const s=cur();
 if(!s){if(npArtFor){npArtFor='';try{M.clearNowPlaying()}catch(e){}}return}
 try{await M.setNowPlaying(npState(s))}catch(e){return}
 if(npArtFor!==String(s.id)){npArtFor=String(s.id);const b=await npArt(s),c=cur();
  if(b&&c&&String(c.id)===String(s.id)){try{await M.setNowPlaying(Object.assign(npState(c),{art:b}))}catch(e){}}}
},150)}
[aL,aO].forEach(a=>['play','playing','pause','seeked','loadedmetadata','durationchange','ratechange','ended','emptied'].forEach(ev=>a.addEventListener(ev,()=>{
 if(a!==au)return;
 if(ev==='play'&&!npAsked){npAsked=true;try{if(!localStorage.getItem('lb_notifAsked')){localStorage.setItem('lb_notifAsked','1');setTimeout(()=>{try{M.askNotify()}catch(e){}},1200)}}catch(e){}}
 npPush()})));
try{M.addListener('mediaAction',e=>{const a=au,act=e&&e.action;try{
 if(window.LBVid&&window.LBVid.act(act))return;   /* buttons control the video when a video is the one playing */
 if(act==='play'){if(a.paused)toggle()}
 else if(act==='pause'){if(!a.paused)toggle()}
 else if(act==='next')next();
 else if(act==='prev')prev();
 else if(act==='seek'&&isFinite(e.pos))a.currentTime=e.pos/1000;
}catch(_){}})}catch(e){}
window.lbNP={M:M,push:npPush};   /* lets lb-look.js (mini video) use the same notification and bubble */
/* if the app finished starting before this file loaded, sync now (otherwise index.html starts it) */
if(window.LB_BOOTED)nativeSync(false);
})();
