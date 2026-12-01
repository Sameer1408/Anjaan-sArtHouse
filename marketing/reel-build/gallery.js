// Films the real 3D gallery, frame by frame, with the page's clock under our control (smooth, exact 30 fps).
const puppeteer=require('puppeteer-core'),serve=require('./server'),fs=require('fs');
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe',FPS=30;
const ease=x=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2, out=x=>1-Math.pow(1-x,3);
// shots: [frames, pose(u)] where u goes 0..1
const SHOTS=[
 [96, u=>({place:10.5+5*ease(u), turn:-0.10+0.16*u})],           // a slow walk along the curved hall
 [66, u=>({spot:12, back:4.6-3.2*out(u)})],                      // stepping up to The Surya
];
(async()=>{fs.mkdirSync('gal',{recursive:true});const srv=await serve("D:/Anjaan's Art House",8765);
 const b=await puppeteer.launch({executablePath:CHROME,headless:true,args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist'],userDataDir:"D:/Anjaan's Art House/marketing/reel-build/.tmp/prof"});
 const p=await b.newPage();await p.setViewport({width:540,height:960,deviceScaleFactor:2});
 await p.evaluateOnNewDocument(()=>{const r=window.requestAnimationFrame.bind(window);let Q=[];window.__man=false;window.__t=0;
  window.requestAnimationFrame=cb=>{if(window.__man){Q.push(cb);return 1}return r(t=>window.__man?Q.push(cb):cb(t))};
  window.__step=dt=>{window.__t+=dt;const q=Q;Q=[];q.forEach(cb=>cb(window.__t))}});
 await p.goto('http://127.0.0.1:8765/index.html?q=high',{waitUntil:'networkidle2',timeout:90000});
 await p.waitForFunction(()=>!document.getElementById('enter').disabled,{timeout:90000});
 await p.click('#enter');await p.addStyleTag({content:'*{visibility:hidden!important}canvas{visibility:visible!important}'});
 const pose=ps=>p.evaluate(ps=>{const g=window.__g;if(ps.place!=null)g.place(ps.place,ps.turn||0);
   else{const s=g.spotFor(ps.spot),bk=ps.back||0;g.view(s.x+Math.sin(s.yaw)*bk,s.z+Math.cos(s.yaw)*bk,s.yaw,s.pitch)}},ps);
 // warm-up in real time so every texture along the path is loaded
 for(const [n,f] of SHOTS)for(const u of [0,.33,.66,1]){await pose(f(u));await new Promise(r=>setTimeout(r,2200))}
 await new Promise(r=>setTimeout(r,3000));
 await p.evaluate(()=>{window.__t=performance.now();window.__man=true});await new Promise(r=>setTimeout(r,300));
 let k=0;for(const [n,f] of SHOTS){await pose(f(0));for(let i=0;i<12;i++)await p.evaluate(()=>window.__step(1000/30)); // settle the lights
  for(let i=0;i<n;i++){await pose(f(i/(n-1)));await p.evaluate(()=>window.__step(1000/30));
   await p.screenshot({path:`gal/${String(k++).padStart(4,'0')}.jpg`,quality:94})}}
 console.log('frames',k);await b.close();srv.close()})();
