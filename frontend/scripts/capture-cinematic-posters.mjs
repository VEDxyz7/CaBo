import {chromium}from'playwright';import sharp from'sharp';
const base=process.env.CABO_QA_URL||'http://127.0.0.1:3004';
const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
try{for(const[width,height,name]of[[1440,900,'desktop'],[1366,768,'laptop'],[768,1024,'tablet'],[390,844,'mobile']]){
 const p=await b.newPage({viewport:{width,height},deviceScaleFactor:1});await p.goto(base+'/?cinematic-debug=1');await p.waitForFunction(()=>document.querySelector('.cinematic-experience')?.dataset.mode==='world');
 await p.evaluate(()=>scrollTo({top:0,behavior:'instant'}));await p.waitForFunction(()=>JSON.parse(document.querySelector('.cinematic-experience').dataset.metrics).renderedProgress<.00001);
 const frame=await p.evaluate(()=>{dispatchEvent(new Event('pagehide'));return JSON.parse(sessionStorage.getItem('cabo-cinematic-frame-v3')).frame;});
 await sharp(Buffer.from(frame.split(',')[1],'base64')).webp({quality:92}).toFile(`public/cinematic/environment/opening-${name}-v3.webp`);
 console.log(name,await p.locator('.cinematic-experience').evaluate(el=>JSON.parse(el.dataset.metrics)));await p.close();
}}finally{await b.close();}
