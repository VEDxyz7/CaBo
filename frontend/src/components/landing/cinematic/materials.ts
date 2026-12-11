import * as T from 'three';

export function seeded(seed = 4217) { return () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; }; }
export function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void, color = true) {
  const canvas=document.createElement('canvas'); canvas.width=width; canvas.height=height;
  const ctx=canvas.getContext('2d'); if(!ctx) throw new Error('Canvas textures unavailable');
  draw(ctx); const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=color?T.SRGBColorSpace:T.NoColorSpace; texture.anisotropy=4;
  return texture;
}
function grain(kind: 'stone'|'wood'|'felt', data=false) {
  const random=seeded(kind==='stone'?63:47);
  return canvasTexture(512,512,ctx=>{
    const pixels=ctx.createImageData(512,512);
    for(let y=0;y<512;y++) for(let x=0;x<512;x++) {
      const n=random(); const i=(y*512+x)*4;
      const vein=kind==='wood'?Math.sin(x*.16+Math.sin(y*.015)*2)*12+Math.sin(x*.81)*4:0;
      const joint=kind==='stone'&&(y%86<2 || (x+(Math.floor(y/86)%2)*128)%256<2);
      const value=(joint?42:kind==='stone'?151:kind==='wood'?90:95)+vein+(n-.5)*(kind==='felt'?28:24);
      const rgb=data?[value,value,value]:kind==='stone'?[value*.91,value*.9,value*.8]:kind==='wood'?[value*.66,value*.41,value*.26]:[value*.16,value*.42,value*.31];
      for(let c=0;c<3;c++)pixels.data[i+c]=rgb[c];pixels.data[i+3]=255;
    }
    ctx.putImageData(pixels,0,0);
  },!data);
}
export function makeMaterials() {
  const stoneMap=grain('stone');stoneMap.wrapS=stoneMap.wrapT=T.RepeatWrapping;
  const stoneBump=grain('stone',true);stoneBump.wrapS=stoneBump.wrapT=T.RepeatWrapping;
  const woodMap=grain('wood');woodMap.wrapS=woodMap.wrapT=T.RepeatWrapping;woodMap.repeat.set(2,1);
  const feltMap=grain('felt');feltMap.wrapS=feltMap.wrapT=T.RepeatWrapping;feltMap.repeat.set(3,3);
  const slateMap=canvasTexture(512,512,ctx=>{
    const random=seeded(81);ctx.fillStyle='#152623';ctx.fillRect(0,0,512,512);
    for(let row=0;row<16;row++)for(let col=-1;col<9;col++) {
      const x=col*64+(row%2)*32,y=row*32,n=34+random()*12;
      ctx.fillStyle=`rgb(${n*.73},${n},${n*.94})`;ctx.fillRect(x+1,y+1,62,30);
      ctx.fillStyle='rgba(159,174,156,.18)';ctx.fillRect(x+1,y+29,62,1);
    }
  });slateMap.wrapS=slateMap.wrapT=T.RepeatWrapping;
  const slateBump=slateMap.clone();slateBump.colorSpace=T.NoColorSpace;
  const metalRough=canvasTexture(256,256,ctx=>{const random=seeded(312);const data=ctx.createImageData(256,256);for(let i=0;i<data.data.length;i+=4){const n=205+random()*34;data.data[i]=data.data[i+1]=data.data[i+2]=n;data.data[i+3]=255;}ctx.putImageData(data,0,0);},false);
  const pages=canvasTexture(128,256,ctx=>{ctx.fillStyle='#c7b899';ctx.fillRect(0,0,128,256);const random=seeded(33);for(let i=0;i<256;i++){ctx.fillStyle=`rgba(86,67,35,${random()*.24})`;ctx.fillRect(0,i,128,1);}});
  const leather=grain('wood',true);leather.repeat.set(.5,3);leather.wrapS=leather.wrapT=T.RepeatWrapping;
  const linen=canvasTexture(128,256,ctx=>{ctx.fillStyle='#d9c9a7';ctx.fillRect(0,0,128,256);ctx.strokeStyle='#66553518';ctx.lineWidth=.5;for(let y=0;y<256;y+=3){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(128,y);ctx.stroke();}for(let x=0;x<128;x+=3){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,256);ctx.stroke();}});
  return {
    stone:new T.MeshStandardMaterial({map:stoneMap,bumpMap:stoneBump,bumpScale:.065,roughness:.94,color:0xc1c9bd}),
    trim:new T.MeshStandardMaterial({map:stoneMap,bumpMap:stoneBump,bumpScale:.035,color:0xd9d5be,roughness:.88}),
    darkStone:new T.MeshStandardMaterial({map:stoneMap,color:0x929d8e,roughness:.94}),
    rock:new T.MeshStandardMaterial({map:stoneMap,color:0xc8c9b8,roughness:1,vertexColors:true,bumpMap:stoneBump,bumpScale:.08}),
    slate:new T.MeshStandardMaterial({map:slateMap,bumpMap:slateBump,bumpScale:.025,color:0xb7c0b4,roughness:.85,metalness:.07}),
    brass:new T.MeshStandardMaterial({color:0xb29a6b,roughness:.56,roughnessMap:metalRough,metalness:1}),
    wood:new T.MeshStandardMaterial({map:woodMap,color:0xaba392,roughness:.58,envMapIntensity:.18}),
    felt:new T.MeshStandardMaterial({map:feltMap,roughness:1,color:0xa6baa0,bumpMap:feltMap,bumpScale:.0015}),
    ivory:new T.MeshStandardMaterial({color:0xe8d9bc,roughness:.61}),
    green:new T.MeshStandardMaterial({color:0x173b2b,roughness:.79,bumpMap:leather,bumpScale:.003}),
    book:new T.MeshStandardMaterial({color:0x382b20,roughness:.7,map:woodMap}),
    pages:new T.MeshStandardMaterial({map:pages,roughness:1,color:0xa49e8f}),
    amber:new T.MeshStandardMaterial({color:0x9a4d18,emissive:0xffa348,emissiveIntensity:1.2,roughness:.9}),
    linen:new T.MeshStandardMaterial({map:linen,color:0xe3d8bb,roughness:.98,emissive:0xa9692b,emissiveIntensity:.24,side:T.DoubleSide}),
    sand:new T.MeshStandardMaterial({color:0xd7bf83,roughness:.98,bumpMap:metalRough,bumpScale:.0008}),
    glass:new T.MeshPhysicalMaterial({color:0xf5eee1,transmission:.96,thickness:.012,ior:1.46,roughness:.045,metalness:0,side:T.DoubleSide,transparent:false,envMapIntensity:.8}),
  };
}
export type Materials = ReturnType<typeof makeMaterials>;

