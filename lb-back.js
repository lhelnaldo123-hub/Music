/* LB Music – Back button.
   Back closes whatever is open (player, menu, video, studio screens), then goes back a page,
   and on the home page asks "Exit LB Music?" with Yes / No. Pressing back again while that
   question is showing also exits.  Works in the Android app and in the website / installed PWA. */
(function(){
'use strict';
var armed=false,asking=false,exiting=false,timer=0,box;

/* ---- the small question at the bottom ---- */
var st=document.createElement('style');
st.textContent='#lbExit{position:fixed;left:14px;right:14px;bottom:calc(76px + env(safe-area-inset-bottom,0px));z-index:400;background:#2b3038;color:#fff;border-radius:14px;padding:12px 14px;display:none;align-items:center;gap:10px;box-shadow:0 8px 24px #0008;font-size:14px}'+
'#lbExit.on{display:flex}#lbExit b{flex:1;font-weight:600}#lbExit button{padding:8px 16px;border-radius:18px;font-weight:700;font-size:13px}'+
'#lbExit .n{background:rgba(255,255,255,.12);color:#fff}#lbExit .y{background:#ff5d5d;color:#fff}';
(document.head||document.documentElement).appendChild(st);
function build(){
  if(box)return;
  box=document.createElement('div');box.id='lbExit';
  box.innerHTML='<b>Press back again to exit</b><button class="n" type="button">Stay</button><button class="y" type="button">Exit</button>';
  box.querySelector('.n').onclick=hide;
  box.querySelector('.y').onclick=quit;
  document.body.appendChild(box);
}
function ask(){build();asking=true;
  var m=document.getElementById('mini'),n=document.getElementById('nav'),top=innerHeight-64;     // sit just above the mini player / bottom bar
  try{if(m&&getComputedStyle(m).display!=='none')top=m.getBoundingClientRect().top;else if(n)top=n.getBoundingClientRect().top}catch(e){}
  box.style.bottom=Math.max(12,innerHeight-top+10)+'px';
  box.classList.add('on');clearTimeout(timer);timer=setTimeout(hide,3500)}
function hide(){asking=false;clearTimeout(timer);if(box)box.classList.remove('on')}

/* ---- leave the app ---- */
function quit(){
  hide();exiting=true;
  try{if(window.nativeExit){window.nativeExit();return}}catch(e){}
  try{window.close()}catch(e){}
  history.go(-(trapDepth+1));     // step back over our own history entries; from the first page this leaves the app / site
}

/* ---- find what is open on top ---- */
var IGNORE={nav:1,mini:1,toast:1,splash:1,lbExit:1,lbMini:1,net:1};
var CLOSERS={full:function(){closeFull()},sbg:function(){closeSheet()},vid:function(){closeVid()},intro:function(){var b=document.getElementById('iSkip');b&&b.click()}};
function topOverlay(){
  var vw=innerWidth,vh=innerHeight,best=null,bz=-1,kids=document.body.children;
  for(var i=0;i<kids.length;i++){
    var el=kids[i];
    if(IGNORE[el.id]||el.tagName==='SCRIPT'||el.tagName==='STYLE')continue;
    var cs=getComputedStyle(el);
    if(cs.position!=='fixed'||cs.display==='none'||cs.visibility==='hidden'||+cs.opacity<.05)continue;
    var r=el.getBoundingClientRect();
    if(r.width<vw*.6||r.height<vh*.4)continue;
    if(r.top>vh*.5||r.bottom<vh*.5)continue;      // slid off-screen (closed)
    var z=parseInt(cs.zIndex,10);if(isNaN(z))z=0;
    if(z>=bz){bz=z;best=el}
  }
  return best;
}
function closeEl(el){
  if(CLOSERS[el.id]){try{CLOSERS[el.id]();return true}catch(e){}}
  var bs=el.querySelectorAll('button,a,[role=button]');
  for(var i=0;i<bs.length;i++){
    var b=bs[i];if(b.disabled)continue;
    var t=(b.textContent||'').trim(),k=(b.id||'')+' '+(b.className&&b.className.baseVal===undefined?b.className:'');
    if(/^(close|cancel|back|done|skip|no thanks|✕|✖|×|‹|⌄|←)$/i.test(t)||/close|cancel|back/i.test(k)||/^(vX|mtX|busyX)$/.test(b.id)){b.click();return true}
  }
  return false;
}

/* ---- what "back" does ---- */
function onBack(){
  if(asking){quit();return}                                   // second press = yes
  var ov=topOverlay();
  if(ov&&closeEl(ov))return;
  if(window.lbSelActive&&window.lbSelActive()){window.lbSelExit();return}   // long-press selecting is on: back just cancels it
  if(typeof PAGE!=='undefined'&&PAGE!=='music'&&typeof show==='function'){
    var p=(typeof HIST!=='undefined'&&HIST.pop())||'music';
    show(p,true);return;
  }
  ask();
}
window.lbBack=function(){onBack();return 1};

/* ---- hook into the phone's / browser's back ---- */
var trapDepth=0;
function arm(){
  if(armed||window.LB_NATIVE)return;armed=true;
  try{history.replaceState({lb:0},'');history.pushState({lb:1},'');trapDepth=1}catch(e){armed=false}
}
['pointerdown','touchstart','keydown'].forEach(function(ev){addEventListener(ev,arm,{once:false,passive:true,capture:true})});
addEventListener('popstate',function(){
  if(!armed||exiting)return;
  try{history.pushState({lb:1},'')}catch(e){}        // put our entry back so the next back press is caught too
  onBack();
});
})();
