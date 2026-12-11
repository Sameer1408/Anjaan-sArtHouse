// The admin panel's Site section (served by sitecms.ts at /admin/site): the paintings, rooms and walls, series and the artist, edited
// as a draft that saves itself, seen through Preview, and put live with Publish. Plain HTML and script, like the rest of the panel.
import { CSS } from "./admin";

const SITE_CSS = `
.bar{background:#fbf9f5;border-bottom:1px solid var(--line);display:flex;gap:10px;align-items:center;padding:8px 24px;flex-wrap:wrap}.bar .sp{flex:1}#state{font-size:14px;color:var(--soft)}
.btn{display:inline-block;padding:8px 16px;background:var(--ink);color:#fff;border:1px solid var(--ink);font:inherit;font-size:14px;cursor:pointer;text-decoration:none;line-height:1.3}
.btn.ghost{background:#fff;color:var(--ink);border-color:#d8d0c0}.btn:disabled{opacity:.4;cursor:default}
button.link{background:none;border:0;color:var(--gold);text-decoration:underline;cursor:pointer;font:inherit;padding:0}.danger{color:var(--warn)!important}
button.danger{background:#fff;border:1px solid #e3c6b9;padding:7px 14px;cursor:pointer;font:inherit}button.link.danger{border:0;background:none;padding:0}
.tools{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 16px;align-items:center}.tools input,.tools select{font:inherit;font-size:14px;padding:7px 9px;border:1px solid var(--line);background:#fff}.tools input{flex:1;min-width:160px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px}
.card{position:relative;text-align:left;background:#fff;border:1px solid var(--line);padding:0 0 10px;cursor:pointer;font:inherit;color:inherit;display:flex;flex-direction:column}.card:hover{border-color:var(--gold)}
.card img,.card .nopic{width:100%;aspect-ratio:4/3;object-fit:contain;background:#efebe3;display:flex;align-items:center;justify-content:center;color:var(--soft);font-style:normal;font-size:13px}
.card b{font:400 16px Georgia,serif;padding:8px 10px 0;line-height:1.3}.card small{color:var(--soft);font-size:12.5px;padding:2px 10px 0}.card small.pl{color:var(--gold)}
.card em{position:absolute;top:8px;left:8px;background:rgba(20,19,17,.8);color:#fff;font:600 10px sans-serif;letter-spacing:.12em;text-transform:uppercase;padding:3px 7px;font-style:normal}.card em.sold{background:#9b2c1c}.card em+em{left:auto;right:8px}
.sheet{position:fixed;inset:0;z-index:20;background:rgba(20,19,17,.45);display:flex;justify-content:flex-end}.sheet[hidden]{display:none}
.sheet>.in{background:var(--paper);width:min(660px,100%);height:100%;overflow:auto;padding:0 24px 40px;box-shadow:-10px 0 30px rgba(0,0,0,.2)}
.edh{position:sticky;top:0;background:var(--paper);display:flex;align-items:center;gap:10px;padding:14px 0 10px;border-bottom:1px solid var(--line);z-index:2}.edh h2{margin:0;flex:1;font:400 22px Georgia,serif}
.x{font-size:30px;background:none;border:0;cursor:pointer;line-height:1;padding:0 4px;color:var(--ink)}
.sheet label,.form label{display:flex;flex-direction:column;gap:4px;font-size:13px;color:var(--soft);margin:12px 0 0;flex:1}.form label small{font-size:12px}
.sheet input,.sheet select,.sheet textarea,.form input,.form textarea{font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:var(--ink);padding:8px 10px;border:1px solid var(--line);background:#fff;width:100%}
.form{max-width:760px}textarea{resize:vertical}.row{display:flex;gap:12px;flex-wrap:wrap}.row>label{min-width:140px}label.chk{flex-direction:row;align-items:center;gap:8px;padding-top:24px;color:var(--ink);font-size:14px}label.chk input{width:auto}
h3{font:400 17px Georgia,serif;margin:22px 0 4px}.hint{font-size:13px;color:var(--soft);margin:4px 0}p.warn{color:var(--warn);font-size:14px;margin:6px 0}
.pics{display:flex;flex-wrap:wrap;gap:10px;margin:8px 0}.pics figure{margin:0;width:120px;background:#fff;border:1px solid var(--line);position:relative}
.pics img{width:100%;height:96px;object-fit:contain;background:#efebe3;display:block}.pics figcaption{position:absolute;top:4px;left:4px;background:rgba(20,19,17,.75);color:#fff;font-size:11px;padding:1px 6px}
.pics figure div{display:flex}.pics figure button{flex:1;border:0;border-top:1px solid var(--line);background:#fff;cursor:pointer;padding:6px 0;font-size:14px}.pics figure button+button{border-left:1px solid var(--line)}.pics figure button:disabled{opacity:.3;cursor:default}
.pics label.add{width:120px;min-height:128px;border:1px dashed #cbbfa6;display:flex;align-items:center;justify-content:center;cursor:pointer;color:var(--gold);margin:0;text-align:center;font-size:14px;flex:none}.pics label.add input{display:none}
.room{background:#fff;border:1px solid var(--line);padding:14px 16px;margin:0 0 18px}.rh{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.rh b{font:400 20px Georgia,serif;margin-right:6px}
.rh input{flex:1;min-width:200px;font:inherit;padding:7px 9px;border:1px solid var(--line)}
.chip{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--line);border-radius:14px;padding:3px 10px;margin:3px 2px;font-size:13px;cursor:pointer;color:var(--ink)}.chip.on{background:var(--gold-l);border-color:#d9c493}.chip input{margin:0}
.arch{display:flex;gap:8px;align-items:center;font-size:14px;margin:8px 0;flex-wrap:wrap}.arch select{font:inherit;padding:6px;border:1px solid var(--line);max-width:100%}
.walls{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:10px}@media(max-width:760px){.walls{grid-template-columns:1fr}.bar{padding:8px 16px}}
.wall h4,.auto h4{font:600 11px sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#8a7650;margin:6px 0}
.wall ol,.auto ul{list-style:none;margin:0;padding:0;border:1px solid var(--line)}.wall li,.auto li{display:flex;align-items:center;gap:6px;padding:6px 8px;border-bottom:1px solid var(--line);font-size:14px}.wall li:last-child,.auto li:last-child{border:0}
.wall li img,.auto li img,.wall li i,.auto li i{width:44px;height:44px;object-fit:contain;background:#efebe3;flex:none}.wall li span,.auto li span{flex:1;min-width:0;cursor:pointer}.wall li small,.auto li small{display:block;color:var(--soft);font-size:12px}
.wall li button,.auto li button,.rh button,td button{border:1px solid var(--line);background:#fff;cursor:pointer;padding:4px 8px;font:inherit;font-size:13px;flex:none}
.wall li button:disabled,.rh button:disabled,td button:disabled{opacity:.35;cursor:default}.auto{margin-top:12px}.auto .btn{margin-top:8px}
td input,td select{width:100%;margin:0;font:inherit;font-size:14px;padding:6px 8px}td input[readonly]{background:#f4f1ea;color:var(--soft)}
.dlg{position:fixed;inset:0;z-index:30;background:rgba(20,19,17,.5);display:flex;align-items:center;justify-content:center;padding:16px}.dlg[hidden]{display:none}
.dlg .in{background:#fff;max-width:540px;width:100%;padding:22px;max-height:90vh;overflow:auto}.dlg h2{font:400 22px Georgia,serif;margin:0 0 8px}.dlg textarea{width:100%;font:inherit;padding:8px;border:1px solid var(--line)}
.dlg ul{padding-left:18px;color:var(--warn);font-size:14px}.dlg .acts{display:flex;gap:10px;justify-content:flex-end;margin-top:14px}
.toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);background:var(--ink);color:#fff;padding:10px 18px;font-size:14px;z-index:40;max-width:90vw}
body.noscroll{overflow:hidden}code{background:#efebe3;padding:1px 5px;font-size:13px}.nowrap{white-space:nowrap}
`;

