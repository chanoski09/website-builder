'use strict';
// A separate scope/cache preserves the original application's offline behavior.
// The published root keeps kb.json beside the app; /alternate/ still reads the parent copies.
const CACHE='forgealt-v16-2026-12-03';
const APP=['./','./index.html','./about.html','./styles.css','./compare-core.js','./vendor/minisearch.js','./search-core.js','./local-summary.js','./app.js','./mappings.json','./agent-config.json'];
// /alternate/ publishes the app only. kb.json and updates.json stay beside the site root.
function precacheLayouts(scriptPath) {
  const nested = /\/alternate\//.test(String(scriptPath || ''));
  const beside = [...APP, './kb.json', './updates.json'];
  const parent = [...APP, '../kb.json', '../updates.json'];
  return nested ? [parent, beside] : [beside, parent];
}
const LAYOUTS = precacheLayouts(self.location.pathname);
self.precacheLayouts = precacheLayouts;
self.addEventListener('install',e=>{e.waitUntil((async()=>{const cache=await caches.open(CACHE);for(const files of LAYOUTS){try{await cache.addAll(files);return;}catch{/* Try the other published layout. */}}})());self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('forgealt-')&&k!==CACHE).map(k=>caches.delete(k)))));self.clients.claim();});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;e.respondWith((async()=>{const cache=await caches.open(CACHE);try{const response=await fetch(e.request,{cache:'no-cache'});if(response.ok)await cache.put(e.request,response.clone()).catch(()=>{});return response.ok?response:(await cache.match(e.request))||response;}catch{return(await cache.match(e.request))||new Response('Offline: open this version once while connected to cache its files.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});}})());});
