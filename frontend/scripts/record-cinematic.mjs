/** A QA recording of native scroll, never imported by the website. */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir,writeFile } from 'node:fs/promises';
import { once } from 'node:events';
const folder=process.env.CABO_QA_OUT||'references/cinematic/qa';
const out=folder+'/journey-forward-reverse.mp4';
await mkdir(folder,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const encoder=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','pipe:0','-an','-c:v','libx264','-preset','veryfast','-crf','21','-pix_fmt','yuv420p','-movflags','+faststart',out],{stdio:['pipe','ignore','inherit']});
let frames=0,encodedFrames=0,firstTimestamp=null,lastBuffer=null,queue=Promise.resolve();
const done=new Promise((resolve,reject)=>{encoder.on('close',code=>code===0?resolve():reject(new Error(`ffmpeg exit ${code}`)));encoder.on('error',reject);});
try {
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 await page.goto((process.env.CABO_QA_URL||'http://127.0.0.1:3005')+'/?cinematic-debug=1');
 await page.waitForFunction(()=>document.querySelector('.cinematic-experience')?.dataset.mode==='world');
 await page.waitForTimeout(500);
 const cdp=await page.context().newCDPSession(page);
 cdp.on('Page.screencastFrame',event=>{
  const timestamp=event.metadata.timestamp??Date.now()/1000;firstTimestamp??=timestamp;
  const target=Math.max(1,Math.round((timestamp-firstTimestamp)*30)),buffer=Buffer.from(event.data,'base64');frames++;
  queue=queue.then(async()=>{while(encodedFrames<target&&!encoder.stdin.destroyed){if(!encoder.stdin.write(lastBuffer??buffer))await once(encoder.stdin,'drain');encodedFrames++;}lastBuffer=buffer;});
  cdp.send('Page.screencastFrameAck',{sessionId:event.sessionId}).catch(()=>{});
 });
 await cdp.send('Page.startScreencast',{format:'jpeg',quality:86,maxWidth:1440,maxHeight:900,everyNthFrame:2});
 await page.evaluate(async()=>{
  const max=document.querySelector('.cinematic-experience').offsetHeight-innerHeight;
  const scrub=(from,to,duration)=>new Promise(resolve=>{const start=performance.now();function next(now){const t=Math.min(1,(now-start)/duration);scrollTo({top:max*(from+(to-from)*t),behavior:'instant'});if(t<1)requestAnimationFrame(next);else resolve();}requestAnimationFrame(next);});
  await new Promise(resolve=>setTimeout(resolve,700));await scrub(0,1,18000);await new Promise(resolve=>setTimeout(resolve,1200));await scrub(1,0,14000);await new Promise(resolve=>setTimeout(resolve,700));
 });
 await cdp.send('Page.stopScreencast');await queue;encoder.stdin.end();await done;
 await writeFile(folder+'/recording.json',JSON.stringify({frames,encodedFrames,durationSeconds:encodedFrames/30,method:'Live Chrome screencast; source timestamps retained by repeating held frames, no synthesized in-between views.'},null,2));
 console.log(`Recorded ${frames} live WebGL frames to ${out}`);
} finally {await browser.close();if(!encoder.stdin.destroyed)encoder.stdin.end();}