const CLIENT = String.raw`
const $=s=>document.querySelector(s),E=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const T=d=>new Date(d).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'});
const ROMAN=['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX'];
const FIXED={'The World Frames':1,'The Golden Frames':1}; // (series the gallery recognises by name: their frames, the tribute note)
let C=null,REV=0,TOKEN='',LIVE=null,VERS=[],EDIT=null,dirtyT=0,saving=false,pend=false,lastErr='',FQ='',FS='',FR='';
const opt=(v,t,cur)=>'<option value="'+E(v)+'"'+(String(v)===String(cur)?' selected':'')+'>'+E(t)+'</option>';
const th=u=>!u?'':u.indexOf('/upload/')>=0?u.replace('/upload/','/upload/w_360,q_auto,f_auto/'):/^\/media\/\w+\.jpg$/.test(u)?u.replace(/\.jpg$/,'-s.jpg'):u;
const pic=w=>w.img[0]?'<img loading="lazy" alt="" src="'+E(th(w.img[0]))+'">':'<i></i>';
const sName=id=>{const s=C.series.find(x=>x.id===id);return s?s.name:''};
const rShort=r=>r?'Room '+ROMAN[C.rooms.indexOf(r)]+(r.name?' · '+r.name:''):'';
const roomOf=w=>C.rooms.find(r=>r.id===w.room)||C.rooms.find(r=>r.series.indexOf(w.s)>=0)||C.rooms[0]||null;
const gold=w=>{const x=C.series.find(s=>s.id===w.s);return !!x&&x.name==='The Golden Frames'};
const visible=()=>C.works.filter(w=>!w.hide&&(w.img.length||gold(w))); // what visitors see: a painting with no photo stays off the walls (the Golden Frame is the exception: it is unveiled later)
const inRoom=r=>visible().filter(w=>roomOf(w)===r);
// the rooms as the gallery builds them: a room with fewer than 3 paintings joins the room before it (index.html, MR)
function merged(){const out=[],to=new Map();C.rooms.forEach(r=>{const n=inRoom(r).length;if(!n)return;if(n<3&&out.length)to.set(r,out[out.length-1]);else{out.push(r);to.set(r,r)}});return {out,to}}
// the painting alone in a room's end arch, by the gallery's own rule (index.html, FIN): the one chosen here, else The Surya
// if it hangs in the room, else the room's last painting (in series order). auto: as if none were chosen
function finOf(r,auto){const {out,to}=merged(),sur=w=>w.t==='The Surya'||w.id==='the-surya',arch=auto?'':r.arch;
 if(out.length<2){if(r!==C.rooms[0])return null;const a=arch&&C.works.find(w=>w.id===arch&&!w.hide&&w.img.length);return a||visible().find(w=>sur(w)&&w.img.length)||null} // (one room)
 if(to.get(r)!==r)return null;const ord=r.series.slice();C.rooms.forEach(x=>{if(x!==r&&to.get(x)===r)ord.push(...x.series)});
 const si=id=>C.series.findIndex(s=>s.id===id),L=visible().filter(w=>w.img.length&&to.get(roomOf(w))===r).sort((a,b)=>((ord.indexOf(a.s)+1||99)-(ord.indexOf(b.s)+1||99))||(si(a.s)-si(b.s))||(C.works.indexOf(a)-C.works.indexOf(b)));
 return (arch&&L.find(w=>w.id===arch))||L.find(sur)||(L.length>=3?L[L.length-1]:null)}
const archOf=w=>C.rooms.find(r=>finOf(r)===w)||null;
const wallList=(r,k)=>{const f=finOf(r);return inRoom(r).filter(w=>w.wall===k&&w!==f).sort((a,b)=>(a.n||999)-(b.n||999)||C.works.indexOf(a)-C.works.indexOf(b))};
const renum=r=>['L','R'].forEach(k=>wallList(r,k).forEach((w,i)=>w.n=i+1));
const newId=(p,list)=>{let n=list.length+1;while(list.some(x=>x.id===p+n))n++;return p+n};
function placeText(w){const r=roomOf(w),a=archOf(w);if(w.hide)return 'Hidden: not in the gallery';if(a)return rShort(a)+' · end arch';
 if(w.wall)return rShort(r)+' · '+(w.wall==='L'?'left':'right')+' wall, no. '+(w.n||'?');return rShort(r)+' · placed automatically'}
function toast(t){const d=document.createElement('div');d.className='toast';d.textContent=t;document.body.append(d);setTimeout(()=>d.remove(),4200)}

// ---- loading and saving: the draft saves itself a moment after each change ----
function take(j){C=j.content;REV=j.rev;TOKEN=j.token;LIVE=j.live;VERS=j.versions||[];$('#pv').href='/?draft='+encodeURIComponent(TOKEN)+'&live=off';status()}
async function load(){const r=await fetch('/admin/site/data?key='+encodeURIComponent(K),{cache:'no-store'});const j=await r.json().catch(()=>({}));
 if(!r.ok||!j.ok){$('#state').textContent='Couldn’t load: '+(j.error||'please reload the page.');return}take(j);tab()}
function status(t){const s=$('#state');if(t){s.textContent=t;return}
 if(lastErr){s.innerHTML='<b class="warn">'+E(lastErr)+'</b>';return}
 s.textContent=!LIVE?'Draft saved. Nothing published yet: visitors see the gallery’s built-in copy.':LIVE.same?'Everything is live.':'Draft saved · not live yet. Check it with Preview, then Publish.';
 $('#pub').disabled=!!(LIVE&&LIVE.same)}
function dirty(){pend=true;if(LIVE)LIVE.same=false;lastErr='';status('Saving…');clearTimeout(dirtyT);dirtyT=setTimeout(save,700)}
async function save(){clearTimeout(dirtyT);if(saving){return}if(!pend)return;saving=true;pend=false;
 try{const r=await fetch('/admin/site/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:K,rev:REV,content:C})});
  const j=await r.json().catch(()=>({}));if(!r.ok||!j.ok)throw new Error(j.error||'Couldn’t save just now.');REV=j.rev;lastErr=''}
 catch(e){lastErr=e.message;pend=true}
 saving=false;if(pend&&!lastErr)return save();status()}
async function flush(){for(let i=0;i<100&&(saving||pend);i++){if(!saving&&pend){if(lastErr)break;await save()}else await new Promise(r=>setTimeout(r,100))}}
addEventListener('beforeunload',e=>{if(saving||pend){e.preventDefault();e.returnValue=''}});
async function post(path,body){const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({key:K},body))});
 const j=await r.json().catch(()=>({}));if(!r.ok||!j.ok)throw new Error(j.error||'That didn’t work. Please try again.');return j}

// ---- the tabs ----
const curTab=()=>location.hash.slice(1)||'works';
function tab(){const t=curTab();document.querySelectorAll('nav a[href^="#"]').forEach(a=>a.classList.toggle('on',a.getAttribute('href')==='#'+t));
 document.querySelectorAll('main>section').forEach(s=>s.hidden=s.id!=='s-'+t);const on=document.querySelector('nav a.on');if(on)on.parentNode.scrollLeft=Math.max(0,on.offsetLeft-40);render(t)}
addEventListener('hashchange',()=>{if(C)tab()});
function render(t){if(!C)return;({works,rooms,series,artist,versions}[t]||works)()}

// ---- paintings ----
function works(){$('#s-works').innerHTML='<h1>Paintings</h1><p>Click a painting to change its name, photos, details, story or where it hangs. Everything saves by itself as a draft; visitors see it once you press <b>Publish</b>.</p>'
 +'<div class="tools"><input id="fq" type="search" placeholder="Search by name" value="'+E(FQ)+'"><select id="fs"><option value="">All series</option>'+C.series.map(s=>opt(s.id,s.name,FS)).join('')+'</select>'
 +'<select id="fr"><option value="">All rooms</option>'+C.rooms.map(r=>opt(r.id,rShort(r),FR)).join('')+opt('hidden','Hidden paintings',FR)+'</select><button class="btn" type="button" data-act="add">+ Add a painting</button></div><div class="cards" id="cards"></div>';
 cards()}
function cards(){const el=$('#cards');if(!el)return;const q=FQ.toLowerCase(),L=C.works.filter(w=>(!q||w.t.toLowerCase().indexOf(q)>=0)&&(!FS||w.s===FS)&&(FR==='hidden'?w.hide:!FR||(!w.hide&&roomOf(w)&&roomOf(w).id===FR)));
 el.innerHTML=L.length?L.map(w=>'<button type="button" class="card" data-act="edit" data-id="'+E(w.id)+'">'+(w.img[0]?'<img loading="lazy" alt="" src="'+E(th(w.img[0]))+'">':'<i class="nopic">'+(gold(w)?'Unveiled later':'No photo yet: not on show')+'</i>')
  +'<b>'+E(w.t)+'</b><small>'+E([sName(w.s),w.y].filter(Boolean).join(' · '))+'</small><small class="pl">'+E(placeText(w))+'</small>'+(w.sold?'<em class="sold">Sold</em>':'')+(w.hide?'<em>Hidden</em>':'')+'</button>').join(''):'<p class="empty">No paintings match.</p>'}
document.addEventListener('input',e=>{const t=e.target;if(t.id==='fq'){FQ=t.value;cards()}});
document.addEventListener('change',e=>{const t=e.target;if(t.id==='fs'){FS=t.value;cards()}else if(t.id==='fr'){FR=t.value;cards()}});

// ---- one painting ----
function openEd(id){EDIT=C.works.find(w=>w.id===id);if(!EDIT)return;edRender();$('#ed').hidden=false;document.body.classList.add('noscroll');$('#ed .in').scrollTop=0}
function closeEd(){if($('#ed').hidden)return;$('#ed').hidden=true;document.body.classList.remove('noscroll');EDIT=null;$('#upst').textContent='';render(curTab())}
function edRender(){const w=EDIT,a=archOf(w),home=C.rooms.find(x=>x.series.indexOf(w.s)>=0)||C.rooms[0],wl=a?'A':w.wall;
 $('#edb').innerHTML='<div class="edh"><h2>'+E(w.t||'New painting')+'</h2><button type="button" class="x" data-act="close" aria-label="Close">×</button></div>'
 +'<label>Name<input data-f="t" value="'+E(w.t)+'"></label>'
 +'<div class="row"><label>Series<select data-f="s">'+C.series.map(s=>opt(s.id,s.name,w.s)).join('')+'<option value="+">New series…</option></select></label>'
 +'<label>Year<input data-f="y" inputmode="numeric" value="'+E(w.y)+'"></label></div>'
 +'<div class="row"><label>Width (inches)<input data-f="wi" inputmode="decimal" value="'+E(w.wi)+'"></label><label>Height (inches)<input data-f="hi" inputmode="decimal" value="'+E(w.hi)+'"></label></div>'
 +'<label>Medium<input data-f="mat" value="'+E(w.mat)+'" placeholder="For example: Acrylic on Canvas"></label>'
 +'<div class="row"><label>Status<select data-f="sold">'+opt('0','Available',w.sold)+opt('1','Sold',w.sold)+'</select></label>'
 +'<label class="chk"><input type="checkbox" data-f="show"'+(w.hide?'':' checked')+'> Show in the gallery</label></div>'
 +'<h3>Photos</h3><p class="hint">Photo 1 is the painting itself: it is what hangs on the wall. Photo 2 is the painting in a room: the Prints shop uses it. Big photos are made smaller before they upload.</p>'
 +'<div class="pics">'+w.img.map((u,i)=>'<figure><img alt="" src="'+E(th(u))+'"><figcaption>'+(i+1)+'</figcaption><div><button type="button" data-act="pl" data-i="'+i+'" title="Move earlier"'+(i?'':' disabled')+'>←</button><button type="button" data-act="pr" data-i="'+i+'" title="Move later"'+(i<w.img.length-1?'':' disabled')+'>→</button><button type="button" data-act="px" data-i="'+i+'" title="Remove this photo">✕</button></div></figure>').join('')
 +'<label class="add"><input type="file" accept="image/*" multiple data-up="w"><span>+ Add photos</span></label></div>'
 +'<p><button type="button" class="link" data-act="url">or add a photo by its web link</button></p>'
 +'<h3>Story</h3><textarea data-f="story" rows="9" placeholder="A few paragraphs about the painting. Leave an empty line between paragraphs.">'+E(w.story)+'</textarea>'
 +'<h3>Where it hangs</h3><div class="row"><label>Room<select data-f="room">'+opt('','With its series ('+rShort(home)+')',w.room)+C.rooms.map(x=>opt(x.id,rShort(x),w.room)).join('')+'</select></label>'
 +'<label>Wall<select data-f="wall">'+opt('','Automatic',wl)+opt('L','Left wall',wl)+opt('R','Right wall',wl)+opt('A','End arch (alone, at the end of the room)',wl)+'</select></label>'
 +(w.wall&&!a?'<label>Number on the wall<input data-f="n" inputmode="numeric" value="'+E(w.n||'')+'"></label>':'')+'</div>'
 +'<p class="hint">Left and right are as you walk in; number 1 hangs nearest the entrance. Paintings left on Automatic hang after the numbered ones, each series together. See whole rooms under <a href="#rooms" data-act="close">Rooms &amp; walls</a>.</p>'
 +'<p class="hint">Link name: <code>?work='+E(w.id)+'</code>'+(w.fresh?' (taken from its name when you publish)':'. It stays the same when you rename the painting, so shared links, prices and likes keep working.')+'</p>'
 +'<p style="margin-top:26px"><button type="button" class="danger" data-act="del">Delete this painting</button></p>'}
$('#edb').addEventListener('input',e=>{const f=e.target.dataset.f,w=EDIT;if(!f||!w)return;const v=e.target.value;
 if(f==='t'){w.t=v;$('#edb h2').textContent=v||'New painting'}else if(f==='y'){w.y=v.trim()===''?'':Number(v)||v}
 else if(f==='wi'||f==='hi'){w[f]=Number(v)||v}else if(f==='mat'||f==='story')w[f]=v;else return;dirty()});
$('#edb').addEventListener('change',e=>{const f=e.target.dataset.f,w=EDIT;if(!w)return;
 if(e.target.dataset.up){uploadTo(e.target.files,u=>w.img.push(u),()=>{if(EDIT===w)edRender()});e.target.value='';return}
 if(!f)return;const v=e.target.value;
 if(f==='s'){if(v==='+'){const n=(prompt('Name of the new series')||'').trim();if(n){const s={id:newId('s',C.series),name:n};C.series.push(s);w.s=s.id}edRender()}else w.s=v}
 else if(f==='sold')w.sold=+v;else if(f==='show')w.hide=!e.target.checked;
 else if(f==='room'){const old=roomOf(w);w.room=v;if(roomOf(w)!==old){C.rooms.forEach(r=>{if(r.arch===w.id)r.arch=''});if(w.wall){w.n=999;renum(roomOf(w))}renum(old)}edRender()}
 else if(f==='wall'){const r=roomOf(w);C.rooms.forEach(x=>{if(x.arch===w.id)x.arch=''});
  if(v==='A'){r.arch=w.id;w.wall='';w.n=null}else{w.wall=v;w.n=v?999:null;if(finOf(r)===w){const L=inRoom(r).filter(x=>x!==w&&x.img.length),alt=L.filter(x=>!x.wall).pop()||L.pop();
   if(alt){r.arch=alt.id;alt.wall='';alt.n=null;toast('“'+alt.t+'” now hangs in the end arch. You can choose another under Rooms & walls.')}}}renum(r);edRender()}
 else if(f==='n'){const r=roomOf(w),L=wallList(r,w.wall).filter(x=>x!==w),k=Math.max(1,Math.min(L.length+1,parseInt(v,10)||L.length+1));L.splice(k-1,0,w);L.forEach((x,i)=>x.n=i+1);edRender()}
 else return;dirty()});
$('#ed').addEventListener('click',e=>{if(e.target.id==='ed')closeEd()});
addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('#dlg').hidden)$('#dlg').hidden=true;else closeEd()}});

// ---- photos: made smaller in the browser (the large one up to 2800 px, a small copy for lists), then uploaded ----
async function shrink(file){const url=URL.createObjectURL(file);try{const im=new Image();im.src=url;
 try{await im.decode()}catch(e){throw new Error('“'+file.name+'” can’t be read here. Please use a JPEG or PNG photo.')}
 const W=im.naturalWidth,H=im.naturalHeight,mk=(max,q)=>{const k=Math.min(1,max/Math.max(W,H)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(W*k));c.height=Math.max(1,Math.round(H*k));
  const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.imageSmoothingQuality='high';g.drawImage(im,0,0,c.width,c.height);return {d:c.toDataURL('image/jpeg',q).split(',')[1],w:c.width,h:c.height}};
 const b=mk(2800,.9),s=mk(900,.84);return {big:b.d,small:s.d,w:b.w,h:b.h,name:file.name}}finally{URL.revokeObjectURL(url)}}
async function uploadTo(files,put,done,st){files=[...files];st=st||$('#upst');if(!files.length)return;
 for(let i=0;i<files.length;i++){st.textContent='Uploading photo '+(i+1)+' of '+files.length+'…';
  try{const j=await post('/admin/site/upload',await shrink(files[i]));put(j.url);dirty();done()}catch(e){st.textContent=e.message;return}}
 st.textContent=files.length>1?'Photos added.':'Photo added.';setTimeout(()=>{if(/added/.test(st.textContent))st.textContent=''},3000)}

// ---- rooms and walls ----
function rooms(){let h='<h1>Rooms &amp; walls</h1><p>Visitors walk the rooms in this order. In each room, choose the wall each painting hangs on and its place (1 = nearest the entrance), and the painting that hangs alone in the arch at the end. Paintings left <i>automatic</i> hang after the numbered ones, each series together, on the wall with more room.</p>';
 C.rooms.forEach((r,i)=>{const L=inRoom(r),F=finOf(r),FA=finOf(r,true),auto=L.filter(w=>!w.wall&&w!==F);
  h+='<div class="room" data-r="'+E(r.id)+'"><div class="rh"><b>Room '+ROMAN[i]+'</b><input data-rf="name" value="'+E(r.name)+'" placeholder="Its name for visitors (blank: '+E((C.artist.name||'')+' · Room '+ROMAN[i])+')">'
   +'<button type="button" data-act="rup" title="Earlier"'+(i?'':' disabled')+'>↑</button><button type="button" data-act="rdn" title="Later"'+(i<C.rooms.length-1?'':' disabled')+'>↓</button>'+(C.rooms.length>1?'<button type="button" class="link danger" data-act="rdel">Remove room</button>':'')+'</div>'
   +(L.length&&L.length<3&&i?'<p class="warn">Fewer than 3 paintings: this room joins the room before it.</p>':'')+(!L.length?'<p class="warn">No paintings here yet: visitors won’t see this room.</p>':'')
   +'<p class="hint">Series in this room: '+C.series.map(s=>'<label class="chip'+(r.series.indexOf(s.id)>=0?' on':'')+'"><input type="checkbox" data-act="rser" data-s="'+E(s.id)+'"'+(r.series.indexOf(s.id)>=0?' checked':'')+'>'+E(s.name)+'</label>').join(' ')+'</p>'
   +'<label class="arch">End arch:<select data-rf="arch">'+opt('','Automatic'+(FA?' (now: '+FA.t+')':''),r.arch)+L.filter(w=>w.img.length).map(w=>opt(w.id,w.t,r.arch)).join('')+'</select></label>'
   +'<div class="walls">'+['L','R'].map(k=>{const W=wallList(r,k);return '<div class="wall"><h4>'+(k==='L'?'Left wall':'Right wall')+'</h4>'+(W.length?'<ol>'+W.map((w,j)=>'<li data-id="'+E(w.id)+'">'+pic(w)+'<span data-act="edit" data-id="'+E(w.id)+'"><b>'+(j+1)+'.</b> '+E(w.t)+'<small>'+E(sName(w.s))+'</small></span>'
     +'<button type="button" data-act="wup"'+(j?'':' disabled')+' title="Nearer the entrance">↑</button><button type="button" data-act="wdn"'+(j<W.length-1?'':' disabled')+' title="Further in">↓</button><button type="button" data-act="wsw" title="Move to the other wall">⇄</button><button type="button" data-act="wau" title="Back to automatic">×</button></li>').join('')+'</ol>':'<p class="hint">Nothing placed by hand.</p>')+'</div>'}).join('')+'</div>'
   +(auto.length?'<div class="auto"><h4>Placed automatically</h4><ul>'+auto.map(w=>'<li data-id="'+E(w.id)+'">'+pic(w)+'<span data-act="edit" data-id="'+E(w.id)+'">'+E(w.t)+'<small>'+E(sName(w.s))+'</small></span><button type="button" data-act="toL">Left wall</button><button type="button" data-act="toR">Right wall</button></li>').join('')+'</ul>'
   +'<button type="button" class="btn ghost" data-act="rall">Place all of these by hand</button> <span class="hint">(as they hang now: then move them as you like)</span></div>':'')+'</div>'});
 h+='<p><button type="button" class="btn" data-act="radd">+ Add a room</button></p>';$('#s-rooms').innerHTML=h}
document.addEventListener('input',e=>{const t=e.target;if(t.dataset.rf==='name'){const r=C.rooms.find(x=>x.id===t.closest('.room').dataset.r);if(r){r.name=t.value;dirty()}}});
document.addEventListener('change',e=>{const t=e.target,box=t.closest('.room');if(!box)return;const r=C.rooms.find(x=>x.id===box.dataset.r);if(!r)return;
 if(t.dataset.rf==='arch'){r.arch=t.value;const w=C.works.find(x=>x.id===t.value);if(w){C.rooms.forEach(x=>{if(x!==r&&x.arch===w.id)x.arch=''});w.wall='';w.n=null}renum(r);dirty();rooms()}
 else if(t.dataset.act==='rser'){const s=t.dataset.s;C.rooms.forEach(x=>x.series=x.series.filter(y=>y!==s));if(t.checked)r.series.push(s);dirty();rooms()}});
function placeAll(r){const F=finOf(r),auto=inRoom(r).filter(w=>!w.wall&&w!==F),len=k=>wallList(r,k).reduce((s,w)=>s+(+w.wi||24)+14,0);
 const order=r.series.concat(C.series.map(s=>s.id).filter(s=>r.series.indexOf(s)<0));
 order.forEach(s=>{const g=auto.filter(w=>w.s===s);if(!g.length)return;const k=len('L')<=len('R')?'L':'R';g.forEach(w=>{w.wall=k;w.n=999+C.works.indexOf(w)});renum(r)})}

// ---- series ----
function series(){let h='<h1>Series</h1><p>Rename a series, change the order, or start a new one. This order is the order in the menus and the list, and inside each room. A series hangs in one room: choose it here or under Rooms &amp; walls.</p>'
 +'<div class="scroll"><table><tr><th>Name</th><th>Paintings</th><th>Room</th><th></th></tr>';
 C.series.forEach((s,i)=>{const n=C.works.filter(w=>w.s===s.id).length,r=C.rooms.find(x=>x.series.indexOf(s.id)>=0);
  h+='<tr data-s="'+E(s.id)+'"><td><input data-sf="name" value="'+E(s.name)+'"'+(FIXED[s.name]?' readonly title="The gallery knows this series by its name (its frames, the tribute note), so it keeps it."':'')+'></td><td>'+n+'</td>'
   +'<td><select data-sf="room">'+opt('',C.rooms[0]?rShort(C.rooms[0])+' (not chosen)':'—',r?r.id:'')+C.rooms.map(x=>opt(x.id,rShort(x),r?r.id:'')).join('')+'</select></td>'
   +'<td class="nowrap"><button type="button" data-act="sup"'+(i?'':' disabled')+'>↑</button> <button type="button" data-act="sdn"'+(i<C.series.length-1?'':' disabled')+'>↓</button> '+(n?'':'<button type="button" class="link danger" data-act="sdel">Delete</button>')+'</td></tr>'});
 h+='</table></div><p><button type="button" class="btn" data-act="sadd">+ Add a series</button></p>';$('#s-series').innerHTML=h}
document.addEventListener('input',e=>{const t=e.target;if(t.dataset.sf==='name'&&!t.readOnly){const s=C.series.find(x=>x.id===t.closest('tr').dataset.s);if(s&&t.value.trim()){s.name=t.value;dirty()}}});
document.addEventListener('change',e=>{const t=e.target;if(t.dataset.sf!=='room')return;const id=t.closest('tr').dataset.s;C.rooms.forEach(x=>x.series=x.series.filter(y=>y!==id));const r=C.rooms.find(x=>x.id===t.value);if(r)r.series.push(id);dirty();series()});

// ---- the artist ----
function artist(){const a=C.artist;$('#s-artist').innerHTML='<h1>About the artist</h1><p>This is the start wall of the gallery and “About the artist”. Text you change here shows in English on the Hindi page until it is translated.</p>'
 +'<div class="form"><div class="row"><label>Name<input data-af="name" value="'+E(a.name)+'"></label><label>City<input data-af="place" value="'+E(a.place)+'"></label><label>Instagram<input data-af="instagram" value="'+E(a.instagram)+'" placeholder="the name, without @"></label></div>'
 +'<h3>Photo</h3><div class="pics">'+(a.portrait?'<figure><img alt="" src="'+E(th(a.portrait))+'"></figure>':'')+'<label class="add"><input type="file" accept="image/*" data-up="a"><span>'+(a.portrait?'Change photo':'+ Add photo')+'</span></label></div><p class="hint" id="aupst"></p>'
 +'<label>Biography <small>(leave an empty line between paragraphs)</small><textarea data-af="bio" rows="12">'+E(a.bio.join('\n\n'))+'</textarea></label>'
 +'<label>Education <small>(one per line)</small><textarea data-af="education" rows="3">'+E(a.education.join('\n'))+'</textarea></label>'
 +'<label>Exhibitions <small>(one per line, newest first)</small><textarea data-af="exhibitions" rows="5">'+E(a.exhibitions.join('\n'))+'</textarea></label>'
 +'<label>Press <small>(one per line)</small><textarea data-af="press" rows="3">'+E(a.press.join('\n'))+'</textarea></label></div>'}
document.addEventListener('input',e=>{const t=e.target,f=t.dataset.af;if(!f)return;const a=C.artist,v=t.value;
 if(f==='bio')a.bio=v.split(/\n\s*\n/).map(x=>x.trim()).filter(Boolean);else if(f==='education'||f==='exhibitions'||f==='press')a[f]=v.split('\n').map(x=>x.trim()).filter(Boolean);else a[f]=v;dirty()});
document.addEventListener('change',e=>{const t=e.target;if(t.dataset.up!=='a')return;uploadTo(t.files,u=>C.artist.portrait=u,()=>{if(curTab()==='artist')artist()},$('#aupst'));t.value=''});

// ---- versions ----
function versions(){let h='<h1>Versions</h1><p>Each time you publish, that version is kept here. To go back to one: open it as your draft, check it with Preview, then Publish.</p>'
 +'<div class="tools"><button type="button" class="btn ghost" data-act="discard"'+(LIVE&&!LIVE.same?'':' disabled')+'>Undo all changes not yet published</button><button type="button" class="link" data-act="builtin">Start again from the website’s built-in copy</button></div>';
 h+=VERS.length?'<div class="scroll"><table><tr><th>Published</th><th>Note</th><th></th></tr>'+VERS.map((v,i)=>'<tr><td>'+E(T(v.at))+(i?'':' <small>(live now)</small>')+'</td><td>'+E(v.note||'')+'</td><td><button type="button" class="link" data-act="vres" data-v="'+v.id+'">Open as draft</button></td></tr>').join('')+'</table></div>':'<p class="empty">Nothing published yet. Until you publish, visitors see the gallery’s built-in copy.</p>';
 $('#s-versions').innerHTML=h}

// ---- what might not look right, said before publishing ----
function warnings(){const out=[];C.works.forEach(w=>{if(!w.hide&&!w.img.length&&!gold(w))out.push('“'+(w.t||'A painting')+'” has no photo yet, so visitors won’t see it until it has one.')});visible().forEach(w=>{if(!w.t.trim())out.push('A painting has no name.')});
 C.rooms.forEach((r,i)=>{const n=inRoom(r).length;if(i&&n&&n<3&&!inRoom(r).every(gold))out.push(rShort(r)+' has fewer than 3 paintings, so it joins the room before it.')});
 C.rooms.forEach(r=>{const a=C.works.find(w=>w.id===r.arch);if(a&&(a.hide||!a.img.length||roomOf(a)!==r))out.push('“'+a.t+'” can’t hang in the end arch of '+rShort(r)+': it is hidden, has no photo, or is in another room.')});
 return out}
function publishDlg(){const W=warnings();$('#dlgb').innerHTML='<h2>Publish</h2><p>Visitors will see your changes as soon as they open or reload the gallery.</p>'
 +(W.length?'<p><b>Before you publish:</b></p><ul>'+W.map(x=>'<li>'+E(x)+'</li>').join('')+'</ul>':'')
 +'<label class="hint">A note for the Versions list (optional)<textarea id="pnote" rows="2" placeholder="For example: new photos of Udaan, Room II renamed"></textarea></label>'
 +'<div class="acts"><button type="button" class="btn ghost" data-act="dlgx">Not yet</button><button type="button" class="btn" data-act="pubgo">'+(W.length?'Publish anyway':'Publish')+'</button></div>';$('#dlg').hidden=false}

// ---- every button ----
document.addEventListener('click',async e=>{const b=e.target.closest('[data-act]');if(!b||b.disabled)return;const act=b.dataset.act;if(act==='rser')return;
 const w=EDIT,li=b.closest('li[data-id]'),lw=li&&C.works.find(x=>x.id===li.dataset.id),box=b.closest('.room'),r=box&&C.rooms.find(x=>x.id===box.dataset.r),tr=b.closest('tr[data-s]'),si=tr?C.series.findIndex(x=>x.id===tr.dataset.s):-1;
 if(b.tagName==='BUTTON')e.preventDefault();
 if(act==='edit')openEd(b.dataset.id);
 else if(act==='close')closeEd();
 else if(act==='add'){const n={id:'new-'+Date.now().toString(36),fresh:true,t:'New painting',s:FS||C.series[0].id,y:new Date().getFullYear(),wi:24,hi:30,mat:'Acrylic on Canvas',sold:0,img:[],story:'',hide:false,room:'',wall:'',n:null};
  C.works.push(n);dirty();openEd(n.id);const i=$('#edb input[data-f="t"]');i.focus();i.select()}
 else if(act==='pl'||act==='pr'){const i=+b.dataset.i,j=act==='pl'?i-1:i+1;[w.img[i],w.img[j]]=[w.img[j],w.img[i]];dirty();edRender()}
 else if(act==='px'){if(confirm('Remove this photo from the painting?')){w.img.splice(+b.dataset.i,1);dirty();edRender()}}
 else if(act==='url'){const u=(prompt('Paste the photo’s web link (it starts with https://)')||'').trim();if(!u)return;if(!/^https:\/\/\S+$/.test(u)){alert('That doesn’t look like a web link. It should start with https://');return}w.img.push(u);dirty();edRender()}
 else if(act==='del'){if(!confirm('Delete “'+w.t+'”?\n\nIt goes from the gallery when you publish. Until then you can undo it under Versions. To take it out of the gallery but keep it here, untick “Show in the gallery” instead.'))return;
  C.rooms.forEach(x=>{if(x.arch===w.id)x.arch=''});C.works.splice(C.works.indexOf(w),1);dirty();closeEd()}
 else if(act==='wup'||act==='wdn'){const L=wallList(r,lw.wall),i=L.indexOf(lw),j=act==='wup'?i-1:i+1;[L[i],L[j]]=[L[j],L[i]];L.forEach((x,k)=>x.n=k+1);dirty();rooms()}
 else if(act==='wsw'){lw.wall=lw.wall==='L'?'R':'L';lw.n=999;renum(r);dirty();rooms()}
 else if(act==='wau'){lw.wall='';lw.n=null;renum(r);dirty();rooms()}
 else if(act==='toL'||act==='toR'){lw.wall=act==='toL'?'L':'R';lw.n=999;renum(r);dirty();rooms()}
 else if(act==='rall'){placeAll(r);dirty();rooms()}
 else if(act==='rup'||act==='rdn'){const i=C.rooms.indexOf(r),j=act==='rup'?i-1:i+1;[C.rooms[i],C.rooms[j]]=[C.rooms[j],C.rooms[i]];dirty();rooms()}
 else if(act==='rdel'){const i=C.rooms.indexOf(r),to=C.rooms[i?i-1:1];if(!confirm('Remove '+rShort(r)+'? Its series and paintings move to '+rShort(to)+'.'))return;
  to.series=to.series.concat(r.series);C.works.forEach(x=>{if(x.room===r.id)x.room=''});C.rooms.splice(i,1);C.rooms.forEach(renum);dirty();rooms()}
 else if(act==='radd'){C.rooms.push({id:newId('r',C.rooms),name:'',series:[],arch:''});dirty();rooms();toast('Room added. Tick the series that hang in it, or set a painting’s room.')}
 else if(act==='sup'||act==='sdn'){const j=act==='sup'?si-1:si+1;[C.series[si],C.series[j]]=[C.series[j],C.series[si]];dirty();series()}
 else if(act==='sdel'){C.rooms.forEach(x=>x.series=x.series.filter(y=>y!==C.series[si].id));C.series.splice(si,1);dirty();series()}
 else if(act==='sadd'){const n=(prompt('Name of the new series')||'').trim();if(!n)return;C.series.push({id:newId('s',C.series),name:n});dirty();series()}
 else if(act==='pub'){await flush();publishDlg()}
 else if(act==='dlgx')$('#dlg').hidden=true;
 else if(act==='pubgo'){b.disabled=true;try{await flush();const j=await post('/admin/site/publish',{note:$('#pnote').value});closeEd();take(j);$('#dlg').hidden=true;render(curTab());toast('Published. Visitors see it now (anyone already in the gallery sees it after a reload).')}catch(x){b.disabled=false;alert(x.message)}}
 else if(act==='discard'||act==='builtin'||act==='vres'){
  const msg=act==='discard'?'Undo every change not yet published? The draft goes back to what visitors see now.':act==='builtin'?'Start again from the copy built into the website? Your draft is replaced (what is live stays until you publish).':'Open this version as your draft? Your current draft is replaced. Nothing changes for visitors until you publish.';
  if(!confirm(msg))return;try{await flush();closeEd();take(await post(act==='vres'?'/admin/site/restore':'/admin/site/discard',act==='vres'?{id:+b.dataset.v}:{builtin:act==='builtin'}));render(curTab());toast('Done. Check it with Preview, then Publish.')}catch(x){alert(x.message)}}
});
$('#pv').addEventListener('click',async e=>{if(!saving&&!pend)return;e.preventDefault();const win=window.open('about:blank','_blank');await flush();if(win)win.location=$('#pv').href});
$('#pub').dataset.act='pub';
load();
`;

