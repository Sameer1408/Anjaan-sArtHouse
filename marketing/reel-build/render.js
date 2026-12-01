// node render.js preview 0.5,4,10.8,...   -> .tmp/p00.jpg ... (stills at those seconds)
// node render.js                          -> ../anjaans-art-house-reel.mp4 (+ cover jpg)
const puppeteer=require('puppeteer-core'),serve=require('./server'),fs=require('fs'),path=require('path'),{spawn}=require('child_process');
const FF=require('ffmpeg-static'),CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe',FPS=30,DUR=38;
const OUT=path.resolve(__dirname,'..','anjaans-art-house-reel.mp4');
(async()=>{const srv=await serve(__dirname,8766);
 const b=await puppeteer.launch({executablePath:CHROME,headless:true,args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist'],userDataDir:path.join(__dirname,'.tmp','prof2')});
 const p=await b.newPage();await p.setViewport({width:540,height:960});p.on('pageerror',e=>console.log('PAGE ERR',e.message));
 await p.goto('http://127.0.0.1:8766/reel.html',{waitUntil:'networkidle0',timeout:120000});await p.evaluate(()=>init());
 const frame=t=>p.evaluate(async t=>{await draw(t);return c.toDataURL('image/jpeg',.96).slice(23)},t).then(s=>Buffer.from(s,'base64'));
 if(process.argv[2]==='preview'){const ts=process.argv[3].split(',').map(Number);
  for(let i=0;i<ts.length;i++)fs.writeFileSync(path.join(__dirname,'.tmp',`p${String(i).padStart(2,'0')}.jpg`),await frame(ts[i]));
  await b.close();srv.close();return}
 const wav=path.join(__dirname,'.tmp','score.wav');fs.writeFileSync(wav,Buffer.from(await p.evaluate(()=>makeAudio()),'base64'));console.log('score done');
 fs.writeFileSync(path.resolve(__dirname,'..','anjaans-art-house-reel-cover.jpg'),await frame(11.0));
 const ff=spawn(FF,['-y','-loglevel','error','-f','image2pipe','-framerate',String(FPS),'-c:v','mjpeg','-i','-','-i',wav,
  '-vf','scale=in_color_matrix=bt601:in_range=full:out_color_matrix=bt709:out_range=tv,format=yuv420p',
  '-c:v','libx264','-preset','slow','-crf','16','-profile:v','high','-level','4.2','-r',String(FPS),
  '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-color_range','tv',
  '-c:a','aac','-b:a','192k','-ar','48000','-movflags','+faststart','-shortest',OUT],{stdio:['pipe','inherit','inherit']});
 const done=new Promise(r=>ff.on('close',r));const N=DUR*FPS;
 for(let i=0;i<N;i++){const buf=await frame(i/FPS);if(!ff.stdin.write(buf))await new Promise(r=>ff.stdin.once('drain',r));if(i%150===0)console.log('frame',i,'/',N)}
 ff.stdin.end();console.log('ffmpeg exit',await done);await b.close();srv.close()})();
