/** Real production browser QA; all game actions use visible controls and the real engine. */
import{chromium}from'playwright';import{mkdir,writeFile}from'node:fs/promises';
const base=process.env.CABO_QA_URL||'http://127.0.0.1:3005',out=process.env.CABO_QA_OUT||'references/refinement/after';await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const report={browser:browser.version(),url:base,frames:[],routes:[],reverse:[],errors:[],warnings:[],failedRequests:[],loading:[],matches:[],checks:[]};
const sizes=process.argv.includes('--loading-only')?[]:process.argv.includes('--quick')?[[1440,900]]:[[1440,900],[1366,768],[768,1024],[390,844]];
async function shot(page,name,fullPage=false){await page.screenshot({path:`${out}/${name}.png`,fullPage});return name+'.png';}
async function ready(page){await page.waitForFunction(()=>document.querySelector('.cinematic-experience')?.dataset.mode==='world',null,{timeout:60000});await page.evaluate(()=>document.fonts.ready);}
async function progress(page,p){await page.evaluate(p=>scrollTo({top:(document.querySelector('.cinematic-experience').offsetHeight-innerHeight)*p,behavior:'instant'}),p);await page.waitForFunction(p=>{const m=JSON.parse(document.querySelector('.cinematic-experience')?.dataset.metrics||'{}');return Math.abs(m.progress-p)<.001&&Math.abs(m.progress-m.renderedProgress)<.00002},p,{timeout:20000});}
async function metrics(page){return page.locator('.cinematic-experience').evaluate(el=>({cls:window.caboCLS,longTasks:window.caboLongTasks,mode:el.dataset.mode,metrics:JSON.parse(el.dataset.metrics||'{}'),readyMs:performance.getEntriesByName('cabo-world-ready').at(-1)?.startTime,images:performance.getEntriesByType('resource').filter(x=>x.name.includes('/cinematic/')).reduce((a,x)=>a+x.transferSize,0),overflow:document.documentElement.scrollWidth>innerWidth,canvases:document.querySelectorAll('canvas').length}));}
async function watch(page,label){await page.addInitScript(()=>{window.caboCLS=0;window.caboLongTasks=[];try{new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.caboCLS+=e.value;}).observe({type:'layout-shift',buffered:true});new PerformanceObserver(list=>{window.caboLongTasks.push(...list.getEntries().map(x=>x.duration));}).observe({type:'longtask',buffered:true});}catch{}});page.on('pageerror',e=>report.errors.push({label,message:e.message}));page.on('console',m=>{if(m.type()==='error')report.errors.push({label,message:m.text()});if(m.type()==='warning')report.warnings.push({label,message:m.text()});});page.on('requestfailed',r=>report.failedRequests.push({label,url:r.url(),error:r.failure()?.errorText}));}
async function enabled(page,regex){const buttons=page.getByRole('button',{name:regex});for(const button of await buttons.all())if(await button.isVisible()&&await button.isEnabled())return button;return null;}
async function completeMatch(page,width){
 await page.goto(base+'/play');await page.getByRole('button',{name:/^1 bot/i}).click();await page.getByRole('button',{name:/^easy/i}).click();await page.getByRole('button',{name:'Start game',exact:true}).click();await page.getByRole('button',{name:'Ready · hide my cards'}).click();
 const actions=[];let replaced=false;
 for(let i=0;i<220;i++){
  if(await page.getByRole('button',{name:'Rematch · new cards'}).count())break;
  let button=await enabled(page,/^Draw a card$/);
  if(button){await button.click();actions.push('draw');}
  else if((button=await enabled(page,/^Discard drawn card$/))){
   const target=page.getByRole('region',{name:'Your hand'}).getByRole('button',{name:/selectable/}).first();
   if(!replaced&&await target.count()){await target.click();await page.getByRole('button',{name:'Replace selected card'}).click();replaced=true;actions.push('replace');await shot(page,`${width}-match-replacement`,true);}
   else{await button.click();actions.push('discard');}
  }else if((button=await enabled(page,/^(Skip power|Done · hide the card|Keep this pair|Call CABO|Continue|Finish snap window|Finish & reveal)$/))){const name=await button.innerText();await button.click();actions.push(name);}
  else if(await page.getByRole('button',{name:'Transfer selected card'}).count()){
   const source=page.getByRole('region',{name:'Your hand'}).getByRole('button',{name:/selectable/}).first();if(await source.count()){await source.click();await page.getByRole('button',{name:'Transfer selected card'}).click();actions.push('transfer');}
  }
  await page.waitForTimeout(250);
 }
 const complete=await page.getByRole('button',{name:'Rematch · new cards'}).count()>0;
 if(!complete)throw new Error('The complete practice-match browser test did not reach results');
 await page.waitForTimeout(650);await shot(page,`${width}-complete-match`,true);const rankings=await page.getByLabel('Final rankings').innerText();
 await page.getByRole('button',{name:'Table history +'}).click();const history=await page.getByRole('list',{name:'Gameplay history'}).innerText();await shot(page,`${width}-match-history`,true);
 report.matches.push({width,complete,replaced,actions,rankings,history,canvasCount:await page.locator('canvas').count(),alerts:await page.getByRole('alert').allTextContents(),focus:await page.evaluate(()=>({tag:document.activeElement?.tagName,classes:document.activeElement?.className,skipFocused:document.querySelector('.skip-link')?.matches(':focus')}))});
 await page.getByRole('button',{name:'Rematch · new cards'}).click();await page.getByRole('button',{name:'Ready · hide my cards'}).waitFor();
 await page.getByRole('button',{name:'Restart',exact:true}).click();await shot(page,`${width}-restart-dialog`);await page.getByRole('button',{name:'Keep playing'}).click();
 await page.getByRole('button',{name:'Exit',exact:true}).click();await page.getByRole('button',{name:'Exit to setup'}).click();await page.getByRole('button',{name:'Start game',exact:true}).waitFor();
}
try{
 for(const[width,height]of sizes){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});await watch(page,`${width}`);
  await page.goto(base+'/?cinematic-debug=1');await ready(page);await page.addStyleTag({content:'html{scroll-behavior:auto!important;scroll-padding-top:0!important}'});
  for(const p of[0,.1,.19,.20,.26,.28,.30,.35,.36,.43,.465,.475,.485,.495,.51,.58,.61,.625,.65,.675,.69,.73,.81,.9,1]){
   await progress(page,p);const details=await metrics(page),file=await shot(page,`${width}-world-${Math.round(p*1000).toString().padStart(4,'0')}`);report.frames.push({width,height,progress:p,file,...details});
   if(details.metrics.cardClearance<.0059||details.overflow||details.canvases!==1)throw new Error('Cinematic geometry/layout invariant failed');
  }
  const forward=report.frames.find(x=>x.width===width&&x.progress===.475).metrics;await progress(page,.475);const back=(await metrics(page)).metrics;report.reverse.push({width,delta:Math.max(...back.camera.map((x,i)=>Math.abs(x-forward.camera[i])))});await shot(page,`${width}-reverse-flip`);
  const copy=await page.locator('.cinematic-experience').innerText();report.checks.push({width,removedLabels:!['Scroll to enter','The Emerald Chamber','Motion on','Memory is your only map','Free local practice · 2–4 players'].some(x=>copy.includes(x))});
  await progress(page,0);await page.keyboard.press('Tab');report.checks.push({width,skipFirst:await page.evaluate(()=>document.activeElement?.classList.contains('cine-skip'))});await page.keyboard.press('Enter');await page.waitForFunction(()=>document.activeElement?.textContent==='Play CABO');await page.waitForFunction(()=>JSON.parse(document.querySelector('.cinematic-experience').dataset.metrics).renderedProgress>.999);const finalState=(await metrics(page)).metrics;if(finalState.progress<.999)throw Error('Keyboard skip did not reach final invitation');report.checks.push({width,keyboardFinal:true,tableBounds:finalState.tableBounds,finalActions:await page.locator('.cine-actions a').count(),earlyActions:await page.locator('.cine-nav a[href="/play"],.cine-nav a[href="/how-to-play"],.cine-chapter-tower a').count(),motionControls:await page.getByRole('button',{name:/pause|motion/i}).count()});
  for(const[route,name]of[['/play','setup'],['/lobby','lobby'],['/how-to-play','rules'],['/live','live'],['/preview?scenario=power-12','power'],['/preview?scenario=snap-opponent','snap'],['/preview?scenario=ties','results'],['/missing-page','404']]){
   await page.goto(base+route);await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(120);await shot(page,`${width}-${name}`,true);
   const state=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,canvasCount:document.querySelectorAll('canvas').length}));report.routes.push({width,route,...state});if(state.overflow||state.canvasCount)throw new Error('Application layout/canvas isolation failed');
   if(name==='setup'){
    // Every player count and difficulty stays selectable; standard clock styling is inspected too.
    for(const bots of[1,2,3])await page.getByRole('button',{name:new RegExp(`^${bots} bot`,'i')}).click();
    for(const difficulty of['easy','medium','hard'])await page.getByRole('button',{name:new RegExp('^'+difficulty,'i')}).click();
    await page.getByRole('button',{name:/^Standard clocks/i}).click();await page.getByRole('button',{name:'Start game',exact:true}).click();await page.getByRole('button',{name:'Ready · hide my cards'}).waitFor();await shot(page,`${width}-match`,true);
   }
   if(name==='lobby'){
    await page.getByRole('button',{name:'2 players',exact:true}).click();await page.getByRole('button',{name:'Create preview room'}).click();await page.getByRole('button',{name:'Add preview guest'}).click();await shot(page,`${width}-lobby-ready`,true);
   }
   if(name==='live'){
    await page.getByRole('button',{name:'Connect wallet'}).click();await page.getByRole('dialog').waitFor();await page.waitForTimeout(350);await shot(page,`${width}-wallet-dialog`);await page.getByRole('button',{name:'Close dialog'}).click();
   }
  }
  if(width===1440||width===390)await completeMatch(page,width);
  await page.close();await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log('Verified viewport',width,height);
 }
 if(!process.argv.includes('--quick')){
  const loadingContext=await browser.newContext({viewport:{width:1440,height:900}});const page=await loadingContext.newPage();await watch(page,'loading');
  const cdp=await page.context().newCDPSession(page);await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:750000,uploadThroughput:300000});
  await page.goto(base+'/?cinematic-debug=1',{waitUntil:'commit'});await page.waitForSelector('.cine-poster');await shot(page,'cold-loading');await ready(page);await shot(page,'cold-ready');report.loading.push({kind:'cold-slow',...(await metrics(page))});
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});await cdp.send('Network.setCacheDisabled',{cacheDisabled:false});
  await page.reload();await ready(page);report.loading.push({kind:'cached',...(await metrics(page))});await shot(page,'cached-ready');
  for(const p of[.28,.475,.81]){
   await progress(page,p);const before=(await metrics(page)).metrics;await page.reload({waitUntil:'commit'});await page.waitForSelector('.cine-poster');await shot(page,`reload-${Math.round(p*1000)}-loading`);await ready(page);await page.waitForTimeout(150);const after=await metrics(page);await shot(page,`reload-${Math.round(p*1000)}-ready`);report.loading.push({kind:'reload',at:p,before,after,delta:Math.abs(after.metrics.progress-p),snapshotApplied:await page.locator('#cabo-poster-restore').textContent().then(x=>x.includes('data:image'))});
  }
  // Hidden-tab pause and resumed exact state.
  const prior=(await metrics(page)).metrics;const other=await page.context().newPage();await other.goto('about:blank');await other.bringToFront();const visibilityWhileAway=await page.evaluate(()=>document.visibilityState);await page.bringToFront();await page.waitForTimeout(100);report.checks.push({visibilityWhileAway,hiddenTabResume:Math.abs((await metrics(page)).metrics.progress-prior.progress)<.001});await other.close();
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(150);report.checks.push({resizeProgress:(await metrics(page)).metrics.progress});await shot(page,'resize-preserved');await page.close();
  const reduced=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});await reduced.goto(base+'/?cinematic-debug=1#deal');await ready(reduced);await shot(reduced,'reduced-motion');report.checks.push({reduced:(await metrics(reduced)).metrics});await reduced.close();
  const fallback=await browser.newPage({viewport:{width:390,height:844}});await fallback.goto(base+'/?cinematic-fallback=1');await fallback.waitForFunction(()=>document.querySelector('.cinematic-experience')?.dataset.mode==='fallback');await shot(fallback,'webgl-fallback',true);report.checks.push({fallbackSections:await fallback.locator('section').count()});await fallback.close();
  const lost=await browser.newPage({viewport:{width:1440,height:900}});await lost.goto(base+'/?cinematic-debug=1');await ready(lost);await lost.locator('canvas').evaluate(c=>c.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext());await lost.waitForFunction(()=>document.querySelector('.cinematic-experience').dataset.mode==='fallback');await shot(lost,'context-loss');await lost.close();
  const nojs=await browser.newPage({viewport:{width:390,height:844},javaScriptEnabled:false});await nojs.goto(base);await shot(nojs,'no-javascript',true);const noJavaScriptHeadings=await nojs.getByRole('heading').count();if(noJavaScriptHeadings!==7)throw new Error('No-JavaScript story headings are hidden');report.checks.push({noJavaScriptSections:await nojs.locator('section').count(),noJavaScriptHeadings});await nojs.close();
 }
 await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({frames:report.frames.length,routes:report.routes.length,matches:report.matches.map(x=>({width:x.width,complete:x.complete,replaced:x.replaced})),errors:report.errors,warnings:report.warnings,failedRequests:report.failedRequests,loading:report.loading.map(x=>({kind:x.kind,at:x.at,readyMs:x.readyMs,delta:x.delta,snapshotApplied:x.snapshotApplied})),reverse:report.reverse,checks:report.checks},null,2));
}finally{await browser.close();}
