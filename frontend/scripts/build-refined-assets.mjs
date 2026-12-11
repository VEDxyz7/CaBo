/** Deterministic delivery assets. Original generated PNGs stay in CODEX_HOME. */
import sharp from 'sharp';import {mkdir,writeFile} from 'node:fs/promises';
const source=(process.env.CABO_GENERATED_DIR||'/Users/vedparikh/.codex/generated_images/01a2626e-5b5a-7063-8921-609b95a54d9a').replace(/\/$/,'')+'/';
const dir='public/cinematic';await mkdir(dir+'/cards',{recursive:true});
await sharp(source+'exec-a367bc93-5096-471c-8a86-4c2597991530.png').webp({quality:91}).toFile(dir+'/environment/highland-dusk-v2.webp');
await sharp(source+'exec-a367bc93-5096-471c-8a86-4c2597991530.png').resize({width:1024}).webp({quality:86}).toFile(dir+'/environment/highland-dusk-v2-mobile.webp');
await sharp(source+'exec-d6d90163-ed27-49e8-bd43-d5e557835732.png').resize(768,768).webp({quality:90,alphaQuality:100}).toFile(dir+'/textures/fir-branch-v2.webp');
await sharp(source+'exec-99081cd6-5766-49da-a840-7bf7b55b1222.png').resize(1024,1024).webp({quality:90}).toFile(dir+'/textures/walnut-v2.webp');
await sharp(source+'exec-99081cd6-5766-49da-a840-7bf7b55b1222.png').resize(512,512).greyscale().normalise().webp({quality:84}).toFile(dir+'/textures/walnut-height-v2.webp');
const border=`<rect x="22" y="22" width="536" height="796" rx="23" fill="none" stroke="#bb9b60" stroke-width="1.7"/><rect x="31" y="31" width="518" height="778" rx="18" fill="none" stroke="#bb9b60" stroke-width=".8"/>`;
let lines='';for(let i=0;i<48;i++){const a=i/48*Math.PI*2;lines+=`<path d="M${290+Math.cos(a)*97} ${420+Math.sin(a)*148} L${290+Math.cos(a)*130} ${420+Math.sin(a)*188}" stroke="#ad8e52" stroke-width=".6" opacity=".55"/>`;}
const back=`<svg xmlns="http://www.w3.org/2000/svg" width="580" height="840" viewBox="0 0 580 840">${border}<g fill="none" stroke="#b99c63" stroke-width="1.3"><ellipse cx="290" cy="420" rx="132" ry="190"/><ellipse cx="290" cy="420" rx="138" ry="196"/>${lines}<path d="m290 320 77 100-77 100-77-100Z"/><path d="m290 328 70 92-70 92-70-92Z" stroke-width=".6"/>${[[55,55],[525,55],[55,785],[525,785]].map(([x,y])=>`<path d="M${x-12} ${y+16}V${y-12}h28M${x-6} ${y+10}V${y-6}h16"/>`).join('')}</g><text x="290" y="447" text-anchor="middle" font-family="Georgia,serif" font-size="91" fill="#d0b780">C</text><text x="290" y="681" text-anchor="middle" font-family="Georgia,serif" font-size="19" letter-spacing="8" fill="#c4a970">CABO</text></svg>`;
const backImage=await sharp(dir+'/textures/emerald-leather.webp').resize(580,840,{fit:'cover'}).composite([{input:Buffer.from(back)}]).webp({quality:95}).toBuffer();await writeFile(dir+'/cards/cabo-back-v2.webp',backImage);
const suits={spades:'♠',clubs:'♣',hearts:'♥',diamonds:'♦'};
function pipPositions(n){
 if(n===1)return[[290,423]];if(n===2)return[[290,250],[290,590]];if(n===3)return[[290,240],[290,420],[290,600]];
 let points=[];const rows=n<6?[250,590]:n<9?[240,420,600]:[220,350,480,610];for(const x of [190,390])for(const y of rows)points.push([x,y]);
 if(n%2)points.push([290,n===7?320:420]);if(n===8)points.push([290,320],[290,520]);if(n===10)points.push([290,285],[290,545]);return points;
}
for(const [suit,glyph]of Object.entries(suits))for(const rank of ['A','2','3','4','5','6','7','8','9','10','J','Q','K']){
 const color=suit==='hearts'||suit==='diamonds'?'#8a3028':'#173a2e';const court=['J','Q','K'].includes(rank);
 const corner=`<text x="69" y="97" text-anchor="middle" font-size="61">${rank}</text><text x="69" y="151" text-anchor="middle" font-size="45">${glyph}</text>`;
 const center=court?`<rect x="168" y="225" width="244" height="390" rx="70" fill="none" stroke="${color}" stroke-width="1" opacity=".5"/><path d="m290 260 88 160-88 160-88-160Z" fill="none" stroke="${color}" stroke-width="1" opacity=".35"/><text x="290" y="420" text-anchor="middle" dominant-baseline="central" font-size="132">${rank}</text><text x="290" y="544" text-anchor="middle" font-size="68">${glyph}</text>`:pipPositions(rank==='A'?1:Number(rank)).map(([x,y])=>`<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="${rank==='A'?164:74}"${y>430?` transform="rotate(180 ${x} ${y})"`:''}>${glyph}</text>`).join('');
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="580" height="840" viewBox="0 0 580 840"><rect width="580" height="840" rx="28" fill="#eee5d0"/><rect x="27" y="27" width="526" height="786" rx="20" fill="none" stroke="#bdab83" stroke-width="1"/><g fill="${color}" font-family="Georgia,serif">${corner}<g transform="rotate(180 290 420)">${corner}</g>${center}<text x="290" y="740" text-anchor="middle" font-size="14" letter-spacing="5" opacity=".7">CABO</text></g></svg>`;
 await writeFile(`${dir}/cards/${rank}-${suit}.svg`,svg);
 await writeFile(`${dir}/cards/${rank}-${suit}-body.svg`,svg.replace(corner,'').replace(`<g transform="rotate(180 290 420)">${corner}</g>`,''));
}
console.log('Generated delivery textures and all 52 precise card faces');
await sharp(source+'exec-6394287b-404a-4cb6-aad6-ca85946734d5.png').resize(1024,1024).webp({quality:91}).toFile(dir+'/textures/emerald-baize-v2.webp');
await sharp(source+'exec-df5f050d-d936-46a1-8926-91b81e4fe582.png').resize(1024,1024).webp({quality:91}).toFile(dir+'/textures/schist-v2.webp');
for(const [name,file,strength]of [['schist','schist-v2.webp',2.8],['walnut','walnut-v2.webp',1.2],['stone','weathered-limestone.webp',2],['baize','emerald-baize-v2.webp',.8]]){
 const{data,info}=await sharp(dir+'/textures/'+file).resize(512,512).greyscale().raw().toBuffer({resolveWithObject:true});const n=Buffer.alloc(info.width*info.height*3);
 for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++){
  const h=(xx,yy)=>data[((yy+info.height)%info.height)*info.width+(xx+info.width)%info.width]/255;
  const dx=(h(x+1,y)-h(x-1,y))*strength,dy=(h(x,y+1)-h(x,y-1))*strength,l=Math.hypot(dx,dy,1),i=(y*info.width+x)*3;
  n[i]=Math.round((-dx/l*.5+.5)*255);n[i+1]=Math.round((dy/l*.5+.5)*255);n[i+2]=Math.round((1/l*.5+.5)*255);
 }
 await sharp(n,{raw:{width:info.width,height:info.height,channels:3}}).webp({quality:95}).toFile(`${dir}/textures/${name}-normal-v2.webp`);
}
if(process.env.CABO_PANORAMA_SOURCE)for(const[width,suffix,quality]of[[6144,'',88],[3072,'-mobile',84]])await sharp(process.env.CABO_PANORAMA_SOURCE).resize({width}).webp({quality}).toFile(`${dir}/environment/alpine-panorama-v2${suffix}.webp`);
