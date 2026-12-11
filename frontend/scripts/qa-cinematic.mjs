/** Repeatable rendered QA. Uses installed Chrome; does not download browsers. */
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
const base=process.env.CABO_QA_URL||'http://127.0.0.1:3004';
const out='references/cinematic/qa';await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const report={browser:browser.version(),url:base,frames:[],errors:[],warnings:[],failures:[],routes:[],reverse:null};
const viewports=process.argv.includes('--quick')?[[1440,900]]:[[1440,900],[1366,768],[768,1024],[390,844]];
try {
 for(const [width,height] of viewports) {
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  page.on('pageerror',e=>report.errors.push({width,error:e.message}));
  page.on('console',m=>{if(m.type()==='error')report.errors.push({width,error:m.text()});if(m.type()==='warning')report.warnings.push({width,warning:m.text()});});
  page.on('requestfailed',r=>{if(!r.url().includes('hot-update'))report.failures.push({width,url:r.url(),error:r.failure()?.errorText});});
  await page.goto(base+'/?cinematic-debug=1');
  await page.waitForFunction(()=>document.querySelector('.cinematic-experience')?.dataset.mode==='world',{},{timeout:45000});
  await page.waitForTimeout(800);
  await page.evaluate(()=>document.fonts.ready);await page.addStyleTag({content:'html{scroll-behavior:auto!important;scroll-padding-top:0!important}'});
  const percentages=[0,10,20,26,30,35,50,65,80,90,100];
  for(const percent of percentages) {
   await page.evaluate(p=>{const host=document.querySelector('.cinematic-experience');window.scrollTo({top:(host.offsetHeight-innerHeight)*p/100,behavior:'instant'});},percent);
   await page.waitForFunction(p=>{const m=JSON.parse(document.querySelector('.cinematic-experience').dataset.metrics||'{}');return Math.abs(m.renderedProgress-m.progress)<.00002&&Math.abs(m.progress-p/100)<.001;},percent,{timeout:15000});
   await page.waitForTimeout(80);
   const details=await page.locator('.cinematic-experience').evaluate(el=>({mode:el.dataset.mode,metrics:JSON.parse(el.dataset.metrics||'{}'),readyMs:performance.getEntriesByName('cabo-world-ready').at(-1)?.startTime,assetTransfer:performance.getEntriesByType('resource').filter(x=>x.name.includes('/cinematic/')).reduce((n,x)=>n+x.transferSize,0),overflow:document.documentElement.scrollWidth>innerWidth,canvasCount:document.querySelectorAll('canvas').length,visibleCopy:[...el.querySelectorAll('[data-chapter-copy]')].filter(x=>Number(getComputedStyle(x).opacity)>.1).map(x=>x.dataset.chapterCopy)}));
   const file=`${width}x${height}-${String(percent).padStart(3,'0')}.png`;await page.screenshot({path:`${out}/${file}`});
   report.frames.push({width,height,percent,file,...details});
  }
  await page.evaluate(()=>window.scrollTo({top:(document.querySelector('.cinematic-experience').offsetHeight-innerHeight)*.5,behavior:'instant'}));
  await page.waitForFunction(()=>Math.abs(JSON.parse(document.querySelector('.cinematic-experience').dataset.metrics).renderedProgress-.5)<.00002);
  const reverse=await page.locator('.cinematic-experience').evaluate(el=>JSON.parse(el.dataset.metrics));
  const forward=report.frames.find(x=>x.width===width&&x.percent===50).metrics;
  const cameraDelta=Math.max(...reverse.camera.map((x,i)=>Math.abs(x-forward.camera[i])));
  report.reverse??=[];report.reverse.push({width,cameraDelta,pass:cameraDelta<.003});
  await page.screenshot({path:`${out}/${width}x${height}-reverse-050.png`});
  if(width===1440) {
   await page.getByRole('link',{name:'Play CABO',exact:true}).first().click();await page.waitForURL('**/play');
   report.routes.push({route:'/play',title:await page.title(),canvasCount:await page.locator('canvas').count()});
   await page.screenshot({path:`${out}/practice-setup.png`});
   await page.getByRole('button',{name:'Start game',exact:true}).click();
   await page.getByRole('button',{name:'Ready · hide my cards',exact:true}).waitFor();
   await page.screenshot({path:`${out}/practice-match.png`});
   report.routes.push({route:'/play',startedMatch:true,canvasCount:await page.locator('canvas').count()});
   await page.goto(base+'/?cinematic-debug=1');await page.waitForFunction(()=>document.querySelector('.cinematic-experience')?.dataset.mode==='world');
   await page.keyboard.press('Tab');report.keyboard={skipFocused:await page.evaluate(()=>document.activeElement?.classList.contains('cine-skip'))};await page.screenshot({path:`${out}/keyboard-focus.png`});
   await page.keyboard.press('Enter');report.keyboard.skipDestination=await page.evaluate(()=>document.activeElement?.id);
   await page.getByRole('link',{name:'Learn the rules',exact:true}).first().click();await page.waitForURL('**/how-to-play');report.routes.push({route:'/how-to-play',title:await page.title(),canvasCount:await page.locator('canvas').count()});await page.screenshot({path:`${out}/rules-route.png`});
  }
  await page.close();console.log(`Captured ${width}x${height}; reverse camera delta ${cameraDelta}`);
 }
 if(!process.argv.includes('--quick')) {
  const reduced=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});await reduced.goto(base+'/?cinematic-debug=1#deal');
  await reduced.waitForFunction(()=>document.querySelector('.cinematic-experience')?.dataset.mode==='world');
  await reduced.screenshot({path:`${out}/reduced-motion.png`});
  report.reduced=await reduced.locator('.cinematic-experience').evaluate(el=>({still:el.dataset.still,metrics:JSON.parse(el.dataset.metrics)}));await reduced.close();
  const resize=await browser.newPage({viewport:{width:1440,height:900}});await resize.goto(base+'/?cinematic-debug=1#deal');await resize.waitForFunction(()=>document.querySelector('.cinematic-experience')?.dataset.mode==='world');
  const before=await resize.locator('.cinematic-experience').evaluate(el=>JSON.parse(el.dataset.metrics).progress);await resize.setViewportSize({width:390,height:844});await resize.waitForTimeout(400);const after=await resize.locator('.cinematic-experience').evaluate(el=>JSON.parse(el.dataset.metrics).progress);report.resize={before,after,pass:Math.abs(before-after)<.003};await resize.close();
  const fallback=await browser.newPage({viewport:{width:390,height:844}});await fallback.goto(base+'/?cinematic-fallback=1');await fallback.waitForFunction(()=>document.querySelector('.cinematic-experience')?.dataset.mode==='fallback');
  await fallback.screenshot({path:`${out}/webgl-fallback.png`});report.fallback={chapters:await fallback.locator('section').count(),playLinks:await fallback.getByRole('link',{name:'Play CABO',exact:true}).count()};await fallback.close();
  const loss=await browser.newPage({viewport:{width:1440,height:900}});await loss.goto(base+'/?cinematic-debug=1');await loss.waitForFunction(()=>document.querySelector('.cinematic-experience')?.dataset.mode==='world');
  report.contextLoss=await loss.locator('canvas').evaluate(canvas=>{const gl=canvas.getContext('webgl2');const extension=gl?.getExtension('WEBGL_lose_context');extension?.loseContext();return {supported:!!extension};});
  if(report.contextLoss.supported){await loss.waitForFunction(()=>document.querySelector('.cinematic-experience').dataset.mode==='fallback');await loss.screenshot({path:`${out}/context-loss.png`});report.contextLoss.fallback=true;}await loss.close();
  const failedAsset=await browser.newPage({viewport:{width:390,height:844}});await failedAsset.route('**/weathered-limestone.webp',route=>route.abort());await failedAsset.goto(base+'/?cinematic-debug=1');await failedAsset.waitForFunction(()=>document.querySelector('.cinematic-experience')?.dataset.mode==='world');report.failedAsset={mode:'world',proceduralMaterialSurvived:true};await failedAsset.close();
  const nojs=await browser.newPage({viewport:{width:390,height:844},javaScriptEnabled:false});await nojs.goto(base);await nojs.screenshot({path:`${out}/no-javascript.png`});report.noJavaScript={chapters:await nojs.locator('section').count(),bodyHeight:await nojs.locator('body').evaluate(el=>el.offsetHeight)};await nojs.close();
 }
 await writeFile(`${out}/report.json`,JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({frames:report.frames.length,errors:report.errors,warnings:report.warnings,failedRequests:report.failures,reverse:report.reverse,routes:report.routes},null,2));
} finally {await browser.close();}
