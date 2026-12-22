const CACHE='ori-static-v25';
const ASSETS=['./src/brush.js','./src/brush-controls.js','./src/cut-preview.js','./src/vendor-triangulate.js','./src/network.js','./src/network-editor.js','./src/network-mesh.js','./src/surface-cut.js','./','./index.html','./styles.css','./icon.svg','./manifest.webmanifest','./src/app.js','./src/vector.js','./src/sketch.js','./src/publish.js','./src/paint.js','./src/space.js','./src/joints.js','./src/atlas.js','./src/drawing.js','./src/cuts.js','./src/revisions.js','./src/photo.js','./src/output.js','./src/guides.js','./src/boundaries.js','./src/trace.js','./src/scene.js','./src/scene-overlay.js','./src/contact.js','./src/workbench.js','./src/cloth.js','./src/profiles.js','./src/vendor-kernel.js','./src/vendor-render.js','./src/cache.js','./src/tasks.js','./src/worker.js','./src/handles.js','./src/geometry.js','./src/engine.js','./src/planner.js','./src/storage.js','./src/templates.js','./src/view.js'];

const URLS=new Set(ASSETS.map(path=>new URL(path,self.location.href).href));
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('ori-static-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||!URLS.has(event.request.url))return;
  event.respondWith(fetch(event.request).then(response=>{
    if(response.ok){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(event.request,copy)));}
    return response;
  }).catch(()=>caches.match(event.request).then(hit=>hit||Response.error())));
});
