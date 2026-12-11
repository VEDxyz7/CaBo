import * as T from 'three';
import {SimplexNoise} from 'three/addons/math/SimplexNoise.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {foliageTexture,seeded,type Materials} from './materials';

const noise=new SimplexNoise({random:seeded(421)});
function fbm(x:number,z:number){return noise.noise(x,z)*.57+noise.noise(x*2.07+11,z*2.07)*.26+noise.noise(x*4.17,z*4.17-8)*.12+noise.noise(x*8.4,z*8.4)*.05;}
const smooth=(a:number,b:number,x:number)=>{const t=T.MathUtils.clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
/** Shared geography: the approach and the chamber window sample this same surface. */
export function groundHeight(x:number,z:number){
 const r=Math.hypot(x,z),plateau=smooth(9,22,r);
 const valley=-14-Math.min(r,300)*.035+fbm(x*.018,z*.018)*4;
 const backCenter=-220+noise.noise(x*.007,9)*35;
 const frontCenter=175+noise.noise(x*.009,3)*28;
 const back=Math.exp(-Math.pow((z-backCenter)/92,2))*(29+(1-Math.abs(fbm(x*.009,z*.005)))*45);
 const front=Math.exp(-Math.pow((z-frontCenter)/75,2))*(19+(1-Math.abs(fbm(x*.011+8,z*.006)))*35);
 const side=Math.exp(-Math.pow((Math.abs(x)-245)/105,2))*(22+fbm(x*.009,z*.009)*20);
 const erosion=(Math.abs(fbm(x*.043,z*.037))-.3)*11+fbm(x*.12,z*.11)*2.3;
 const geology=(back+front+side+erosion)*smooth(45,110,r);
 const nearDetail=fbm(x*.07,z*.07)*1.2*(1-smooth(45,110,r));
 return .08*(1-plateau)+(valley+geology+nearDetail)*plateau;
}
function surfaceHeight(x:number,z:number,mobile:boolean){
 const edge=smooth(48,60,Math.max(Math.abs(x),Math.abs(z)));
 if(!edge||Math.max(Math.abs(x),Math.abs(z))>60)return groundHeight(x,z);
 const step=mobile?10:5,x0=Math.floor(x/step)*step,z0=Math.floor(z/step)*step;
 const a=T.MathUtils.lerp(groundHeight(x0,z0),groundHeight(x0+step,z0),(x-x0)/step);
 const b=T.MathUtils.lerp(groundHeight(x0,z0+step),groundHeight(x0+step,z0+step),(x-x0)/step);
 return T.MathUtils.lerp(groundHeight(x,z),T.MathUtils.lerp(a,b,(z-z0)/step),edge);
}

function terrain(width:number,depth:number,sx:number,sz:number,zOffset:number,height:(x:number,z:number)=>number,m:T.Material){
 const geo=new T.PlaneGeometry(width,depth,sx,sz);geo.rotateX(-Math.PI/2);const p=geo.getAttribute('position');const colors=new Float32Array(p.count*3);const c=new T.Color();
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),z=p.getZ(i)+zOffset,y=height(x,z);p.setXYZ(i,x,y,z);
  const hue=.16+.015*noise.noise(x*.02,z*.02),light=.82+fbm(x*.09,z*.09)*.08;
  c.setHSL(hue,.065,light);c.toArray(colors,i*3);
 }
 geo.setAttribute('color',new T.BufferAttribute(colors,3));const uv=geo.getAttribute('uv');for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/5,p.getZ(i)/5);
 geo.computeVertexNormals();const mesh=new T.Mesh(geo,m);mesh.receiveShadow=true;return mesh;
}
function coniferPrototype(variant:number,mobile:boolean){
 const random=seeded(811+variant*117),barkParts:T.BufferGeometry[]=[],leaves:T.BufferGeometry[]=[];
 const object=new T.Object3D();const stem=new T.CylinderGeometry(.004,.028,1,5,3,true);stem.translate(0,.5,0);barkParts.push(stem);
 const tiers=mobile?7:10,sprays=variant===2?5:6;
 for(let tier=0;tier<tiers;tier++){
  const y=.2+tier/tiers*.75,reach=(1-y)*(.32+variant*.035);
  for(let b=0;b<sprays;b++){
   if(random()<.13)continue;
   const a=b/sprays*Math.PI*2+tier*2.1+random()*.45;
   const length=reach*(.7+random()*.5),end=new T.Vector3(Math.cos(a)*length,y-.04+random()*.05,Math.sin(a)*length),start=new T.Vector3(0,y,0);
   const branch=new T.CylinderGeometry(.002,.009,length,3,1,true);object.position.copy(start).lerp(end,.5);object.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),end.clone().sub(start).normalize());object.scale.set(1,1,1);object.updateMatrix();branch.applyMatrix4(object.matrix);barkParts.push(branch);
   // Two intersecting needle sprays run along each branch; their origin is the stem.
   for(let k=0;k<2;k++){
    const g=new T.PlaneGeometry(length*(1.2+random()*.2),length*1.45,1,1);g.translate(0,length*.56,0);
    object.position.set(Math.cos(a)*length*.17,y,Math.sin(a)*length*.17);
    object.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(Math.cos(a),-.15+random()*.3,Math.sin(a)).normalize());
    object.rotateY(k*Math.PI/2+(random()-.5)*.4);object.updateMatrix();g.applyMatrix4(object.matrix);leaves.push(g);
   }
  }
 }
 // Asymmetric upright leader avoids a hard conical cap.
 for(let i=0;i<3;i++){const g=new T.PlaneGeometry(.14,.28);g.translate(0,.94,0);g.rotateY(i/3*Math.PI);leaves.push(g);}
 const bark=mergeGeometries(barkParts),foliage=mergeGeometries(leaves);barkParts.forEach(x=>x.dispose());leaves.forEach(x=>x.dispose());
 if(!bark||!foliage)throw new Error('Tree geometry unavailable');return{bark,foliage};
}
export function buildLandscape(scene:T.Scene,m:Materials,mobile:boolean){
 const root=new T.Group();root.name='continuous-rock-and-conifer-landscape';scene.add(root);
 // Two welded LOD regions share the exact edge height; no coincident faces or cut strips.
 const outer=terrain(740,740,mobile?74:148,mobile?74:148,0,groundHeight,m.rock);
 const points=outer.geometry.getAttribute('position'),index=outer.geometry.index!,indices:number[]=[];
 for(let i=0;i<index.count;i+=3){const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2),x=(points.getX(a)+points.getX(b)+points.getX(c))/3,z=(points.getZ(a)+points.getZ(b)+points.getZ(c))/3;if(Math.abs(x)>=60||Math.abs(z)>=60)indices.push(a,b,c);}
 outer.geometry.setIndex(indices);root.add(outer,terrain(120,120,mobile?60:120,mobile?60:120,0,(x,z)=>surfaceHeight(x,z,mobile),m.rock));
 const bridge=new T.Group();bridge.name='tower-approach-bridge';root.add(bridge);
 function slab(p:[number,number,number],s:[number,number,number],mat:T.Material){const mesh=new T.Mesh(new T.BoxGeometry(...s),mat);mesh.position.set(...p);mesh.castShadow=true;mesh.receiveShadow=true;bridge.add(mesh);}
 slab([-17,-.5,5],[24,1,3],m.stone);
 for(const sign of [-1,1]){slab([-17,.35,5+sign*1.48],[24,.75,.22],m.trim);for(let i=0;i<14;i++)slab([-29+i*1.8,.8,5+sign*1.48],[.32,.14,.34],m.trim);}
 const shape=new T.Shape();shape.moveTo(-29,-10);shape.lineTo(-5,-10);shape.lineTo(-5,-.5);shape.lineTo(-29,-.5);shape.closePath();
 for(const x of [-26,-20,-14,-8]){const h=new T.Path();h.moveTo(x-2.1,-10);h.lineTo(x+2.1,-10);h.lineTo(x+2.1,-5.1);h.absarc(x,-5.1,2.1,0,Math.PI,false);h.closePath();shape.holes.push(h);}
 const arc=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:2.8,bevelEnabled:true,bevelSize:.035,bevelThickness:.035,bevelSegments:1,steps:1}),m.stone);arc.position.z=3.6;bridge.add(arc);
 // Merge the bridge's few dozen shared stone pieces.
 bridge.updateMatrixWorld(true);for(const mat of [m.stone,m.trim]){const parts:T.BufferGeometry[]=[];const remove:T.Mesh[]=[];bridge.traverse(o=>{if(o instanceof T.Mesh&&o.material===mat){parts.push(o.geometry.clone().applyMatrix4(o.matrixWorld));remove.push(o);}});const merged=mergeGeometries(parts.map(g=>g.index?g.toNonIndexed():g));if(merged){remove.forEach(o=>{bridge.remove(o);o.geometry.dispose();});bridge.add(new T.Mesh(merged,mat));}parts.forEach(g=>g.dispose());}
 const needle=new T.MeshStandardMaterial({map:foliageTexture(),alphaTest:.43,side:T.DoubleSide,roughness:.96,color:0xb4c0a5,alphaToCoverage:true});
 const barkMat=new T.MeshStandardMaterial({map:m.wood.map,color:0x39372c,roughness:1});
 const count=mobile?48:96,shadowCasters:T.Mesh[]=[],rig=new T.Object3D(),random=seeded(219),per=Math.ceil(count/3);
 for(let variant=0;variant<3;variant++){
  const prototype=coniferPrototype(variant,mobile),foliage=new T.InstancedMesh(prototype.foliage,needle,per),bark=new T.InstancedMesh(prototype.bark,barkMat,per);
  for(let i=0;i<per;i++){
   const a=random()*Math.PI*2,r=13+Math.pow(random(),.75)*64,x=Math.cos(a)*r,z=Math.sin(a)*r;
   const h=7+random()*11,spread=.65+random()*.55;
   rig.position.set(x,surfaceHeight(x,z,mobile)-.08,z);rig.rotation.set((random()-.5)*.035,random()*Math.PI*2,(random()-.5)*.035);rig.scale.set(h*spread,h,h*spread);rig.updateMatrix();foliage.setMatrixAt(i,rig.matrix);bark.setMatrixAt(i,rig.matrix);
   foliage.setColorAt(i,new T.Color().setHSL(.25+random()*.035,.12+random()*.07,.65+random()*.15));
  }
  foliage.name=`branched-fir-variant-${variant}`;foliage.receiveShadow=true;bark.receiveShadow=true;shadowCasters.push(foliage,bark);root.add(foliage,bark);
 }
 // Textured rounded boulders sit in the same terrain; no floating cliff primitives.
 const rockGeo=new T.IcosahedronGeometry(1,2),pos=rockGeo.getAttribute('position');const color=new Float32Array(pos.count*3);
 for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),n=1+noise.noise3d(x*2,y*2,z*2)*.15;pos.setXYZ(i,x*n,y*n,z*n);color.set([.75,.77,.7],i*3);}rockGeo.setAttribute('color',new T.BufferAttribute(color,3));rockGeo.computeVertexNormals();
 const rocks=new T.InstancedMesh(rockGeo,m.rock,mobile?25:65);for(let i=0;i<rocks.count;i++){const a=random()*Math.PI*2,r=7+random()*29,x=Math.cos(a)*r,z=Math.sin(a)*r;rig.position.set(x,surfaceHeight(x,z,mobile)-.5,z);rig.rotation.set(random(),random()*6,random());rig.scale.set(1+random()*2,.6+random()*1.4,1+random()*2);rig.updateMatrix();rocks.setMatrixAt(i,rig.matrix);}root.add(rocks);
 // Far forest: crossed, alpha-tested LODs on the same terrain, beyond the detailed branches.
 const farNeedle=new T.MeshStandardMaterial({map:foliageTexture(),alphaTest:.72,side:T.DoubleSide,roughness:1,color:0xc3cbc0,alphaToCoverage:true});
 const first=new T.PlaneGeometry(.65,1);first.translate(0,.5,0);const second=first.clone().rotateY(Math.PI/2);const farGeometry=mergeGeometries([first,second])!;first.dispose();second.dispose();
 const farTrees=new T.InstancedMesh(farGeometry,farNeedle,mobile?1800:5600);
 for(let i=0;i<farTrees.count;i++){
  let x=0,z=0;for(let attempt=0;attempt<12;attempt++){const a=random()*Math.PI*2,r=i<(mobile?180:580)?18+Math.sqrt(random())*69:75+Math.sqrt(random())*245;x=Math.cos(a)*r;z=Math.sin(a)*r;if(!(x<-5&&Math.abs(z-5)<3)&&noise.noise(x*.025,z*.025)>-.38)break;}
  const h=10+random()*18;rig.position.set(x,surfaceHeight(x,z,mobile)-.15,z);rig.rotation.set(0,random()*Math.PI*2,0);rig.scale.set(h*(.73+random()*.42),h,h*(.73+random()*.42));rig.updateMatrix();farTrees.setMatrixAt(i,rig.matrix);farTrees.setColorAt(i,new T.Color().setRGB(.74+random()*.15,.79+random()*.13,.74+random()*.14));
 }
 farTrees.name='dense-distant-forest-lod';root.add(farTrees);
 // Curved, tapered blades have real volume and receive the tower's cached shadow.
 const blades:T.BufferGeometry[]=[];
 for(let b=0;b<(mobile?4:7);b++){
  const height=.4+random()*.65,g=new T.PlaneGeometry(.018+random()*.02,height,1,3);g.translate(0,height/2,0);const p=g.getAttribute('position'),color=new Float32Array(p.count*3),bend=(random()-.5)*.5;
  for(let i=0;i<p.count;i++){const t=p.getY(i)/height;p.setX(i,p.getX(i)*(1-t*.94)+bend*t*t);p.setZ(i,.12*t*t);const c=new T.Color().setHSL(.19+random()*.025,.18,.16+t*.13);c.toArray(color,i*3);}g.setAttribute('color',new T.BufferAttribute(color,3));g.rotateY(random()*Math.PI*2);g.translate((random()-.5)*.22,0,(random()-.5)*.22);g.computeVertexNormals();blades.push(g);
 }
 const grassMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.98,side:T.DoubleSide});
 const grass=new T.InstancedMesh(mergeGeometries(blades)!,grassMaterial,mobile?480:1700);blades.forEach(g=>g.dispose());
 for(let i=0;i<grass.count;i++){let x=0,z=0;for(let attempt=0;attempt<10;attempt++){const a=random()*Math.PI*2,r=10+Math.sqrt(random())*72;x=Math.cos(a)*r;z=Math.sin(a)*r;if(!(x<-5&&Math.abs(z-5)<2.1)&&noise.noise(x*.19,z*.19)>-.3)break;}rig.position.set(x,surfaceHeight(x,z,mobile)-.06,z);rig.rotation.set(0,random()*Math.PI*2,0);const size=.65+random()*.8;rig.scale.set(size,size,size);rig.updateMatrix();grass.setMatrixAt(i,rig.matrix);}
 grass.name='curved-woodland-grass-blades';grass.receiveShadow=true;root.add(grass);
 // Low atmospheric ribbons occupy real valley positions, not full-screen overlays.
 const mistMaterial=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{ink:{value:new T.Color('#7f9694')},strength:{value:.12}},vertexShader:'varying vec2 mistUv;void main(){mistUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',fragmentShader:`
 varying vec2 mistUv;uniform vec3 ink;uniform float strength;
 float n(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(n(i),n(i+vec2(1,0)),f.x),mix(n(i+vec2(0,1)),n(i+1.0),f.x),f.y);}
 void main(){
  float edge=sin(mistUv.y*3.14159)*smoothstep(0.0,.12,mistUv.x)*(1.0-smoothstep(.88,1.0,mistUv.x));
  float wisps=.45+.4*noise2(mistUv*vec2(18.0,3.0))+.15*noise2(mistUv*vec2(42.0,7.0));
  gl_FragColor=vec4(ink,strength*edge*wisps);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`});
 for(const[z,y,w]of(mobile?[[135,5,300],[-150,7,340]]:[[100,1,250],[185,11,350],[-125,0,290],[-245,18,390]])){const mist=new T.Mesh(new T.PlaneGeometry(w,25),mistMaterial);mist.position.set(0,y,z);root.add(mist);}
 return{root,needle,farNeedle,barkMat,shadowCasters};
}
