import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
const base=process.env.CABO_QA_URL||'http://127.0.0.1:3004',out='references/refinement/'+(process.argv[2]||'before');await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const report={url:base,frames:[],errors:[]};
try{for(const [width,height] of [[1440,900],[390,844]]){
 const page=await browser.newPage({viewport:{width,height}});page.on('pageerror',e=>report.errors.push(e.message));
 await page.goto(base+'/?cinematic-debug=1');await page.waitForFunction(()=>document.querySelector('.cinematic-experience')?.dataset.mode==='world');await page.evaluate(()=>document.fonts.ready);await page.addStyleTag({content:'html{scroll-behavior:auto!important}'});
 for(const p of [0,.10,.19,.26,.30,.36,.43,.475,.49,.51,.58,.625,.65,.68,.73,.81,.90,1]){
  await page.evaluate(p=>scrollTo({top:(document.querySelector('.cinematic-experience').offsetHeight-innerHeight)*p,behavior:'instant'}),p);
  await page.waitForFunction(p=>{const m=JSON.parse(document.querySelector('.cinematic-experience').dataset.metrics||'{}');return Math.abs(m.progress-m.renderedProgress)<.00002&&Math.abs(m.progress-p)<.001},p);
  const name=`${width}-world-${Math.round(p*1000).toString().padStart(4,'0')}.png`;await page.screenshot({path:out+'/'+name});report.frames.push(name);
 }
 for(const [route,name] of [['/play','setup'],['/lobby','lobby'],['/how-to-play','rules'],['/live','live'],['/preview?scenario=power-12','power'],['/preview?scenario=snap-opponent','snap'],['/preview?scenario=ties','results'],['/missing-page','404']]){
  await page.goto(base+route);await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(250);const file=`${width}-${name}.png`;await page.screenshot({path:out+'/'+file,fullPage:true});report.frames.push(file);
  if(name==='setup'){await page.getByRole('button',{name:'Start game',exact:true}).click();await page.getByRole('button',{name:'Ready · hide my cards'}).waitFor();await page.screenshot({path:`${out}/${width}-match.png`,fullPage:true});await page.getByRole('button',{name:'Exit',exact:true}).click();await page.screenshot({path:`${out}/${width}-dialog.png`});}
 }
 await page.close();console.log('Audited',width);
}await writeFile(out+'/report.json',JSON.stringify(report,null,2));}finally{await browser.close();}