export function sitePageHtml(key: string) {
  const k = encodeURIComponent(key);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Site · Anjaan’s Art House</title><style>${CSS}${SITE_CSS}</style>
<div class="top"><header><h1>Anjaan’s Art House <small>Admin · Site</small></h1></header>
<nav><a href="/admin?key=${k}">← Panel</a><a href="#works">Paintings</a><a href="#rooms">Rooms &amp; walls</a><a href="#series">Series</a><a href="#artist">The artist</a><a href="#versions">Versions</a></nav>
<div class="bar"><span id="state">Loading…</span><span class="sp"></span><a id="pv" class="btn ghost" target="_blank" rel="noopener" href="#">Preview</a><button id="pub" class="btn" type="button" disabled>Publish</button></div></div>
<main><section id="s-works"><p>Loading…</p></section><section id="s-rooms" hidden></section><section id="s-series" hidden></section><section id="s-artist" hidden></section><section id="s-versions" hidden></section></main>
<div id="ed" class="sheet" hidden><div class="in"><div id="edb"></div><p id="upst" class="hint"></p></div></div>
<div id="dlg" class="dlg" hidden><div class="in" id="dlgb"></div></div>
<script>const K=${JSON.stringify(key).replace(/</g, "\\u003c")};${CLIENT}</script></html>`;
}
