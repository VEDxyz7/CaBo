/** Reference-only crops. Never import these small studies in the runtime. */
import sharp from 'sharp';
import { readdir, mkdir, writeFile, copyFile } from 'node:fs/promises';
import { resolve, basename } from 'node:path';

const source = resolve('references/cinematic');
const output = resolve(source, 'extracted');
await mkdir(output, { recursive: true });
// Measured frame boundaries, normalized to each source image. Row-specific
// columns retain the irregular panel layouts instead of assuming one grid.
const layouts = {
  '05.32.48': [[0, .342, .649, 1], [[0, 1/3, 2/3, 1]]],
  '05.32.58': [[0, .28, .523, .731, 1], [[0,.319,.681,1],[0,.299,.648,1],[0,.351,.699,1],[0,.306,.689,1]]],
  '05.33.07': [[0, 1/3, 2/3, 1], [[0,.25,.5,.75,1]]],
  '05.33.52': [[0,.377,.662,1], [[0,.25,.5,.75,1]]],
  '05.34.02': [[0,1/3,2/3,1], [[0,.292,.563,.778,1],[0,.418,.625,1],[0,.278,.486,.748,1]]],
  '05.34.09': [[0,.35,.664,1], [[0,.268,.535,.754,1],[0,.217,.526,.754,1],[0,.268,.526,.754,1]]],
  '05.34.17': [[0,.286,.543,.751,1], [[0,.25,.5,.75,1],[0,.25,.5,.75,1],[0,.25,.5,.75,1],[0,.22,.485,.755,1]]],
  '05.34.24': [[0,.384,.674,1], [[0,1/3,2/3,1],[0,.2,.479,.77,1],[0,.34,.664,1]]],
  '05.34.32': [[0,.374,.677,1], [[0,1/3,2/3,1],[0,.317,.662,1],[0,1/3,2/3,1]]],
  '05.34.38': [[0,.504,1], [[0,1/3,2/3,1],[0,.232,.47,.741,1]]],
  '05.34.47': [[0,.5,1], [[0,1/3,2/3,1]]],
  '05.34.54': [[0,.499,1], [[0,.334,.665,1],[0,.254,.49,.746,1]]],
};
const manifest = [];
for (const file of (await readdir(source)).filter(f => f.endsWith('.jpeg')).sort()) {
  const stamp = file.match(/at (\d{2}\.\d{2}\.\d{2})/)?.[1];
  const [rows, columns] = layouts[stamp];
  const input = resolve(source,file);
  const {width,height} = await sharp(input).metadata();
  const frames = [];
  for (let row=0;row<rows.length-1;row++) {
    const xs = columns[row] ?? columns[0];
    for(let col=0;col<xs.length-1;col++) {
      // The annotated storyboards place text at the top. Select only the
      // uncontaminated artwork beneath it. All other gutters lose 8px.
      const caption = ['05.34.38','05.34.47','05.34.54'].includes(stamp) ? 125 : 8;
      const left = Math.ceil(xs[col]*width)+8;
      const top = Math.ceil(rows[row]*height)+caption;
      const right = Math.floor(xs[col+1]*width)-8;
      const bottom = Math.floor(rows[row+1]*height)-8;
      const box = {left,top,width:right-left,height:bottom-top};
      const name = `${stamp}-r${row+1}-c${col+1}.webp`;
      await sharp(input).extract(box).webp({quality:90}).toFile(resolve(output,name));
      frames.push({file:name,box,purpose:stamp>='05.34.38'?'architecture-and-narrative':'material-light-and-prop',runtime:false,assessment:'Composition study only: crop too small or perspective-lit for a hero/PBR map. Rebuild as 3D or generate a single texture.'});
    }
  }
  manifest.push({source:basename(input),width,height,frames});
}
await writeFile(resolve(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
const studies={
  architecture:['05.34.38-r1-c1','05.34.38-r1-c2','05.34.47-r1-c1','05.34.47-r1-c2','05.34.54-r1-c1','05.34.54-r1-c2','05.34.24-r1-c2'],
  cards:['05.32.48-r1-c1','05.33.07-r2-c2','05.34.47-r1-c3','05.34.54-r1-c3'],
  materials:['05.32.48-r1-c3','05.32.48-r3-c3','05.33.52-r2-c1','05.34.09-r2-c4','05.34.24-r2-c1'],
  props:['05.32.58-r2-c2','05.33.07-r1-c4','05.34.17-r3-c3','05.34.54-r2-c2'],
  landscape:['05.32.58-r4-c3','05.33.52-r3-c4','05.34.17-r2-c3'],
  choreography:['05.34.09-r3-c3','05.34.32-r2-c1','05.34.54-r2-c1','05.34.54-r2-c3','05.34.54-r2-c4','05.34.47-r2-c1','05.34.47-r2-c2'],
};
for(const [category,files] of Object.entries(studies)) {
  const dir=resolve(source,'studies',category);await mkdir(dir,{recursive:true});
  for(const file of files)await copyFile(resolve(output,file+'.webp'),resolve(dir,file+'.webp'));
}
await writeFile(resolve(source,'studies','README.md'),'# Individual reference studies\n\nSix artistic-purpose folders select 30 individual frames from the 123 extracted studies. Exact original pixel bounds and quality rejection decisions are in ../extracted/manifest.json. Every crop is reference-only, never a runtime background or PBR map. Architecture and choreography prioritize the final two collages. No originals were altered.\n');
console.log(`Inspected ${manifest.length} collages; extracted ${manifest.flatMap(x=>x.frames).length} individual reference studies. No runtime collage assets.`);