/** World-space rock projection keeps steep cliffs and rotated boulders in scale. */
export function projectRockMaterial(material:T.MeshStandardMaterial){
  const soil={value:material.map};
  material.onBeforeCompile=shader=>{
    shader.uniforms.caboSoilMap=soil;
    const declarations='varying vec3 vCaboRockPosition; varying vec3 vCaboRockNormal;';
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>\n${declarations}`).replace('#include <begin_vertex>',`#include <begin_vertex>
      vec4 caboRockPosition=vec4(transformed,1.0);
      #ifdef USE_INSTANCING
      caboRockPosition=instanceMatrix*caboRockPosition;
      #endif
      vCaboRockPosition=(modelMatrix*caboRockPosition).xyz;
      vCaboRockNormal=inverseTransformDirection(transformedNormal,viewMatrix);`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>\n${declarations}\nuniform sampler2D caboSoilMap;`).replace('#include <map_fragment>',`
      vec3 caboRockN=normalize(vCaboRockNormal);
      vec3 caboRockWeights=pow(abs(caboRockN),vec3(4.0));
      caboRockWeights/=max(dot(caboRockWeights,vec3(1.0)),.0001);
      vec3 caboRockUV=vCaboRockPosition/5.0;
      #ifdef USE_MAP
      vec4 caboRockColor=texture2D(map,caboRockUV.zy)*caboRockWeights.x
        +texture2D(map,caboRockUV.xz)*caboRockWeights.y
        +texture2D(map,caboRockUV.xy)*caboRockWeights.z;
      float caboSoilWeight=smoothstep(.52,.91,caboRockN.y)*(1.0-smoothstep(38.0,76.0,vCaboRockPosition.y))*.92;
      diffuseColor*=mix(caboRockColor,texture2D(caboSoilMap,vCaboRockPosition.xz*.55),caboSoilWeight);
      #endif`).replace('#include <normal_fragment_maps>',`
      #ifdef USE_NORMALMAP_TANGENTSPACE
      vec3 caboNX=texture2D(normalMap,caboRockUV.zy).xyz*2.0-1.0;
      vec3 caboNY=texture2D(normalMap,caboRockUV.xz).xyz*2.0-1.0;
      vec3 caboNZ=texture2D(normalMap,caboRockUV.xy).xyz*2.0-1.0;
      caboNX.xy*=normalScale; caboNY.xy*=normalScale; caboNZ.xy*=normalScale;
      caboNX=vec3(caboNX.xy+caboRockN.zy,abs(caboNX.z)*caboRockN.x).zyx;
      caboNY=vec3(caboNY.xy+caboRockN.xz,abs(caboNY.z)*caboRockN.y).xzy;
      caboNZ=vec3(caboNZ.xy+caboRockN.xy,abs(caboNZ.z)*caboRockN.z);
      normal=normalize(mat3(viewMatrix)*normalize(caboNX*caboRockWeights.x+caboNY*caboRockWeights.y+caboNZ*caboRockWeights.z));
      #endif`);
  };
  material.customProgramCacheKey=()=>'cabo-world-rock-triplanar-soil-v3';
  return{soil};
}

