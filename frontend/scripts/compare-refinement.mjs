/** Side-by-side evidence only; these contact sheets are never runtime assets. */
import sharp from'sharp';import{mkdir}from'node:fs/promises';
const root='references/refinement';await mkdir(root+'/comparisons',{recursive:true});
const groups={world:[['Tower','references/cinematic/qa/1440x900-000.png',root+'/after/1440-world-0000.png'],['Chamber','references/cinematic/qa/1440x900-035.png',root+'/after/1440-world-0350.png'],['Deal','references/cinematic/qa/1440x900-050.png',root+'/after/1440-world-0510.png'],['Final table','references/cinematic/qa/1440x900-100.png',root+'/after/1440-world-1000.png']],application:[['Practice setup',root+'/before/1440-setup.png',root+'/after/1440-setup.png'],['Table',root+'/before/1440-match.png',root+'/after/1440-match.png'],['Rules',root+'/before/1440-rules.png',root+'/after/1440-rules.png']]};
for(const[group,rows]of Object.entries(groups)){
 const h=group==='world'?450:620,composite=[];
 for(let i=0;i<rows.length;i++){
  const[label,before,after]=rows[i],y=i*(h+38);
  for(const[file,left]of[[before,0],[after,720]])composite.push({input:await sharp(file).resize(720,h,{fit:'contain',background:'#0a100d'}).png().toBuffer(),left,top:y+38});
  const svg=`<svg width="1440" height="38"><rect width="1440" height="38" fill="#19221b"/><g fill="#eee5d0" font-family="sans-serif" font-size="16"><text x="16" y="25">Before · ${label}</text><text x="736" y="25">After · ${label}</text></g></svg>`;composite.push({input:Buffer.from(svg),left:0,top:y});
 }
 await sharp({create:{width:1440,height:rows.length*(h+38),channels:3,background:'#0a100d'}}).composite(composite).webp({quality:92}).toFile(`${root}/comparisons/${group}-before-after.webp`);
}
