import test,{after,before} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
let processHandle,base;
before(async()=>{
  const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
  const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
  processHandle=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Server did not start')),5000);processHandle.stdout.once('data',()=>{clearTimeout(timer);resolve();});processHandle.once('error',reject);processHandle.once('exit',code=>{clearTimeout(timer);reject(new Error(`Server exited ${code}`));});});
  base=`http://127.0.0.1:${port}`;
});
after(()=>{processHandle?.kill();});
test('static server serves app and correct MIME type',async()=>{const r=await fetch(base);assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/text\/html/);assert.match(await r.text(),/ORI Studio/);});
test('server applies security headers and camera-only permission policy',async()=>{const r=await fetch(base);assert.match(r.headers.get('content-security-policy'),/object-src 'none'/);assert.equal(r.headers.get('x-content-type-options'),'nosniff');assert.match(r.headers.get('permissions-policy'),/microphone=\(\)/);});
test('private project and system paths are not exposed',async()=>{for(const p of ['/package.json','/server.mjs','/.env','/tests/engine.test.mjs','/%2e%2e%2fetc%2fpasswd'])assert.equal((await fetch(base+p)).status,404);});
test('server refuses mutation methods',async()=>{const r=await fetch(base,{method:'POST',body:'test'});assert.equal(r.status,405);});
test('all service-worker app-shell assets including lazy imports can be loaded',async()=>{
  const source=await (await fetch(base+'/sw.js')).text();
  const assets=source.match(/const ASSETS=\[([^\]]+)\]/)[1].split(',').map(item=>item.trim().slice(1,-1));
  const {readdir}=await import('node:fs/promises');
  for(const name of await readdir(new URL('../src/',import.meta.url))) {
    if(name.endsWith('.js')) assert.ok(assets.includes('./src/'+name),name+' is missing in the offline cache');
  }
  for(const path of assets){
    const response=await fetch(new URL(path,base));
    assert.equal(response.status,200,path);
    await response.arrayBuffer();
  }
});
