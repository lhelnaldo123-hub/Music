/* LB Music service worker – works offline. Bump VERSION whenever you change any file. */
const VERSION='lb-v52';
const SHELL=['./','./index.html','./native.js','./lb-icons.js','./lb-back.js','./lb-extra.js','./lb-lab.js','./lb-studio.js','./lb-record.js','./lb-tune.js','./lb-voices.js','./lb-vocal.js','./lb-enhance.js','./lb-export.js','./lb-mixfx.js','./lb-assist.js','./lb-multi.js','./lb-master.js','./lb-instruments.js','./lb-hub.js','./lb-look.js','./lb-select.js','./lb-look.css','./lb-addons.json','./lb-clean.js','./lb-live.js','./lb-mic.js','./lb-rnnoise.js','./lame.min.js','./manifest.json','./icon-192.png','./icon-512.png','./icon-192-1.png','./icon-512-1.png','./icon-maskable-512.png'];
self.addEventListener('install',e=>{
  e.waitUntil(caches.open(VERSION).then(c=>Promise.all(SHELL.map(u=>c.add(u).catch(()=>{})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==VERSION).map(x=>caches.delete(x)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  if(r.method!=='GET'||u.origin!==location.origin||r.headers.has('range'))return;   // online songs, videos, APIs go straight to the network
  if(/admin\.html$/.test(u.pathname))return;
  e.respondWith(   // network first so new versions show straight away; cache only when offline
    fetch(r).then(res=>{if(res&&res.ok){const c=res.clone();caches.open(VERSION).then(x=>x.put(r,c))}return res})
    .catch(()=>caches.match(r,{ignoreSearch:true}).then(hit=>hit||caches.match('./index.html')))
  );
});
