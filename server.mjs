import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const port=Number(process.env.PORT||5173),host=process.env.HOST||'127.0.0.1';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json'};
if(!Number.isInteger(port)||port<1||port>65535) throw new Error('PORT must be an integer from 1 to 65535.');
const allowed=new Set(['index.html','styles.css','manifest.webmanifest','icon.svg','sw.js']);
http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Permissions-Policy','camera=(self), microphone=()');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  try {
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{'Allow':'GET, HEAD'});return res.end('Method not allowed');}
    const url=new URL(req.url,'http://localhost');
    const name=decodeURIComponent(url.pathname).replace(/^\/+/, '')||'index.html';
    if((!allowed.has(name)&&!/^src\/[a-z-]+\.js$/.test(name))||name.includes('..')){res.writeHead(404);return res.end('Not found');}
    const file=path.resolve(root,name);
    if(!file.startsWith(root+path.sep)||!(await stat(file)).isFile()){res.writeHead(404);return res.end('Not found');}
    const data=await readFile(file);
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache'});
    res.end(req.method==='HEAD'?undefined:data);
  }catch(error){res.writeHead(error.code==='ENOENT'?404:400);res.end('Cannot read resource');}
}).listen(port,host,()=>console.log(`ORI Studio: http://${host}:${port}`)).on('error',e=>{console.error(e.message);process.exitCode=1;});
