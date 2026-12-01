// tiny static server: serves the project root (for the 3D gallery) and this folder (for the reel page)
const http=require('http'),fs=require('fs'),path=require('path');
const T={'.html':'text/html','.js':'text/javascript','.jpg':'image/jpeg','.png':'image/png','.glb':'model/gltf-binary','.css':'text/css','.json':'application/json'};
module.exports=(root,port)=>new Promise(ok=>{const s=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));
 fs.readFile(f,(e,d)=>{if(e){r.writeHead(404);return r.end()}r.writeHead(200,{'Content-Type':T[path.extname(f)]||'application/octet-stream','Access-Control-Allow-Origin':'*'});r.end(d)})}).listen(port,'127.0.0.1',()=>ok(s))});
