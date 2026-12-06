/* LB Music – full song lists + long-press select.
   1. Lists (More, Downloads & Local Music, artists, albums, search…) show ALL songs from top to bottom.
      No "Show all" button any more.
   2. Playing a song no longer rebuilds the list, so you stay exactly where you are.
   3. Long-press a song to start selecting. Tap more songs to add them, then use the bar at the bottom:
      Play, Play next, Add to queue, Favourite, Add to playlist, Share, Delete.  */
(function(){
'use strict';
var SEL=new Set(),SELLIST=[],MODE=false,LSIG='';

/* ---------- look ---------- */
var st=document.createElement('style');
st.textContent=
'.row{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;position:relative;transition:background .15s}'+
'.row .chk{display:none;flex:0 0 auto;width:24px;height:24px;border-radius:50%;border:2px solid rgba(160,170,185,.7);align-items:center;justify-content:center;font-size:14px;font-weight:900;color:transparent;margin-right:-2px}'+
'body.lbselmode .row .chk{display:flex}'+
'body.lbselmode .row .ib{display:none}'+
'.row.sel{background:color-mix(in srgb,var(--ac,#1de9c6) 16%,transparent);border-radius:14px}'+
'.row.sel .chk{background:var(--ac,#1de9c6);border-color:var(--ac,#1de9c6);color:#04201c}'+
'#lbsTop,#lbsBar{position:fixed;left:0;right:0;z-index:45;display:none}'+
'#lbsTop{top:0;padding:calc(10px + env(safe-area-inset-top,0px)) 12px 10px;align-items:center;gap:10px;background:#1a1e25;color:#fff;border-bottom:1px solid rgba(255,255,255,.09);transform:translateY(-100%);transition:transform .22s}'+
'#lbsTop b{flex:1;font-size:16px}'+
'#lbsTop button{padding:8px 14px;border-radius:18px;font-weight:700;font-size:13px;background:rgba(255,255,255,.1);color:inherit}'+
'#lbsTop .x{width:38px;height:38px;padding:0;font-size:18px;border-radius:50%}'+
'#lbsBar{bottom:0;max-width:640px;margin:0 auto;padding:8px 6px calc(8px + env(safe-area-inset-bottom,0px));background:#1a1e25;color:#fff;border:1px solid rgba(255,255,255,.09);border-radius:24px 24px 0 0;box-shadow:0 -8px 28px rgba(0,0,0,.45);overflow-x:auto;scrollbar-width:none;justify-content:space-around;gap:2px;transform:translateY(110%);transition:transform .22s}'+
'#lbsBar button{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;gap:3px;padding:7px 2px;border-radius:14px;font-size:10.5px;font-weight:600;color:inherit}'+
'#lbsBar button span{font-size:21px;line-height:1}'+
'#lbsBar button:active{background:rgba(255,255,255,.12)}'+
'#lbsBar button.dng{color:#ff6b6b}'+
'body.lbselmode #lbsTop,body.lbselmode #lbsBar{display:flex}'+
'body.lbselmode.lbsin #lbsTop,body.lbselmode.lbsin #lbsBar{transform:none}'+
'body.lbselmode #nav,body.lbselmode #mini{visibility:hidden}'+
/* Clean white look: light bars with dark text */
'html.lb-clean #lbsTop,html.lb-clean #lbsBar{background:#fff;color:#1a1d24;border-color:rgba(0,0,0,.1)}'+
'html.lb-clean #lbsTop{box-shadow:0 6px 24px rgba(0,0,0,.16)}html.lb-clean #lbsBar{box-shadow:0 -6px 24px rgba(0,0,0,.16)}'+
'html.lb-clean #lbsTop button{background:rgba(0,0,0,.07);color:#1a1d24}'+
'html.lb-clean #lbsBar button{color:#1a1d24}html.lb-clean #lbsBar button:active{background:rgba(0,0,0,.08)}html.lb-clean #lbsBar button.dng{color:#e5383b}'+
'html.lb-clean .row .chk{border-color:rgba(60,70,90,.55)}';
(document.head||document.documentElement).appendChild(st);

var top=document.createElement('div');top.id='lbsTop';
top.innerHTML='<button class="x" type="button" aria-label="Cancel">✕</button><b id="lbsN">0 selected</b><button class="all" type="button">Select all</button>';
var bar=document.createElement('div');bar.id='lbsBar';
var ACT=[['▶','Play','play'],['⏭','Play next','next'],['☰','Queue','queue'],['❤️','Favourite','fav'],['⊞','Playlist','pl'],['📤','Share','share'],['🗑️','Delete','del']];
bar.innerHTML=ACT.map(function(a){return '<button type="button" data-a="'+a[2]+'"'+(a[2]==='del'?' class="dng"':'')+'><span>'+a[0]+'</span>'+a[1]+'</button>'}).join('');
function mount(){document.body.appendChild(top);document.body.appendChild(bar)}
if(document.body)mount();else addEventListener('DOMContentLoaded',mount);
top.querySelector('.x').onclick=function(){exit()};
top.querySelector('.all').onclick=function(){
  var all=SELLIST.length&&SELLIST.every(function(s){return SEL.has(s.id)});
  if(all)SEL.clear();else SELLIST.forEach(function(s){SEL.add(s.id)});
  paint()};
bar.onclick=function(e){var b=e.target.closest('button[data-a]');if(b)act(b.dataset.a)};

/* ---------- select mode ---------- */
function picked(){return SELLIST.filter(function(s){return SEL.has(s.id)})}
function paint(){
  document.querySelectorAll('.row[data-id]').forEach(function(r){r.classList.toggle('sel',SEL.has(r.dataset.id))});
  var n=SEL.size;document.getElementById('lbsN').textContent=n+(n===1?' song selected':' songs selected');
  var all=SELLIST.length&&SELLIST.every(function(s){return SEL.has(s.id)});
  top.querySelector('.all').textContent=all?'Clear all':'Select all';
  if(!n)exit()}
function enter(s,list){
  SELLIST=list.slice();SEL=new Set([s.id]);MODE=true;
  document.body.classList.add('lbselmode');
  requestAnimationFrame(function(){requestAnimationFrame(function(){document.body.classList.add('lbsin')})});
  try{navigator.vibrate&&navigator.vibrate(18)}catch(e){}
  paint()}
function exit(){
  if(!MODE)return;MODE=false;SEL=new Set();
  document.body.classList.remove('lbsin');document.body.classList.remove('lbselmode');
  document.querySelectorAll('.row.sel').forEach(function(r){r.classList.remove('sel')})}
window.lbSelActive=function(){return MODE};
window.lbSelExit=exit;

/* ---------- actions ---------- */
function act(a){
  var L=picked(),loc=L.filter(function(s){return !s.online});
  if(!L.length)return;
  if(a==='play'){var q=L.slice();exit();
    q.forEach(function(t){if(t.online)OL[t.id]=t});play(q.map(function(t){return t.id}),0);return}
  if(a==='next'){exit();
    L.forEach(function(t){if(t.online)OL[t.id]=t});
    var ids=L.map(function(t){return t.id});
    if(S.qi<0){play(ids,0);return}
    var c=cur()&&cur().id;S.q=S.q.filter(function(x,i){return x===c||ids.indexOf(x)<0});S.qi=S.q.indexOf(c);
    S.q.splice.apply(S.q,[S.qi+1,0].concat(ids));toast(ids.length+' song'+(ids.length>1?'s':'')+' will play next');return}
  if(a==='queue'){exit();
    L.forEach(function(t){if(t.online)OL[t.id]=t;S.q.push(t.id)});
    if(S.qi<0&&S.q.length){S.qi=0;load()}
    toast('Added '+L.length+' to queue');return}
  if(a==='fav'){
    if(!loc.length){toast('Save the songs first to favourite them');return}
    var allF=loc.every(function(s){return S.fav.indexOf(s.id)>=0});
    if(allF)S.fav=S.fav.filter(function(x){return !loc.some(function(s){return s.id===x})});
    else loc.forEach(function(s){if(S.fav.indexOf(s.id)<0)S.fav=S.fav.concat([s.id])});
    SV('fav',S.fav);toast(allF?'Removed from Favourites':'Added to Favourites ❤️');exit();refresh();return}
  if(a==='pl'){
    if(!loc.length){toast('Save the songs first to add them to a playlist');return}
    var add=function(p){loc.forEach(function(s){if(p.ids.indexOf(s.id)<0)p.ids.push(s.id)});SV('pl',S.pl);toast('Added '+loc.length+' to '+p.name);exit();refresh()};
    sheet('Add '+loc.length+' song'+(loc.length>1?'s':'')+' to…',[{ic:'➕',t:'New playlist',fn:function(){newPlaylist(add)}}].concat(S.pl.map(function(p){return {ic:'🎶',t:p.name,fn:function(){add(p)}}})));return}
  if(a==='share'){
    if(!loc.length){toast('Save the songs first to share them');return}
    toast('Getting '+loc.length+' song'+(loc.length>1?'s':'')+' ready…');
    Promise.all(loc.map(function(s){return blobGet(s.id).then(function(r){return new File([r.blob],s.name||(s.title+'.mp3'),{type:r.blob.type||'audio/mpeg'})})}))
      .then(function(files){
        if(navigator.canShare&&navigator.canShare({files:files})){return navigator.share({files:files,title:loc.length===1?loc[0].title:loc.length+' songs from LB Music'}).then(exit)}
        toast('Sharing is not supported here')})
      .catch(function(e){if(e&&e.name!=='AbortError')toast('Could not share these songs')});return}
  if(a==='del'){
    if(!loc.length){toast('Online songs are not stored in the app');return}
    if(!confirm('Delete '+loc.length+' song'+(loc.length>1?'s':'')+' from LB Music?'))return;
    exit();
    loc.reduce(function(p,s){return p.then(function(){return delSong(s,true)})},Promise.resolve()).then(function(){refresh();toast('Deleted '+loc.length+' song'+(loc.length>1?'s':''))});return}
}

/* ---------- rows: long-press + tap ---------- */
var _row=row;
row=function(s,list,i){
  var d=_row(s,list,i),orig=d.onclick,t=0,fired=false,sx=0,sy=0;
  d.dataset.id=s.id;
  var chk=document.createElement('span');chk.className='chk';chk.textContent='✓';d.insertBefore(chk,d.firstChild);
  if(MODE&&SEL.has(s.id))d.classList.add('sel');
  d.onclick=function(e){
    if(fired){fired=false;return}
    if(MODE){if(SEL.has(s.id))SEL.delete(s.id);else SEL.add(s.id);paint();return}
    orig&&orig.call(d,e)};
  d.addEventListener('pointerdown',function(e){
    if(e.button>0)return;fired=false;sx=e.clientX;sy=e.clientY;clearTimeout(t);
    t=setTimeout(function(){fired=true;if(MODE){SEL.add(s.id);paint()}else enter(s,list)},450)});
  d.addEventListener('pointermove',function(e){if(Math.abs(e.clientX-sx)>10||Math.abs(e.clientY-sy)>10){clearTimeout(t)}});
  ['pointerup','pointercancel','pointerleave'].forEach(function(ev){d.addEventListener(ev,function(){clearTimeout(t)})});
  d.addEventListener('contextmenu',function(e){e.preventDefault()});
  return d};

/* ---------- full lists (no "Show all"), keeps your place ---------- */
function sig(){
  try{var a=curList();return L.title+'|'+L.sort+'|'+a.map(function(s){return s.id+'~'+s.title+'~'+s.artist+'~'+s.album+'~'+s.dur+'~'+(s.art?1:0)}).join('|')+'|'+S.fav.join(',')}catch(e){return ''}}
fill=function(box,list){
  var y=window.scrollY||0,n=list.length,tok=box._ft=(box._ft||0)+1;
  box.innerHTML='';
  var add=function(a,b){var f=document.createDocumentFragment();for(var i=a;i<b;i++)f.appendChild(row(list[i],list,i));box.appendChild(f)};
  var first=y>0?n:Math.min(n,100);add(0,first);
  if(y>0)window.scrollTo(0,y);
  var p=first;(function more(){if(box._ft!==tok||p>=n)return;var e=Math.min(n,p+120);add(p,e);p=e;setTimeout(more,16)})();
  if(box.id==='lBody')LSIG=sig()};

/* playing a song only moves the highlight – the list is not rebuilt, so it never jumps to the top */
var _refresh=refresh;
refresh=function(){
  if(typeof PAGE!=='undefined'&&PAGE==='list'){
    var box=document.getElementById('lBody');
    if(box&&box.querySelector('.row')&&LSIG&&sig()===LSIG){
      ui();var c=cur()&&cur().id;
      box.querySelectorAll('.row').forEach(function(r){r.classList.toggle('now',r.dataset.id===c)});
      return}}
  _refresh()};

/* leaving the page ends selecting */
var _show=show;
show=function(id,nohist){exit();return _show(id,nohist)};
})();
