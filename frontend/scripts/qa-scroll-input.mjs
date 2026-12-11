import{chromium}from'playwright';import{writeFile}from'node:fs/promises';
const base=process.env.CABO_QA_URL||'http://127.0.0.1:3005',report=[];const browser=await chromium.launch({channel:'chrome',headless:true});
try{for(const width of[1440,390]){const page=await browser.newPage({viewport:{width,height:width===1440?900:844}});await page.goto(base+'/?cinematic-debug=1');await page.waitForFunction(()=>document.querySelector('.cinematic-experience')?.dataset.mode==='world');
const state=()=>page.locator('.cinematic-experience').evaluate(el=>JSON.parse(el.dataset.metrics));
const settle=()=>page.waitForFunction(()=>{const m=JSON.parse(document.querySelector('.cinematic-experience').dataset.metrics);return m.progress===m.renderedProgress;});
await page.mouse.move(width/2,400);for(let i=0;i<8;i++){await page.mouse.wheel(0,200);await page.waitForTimeout(80);}await page.waitForTimeout(200);await settle();const slow=await state();
await page.mouse.wheel(0,30000);await page.waitForTimeout(200);await settle();const fast=await state();
await page.mouse.wheel(0,-30000);await page.waitForTimeout(200);await settle();const reverse=await state();
if(slow.progress<=0||slow.progress>=.5||fast.progress<.999||reverse.progress>.001)throw Error('Wheel-input progression failed');
const before=reverse.renderSamples;await page.waitForTimeout(500);const idle=await state();report.push({width,slow:slow.progress,fast:fast.progress,reverse:reverse.progress,stoppedRendering:before===idle.renderSamples});await page.close();}
await writeFile((process.env.CABO_QA_OUT||'references/refinement/after')+'/scroll-input-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}finally{await browser.close();}
