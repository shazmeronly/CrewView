// Only allow-listed build assets may enter this cache. Never store auth responses.
const cacheName='crewview-web-'+VERSION
self.addEventListener('install', event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName)
  await cache.addAll(ASSETS.map(path=>new Request(path,{cache:'reload'})))
  await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys()){
    if(name.startsWith('crewview-') && name!==cacheName) await caches.delete(name)
  }
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  const request=event.request
  const url=new URL(request.url)
  if(request.method!=='GET'||url.origin!==location.origin||request.headers.has('authorization')) return
  if(request.mode==='navigate'){
    const path=url.pathname.replace(/\.html$/,'').replace(/^\/index$/,'/')
    if(path==='/'||path==='/quickcalc'){
      event.respondWith(fetch(request).catch(()=>caches.match(path)))
    }
    return
  }
  if(ASSETS.includes(url.pathname+url.search)){
    event.respondWith(fetch(request).catch(()=>caches.match(request)))
  }
})