function border(ctx: CanvasRenderingContext2D, w:number,h:number) {
  ctx.strokeStyle='#bc9a59';ctx.lineWidth=2;ctx.beginPath();ctx.roundRect(19,19,w-38,h-38,18);ctx.stroke();
  ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(28,28,w-56,h-56,13);ctx.stroke();
  for(const [x,y] of [[43,43],[w-43,43],[43,h-43],[w-43,h-43]]) {
    ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.stroke();
  }
}
export function cardBackTexture(image?: HTMLImageElement) {
  return canvasTexture(512,768,ctx=>{
    ctx.fillStyle='#11362b';ctx.fillRect(0,0,512,768);
    if(image)ctx.drawImage(image,0,0,512,768);
    border(ctx,512,768);
    ctx.strokeStyle='#c2a56c';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(256,270);ctx.lineTo(343,384);ctx.lineTo(256,498);ctx.lineTo(169,384);ctx.closePath();ctx.stroke();
    ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(256,384,130,187,0,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle='#d2b57c';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='102px Georgia';ctx.fillText('C',256,389);
    ctx.font='17px Georgia';ctx.fillText('C A B O',256,607);
  });
}
export function faceTexture(rank: string,suit: string) {
  return canvasTexture(512,768,ctx=>{
    ctx.fillStyle='#f0e5cc';ctx.fillRect(0,0,512,768);
    const r=seeded(104);ctx.fillStyle='rgba(121,96,53,.035)';for(let i=0;i<9000;i++)ctx.fillRect(r()*512,r()*768,1,1);
    ctx.strokeStyle='#c6b48c';ctx.lineWidth=1.2;ctx.beginPath();ctx.roundRect(29,29,454,710,15);ctx.stroke();
    ctx.fillStyle=suit==='♥'||suit==='♦'?'#8a3028':'#153b30';
    for(let corner=0;corner<2;corner++) {
      ctx.save();if(corner){ctx.translate(512,768);ctx.rotate(Math.PI);}
      ctx.font='62px Georgia';ctx.textAlign='center';ctx.fillText(rank,65,98);ctx.font='47px Georgia';ctx.fillText(suit,65,151);ctx.restore();
    }
    ctx.textAlign='center';ctx.textBaseline='middle';
    if(rank==='K'){ctx.font='195px Georgia';ctx.fillText(suit,256,395);}
    if(rank==='3'){ctx.font='88px Georgia';for(const y of [230,384,538])ctx.fillText(suit,256,y);}
    if(rank==='9'){ctx.font='67px Georgia';for(const x of [165,350])for(const y of [220,330,440,550])ctx.fillText(suit,x,y);ctx.fillText(suit,256,385);}
    if(rank==='7') {
      ctx.font='67px Georgia';
      for(const [x,y] of [[165,220],[350,220],[165,370],[350,370],[165,535],[350,535]])ctx.fillText(suit,x,y);
      ctx.font='65px Georgia';ctx.fillText(suit,256,290);
    }
    ctx.font='18px Georgia';ctx.fillText('C A B O',256,660);
  });
}
export function foliageTexture() {
  return canvasTexture(128,256,ctx=>{
    const r=seeded(49);ctx.clearRect(0,0,128,256);
    ctx.strokeStyle='#718579';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(64,252);ctx.lineTo(64,12);ctx.stroke();
    for(let y=18;y<245;y+=5)for(const sign of [-1,1]) {
      const reach=(y/255)*55*(.65+r()*.35);
      ctx.strokeStyle=`rgb(${43+r()*30},${70+r()*35},${51+r()*22})`;ctx.lineWidth=1.4;
      ctx.beginPath();ctx.moveTo(64,y+22);ctx.lineTo(64+sign*reach,y-10);ctx.stroke();
      for(let k=0;k<7;k++) {const x=64+sign*reach*k/7;const yy=y+22-32*k/7;ctx.beginPath();ctx.moveTo(x,yy);ctx.lineTo(x+sign*(8+r()*8),yy-15-r()*9);ctx.stroke();}
    }
  });
}
