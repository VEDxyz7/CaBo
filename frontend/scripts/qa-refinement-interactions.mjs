/** Visible-control regression checks for powers, snap transfers and tight layouts. */
import{chromium}from'playwright';import{mkdir,writeFile}from'node:fs/promises';
const base=process.env.CABO_QA_URL||'http://127.0.0.1:3005',out=process.env.CABO_QA_OUT||'references/refinement/after',report=[];
await mkdir(out,{recursive:true});const browser=await chromium.launch({channel:'chrome',headless:true});
async function capture(page,name){await page.screenshot({path:`${out}/${name}.png`,fullPage:true});const layout=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,canvas:document.querySelectorAll('canvas').length}));if(layout.overflow||layout.canvas)throw Error('Tabletop layout isolation failed');report.push({name,...layout});}
try{
 for(const width of[1440,390]){
  const page=await browser.newPage({viewport:{width,height:width===1440?900:844}});
  await page.goto(base+'/preview?scenario=power-12');await page.getByRole('button',{name:/Alex, slot 1: Hidden card/}).click();await page.getByRole('button',{name:/Maya, slot 2: Hidden card/}).click();await page.getByRole('button',{name:'Peek at selected pair'}).click();await capture(page,`${width}-power-confirm`);await page.getByRole('button',{name:'Confirm preview action'}).click();await capture(page,`${width}-power-private-pair`);await page.getByRole('button',{name:'Swap this pair'}).click();await capture(page,`${width}-power-swapped`);
  await page.goto(base+'/preview?scenario=snap-opponent');await page.getByRole('button',{name:/Maya, slot 1: Hidden card/}).click();await page.getByRole('button',{name:'Submit selected snap'}).click();await page.getByRole('button',{name:'Confirm preview action'}).click();await capture(page,`${width}-snap-pending`);await page.getByRole('button',{name:'Show prepared correct result'}).click();await capture(page,`${width}-snap-transfer`);await page.getByRole('button',{name:/Alex, slot 1: Hidden card/}).click();await page.getByRole('button',{name:'Transfer selected card'}).click();await page.getByRole('button',{name:'Confirm preview action'}).click();await capture(page,`${width}-snap-transferred`);
  if(!await page.getByRole('img',{name:/Maya, slot 1: Hidden card/}).count())throw Error('Blind transfer gained an unintended face');
  await page.goto(base+'/play');await page.getByRole('button',{name:/^2 bots/i}).click();await page.getByRole('button',{name:'Start game',exact:true}).click();await capture(page,`${width}-three-player-match`);
  await page.close();
 }
 const small=await browser.newPage({viewport:{width:320,height:740}});await small.goto(base+'/lobby');await small.getByRole('tab',{name:'Join a room'}).click();await small.getByLabel('Preview game ID').fill('123456789012');await small.getByRole('button',{name:'Join preview room'}).click();await capture(small,'320-long-room-id');
 await small.goto(base+'/play');await small.getByRole('button',{name:'Start game',exact:true}).click();await capture(small,'320-four-player-match');
 report.push({name:'320-card-target',width:await small.locator('.opponent-seat .playing-card').first().evaluate(el=>el.getBoundingClientRect().width)});await small.close();
 await writeFile(out+'/interactions-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}
