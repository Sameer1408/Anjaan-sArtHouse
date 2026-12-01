const fs=require('fs'),https=require('https');
const B='https://res.cloudinary.com/wbwvb4sk/image/upload/';
const L={elon:'v1786278466/elon1.jpg',sudha:'v1786597539/sudha_murthy_1.jpg',modi:'v1786597528/narendra_modi.jpg',sonu:'v1786597537/sonu_sood_1.jpg',
red:'v1786597543/Udaan_red_1.jpg',blue:'v1786597542/Udaan_blue_1_2.jpg',yellow:'v1786597544/Udaan_yellow_1.jpg',
blackhole:'v1786597516/Black_Hole_1.jpg',surya:'v1786597541/the_surya_1.jpg',shiv:'v1786597535/shiv_parwati_1.jpg',mc1:'v1786597524/Mother_and_child_-1_1.jpg',
eravat:'v1786597518/Erawat.jpg',sati:'v1786597534/sati_1.jpg',utpatti:'v1789453224/utpatti.jpg',uttejana:'v1786597550/uttejana_1.jpg',prahar:'v1786597530/prahar_1_1.jpg',
hanuman:'v1786597514/bal_hanuman_1.jpg',rani:'v1788857530/Rani_Kamlapati_10.jpg',kunti:'v1786597522/kunti_1.jpg',naav:'v1786597521/jeevan_ki_naon_1.jpg',maa:'v1786597523/meri_maa_1.jpg',artist:'v1786597515/artist.jpg'};
const get=(u,f)=>new Promise((ok,no)=>https.get(u,r=>{if(r.statusCode!==200)return no(new Error(u+' '+r.statusCode));const w=fs.createWriteStream(f);r.pipe(w);w.on('finish',ok)}).on('error',no));
(async()=>{for(const [k,p] of Object.entries(L)){await get(B+p,'img/'+k+'.jpg');console.log(k,fs.statSync('img/'+k+'.jpg').size)}})();
