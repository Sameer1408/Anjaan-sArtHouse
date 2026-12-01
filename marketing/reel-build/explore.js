const puppeteer=require('puppeteer-core'),serve=require('./server');
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
(async()=>{const srv=await serve("D:/Anjaan's Art House",8765);
 const b=await puppeteer.launch({executablePath:CHROME,headless:true,args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist'],userDataDir:"D:/Anjaan's Art House/marketing/reel-build/.tmp/prof"});
 const p=await b.newPage();await p.setViewport({width:360,height:640,deviceScaleFactor:1});
 await p.goto('http://127.0.0.1:8765/index.html?q=high',{waitUntil:'networkidle2',timeout:90000});
 await p.waitForFunction(()=>!document.getElementById('enter').disabled,{timeout:90000});
 await p.click('#enter');await p.addStyleTag({content:'*{visibility:hidden!important}canvas{visibility:visible!important}'});
 const poses=JSON.parse(process.argv[2]);let n=0;
 for(const ps of poses){await p.evaluate(ps=>{const g=window.__g;
   if(ps.place!=null){g.place(ps.place,ps.turn||0)}else if(ps.spot!=null){const s=g.spotFor(ps.spot);const bk=ps.back||0;g.view(s.x-Math.sin(s.yaw)*bk*-1,s.z-Math.cos(s.yaw)*bk*-1,s.yaw+(ps.turn||0),s.pitch)}
   else g.view(ps.x,ps.z,ps.yaw,ps.pitch||0)},ps);
  await new Promise(r=>setTimeout(r,2500));await p.screenshot({path:`.tmp/e${String(n++).padStart(2,'0')}.jpg`,quality:70})}
 await b.close();srv.close()})();
