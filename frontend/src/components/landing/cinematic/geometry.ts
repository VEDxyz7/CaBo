import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cardBackTexture, faceTexture, seeded, type Materials } from './materials';
import { addLibraryProps } from './props';

type V = readonly [number,number,number];
function mesh(parent:T.Object3D,geometry:T.BufferGeometry,material:T.Material,p:V=[0,0,0],rotation:V=[0,0,0]) {
  const obj=new T.Mesh(geometry,material);obj.position.set(...p);obj.rotation.set(...rotation);obj.castShadow=true;obj.receiveShadow=true;parent.add(obj);return obj;
}
function box(parent:T.Object3D,m:T.Material,p:V,size:V,bevel=.02) {
  return mesh(parent,bevel?new RoundedBoxGeometry(...size,1,bevel):new T.BoxGeometry(...size),m,p);
}
function cylinder(parent:T.Object3D,m:T.Material,p:V,top:number,bottom:number,height:number,n=24) {return mesh(parent,new T.CylinderGeometry(top,bottom,height,n),m,p);}
function ring(parent:T.Object3D,m:T.Material,p:V,radius:number,tube:number) {return mesh(parent,new T.TorusGeometry(radius,tube,8,80),m,p,[-Math.PI/2,0,0]);}
function arch(w:number,h:number,offsetY=0) {
  const s=new T.Shape();s.moveTo(-w/2,offsetY);s.lineTo(w/2,offsetY);s.lineTo(w/2,offsetY+h-w/2);
  s.absarc(0,offsetY+h-w/2,w/2,0,Math.PI,false);s.closePath();return s;
}
function archFrame(parent:T.Object3D,m:Materials,x:number,y:number,z:number,w:number,h:number,thick=.28) {
  for(const sign of [-1,1])box(parent,m.trim,[x+sign*(w/2+thick/2),y+(h-w/2)/2,z],[thick,h-w/2,.6],.03);
  const n=17,r=w/2+thick/2,cy=y+h-w/2;
  for(let i=0;i<n;i++) {const a=(i+.5)/n*Math.PI;
    const stone=box(parent,m.trim,[x+Math.cos(a)*r,cy+Math.sin(a)*r,z],[thick,r*Math.PI/n*.91,.65],.025);stone.rotation.z=a-Math.PI/2;
  }
  box(parent,m.trim,[x,y-.12,z],[w+thick*3,.26,.88],.03);
}
function windowBay(parent:T.Object3D,m:Materials,x:number,y:number,z:number,w:number,h:number) {
  mesh(parent,new T.ShapeGeometry(arch(w,h)),m.amber,[x,y,z]);archFrame(parent,m,x,y,z+.07,w,h,.17);
  box(parent,m.wood,[x,y+h*.43,z+.1],[.07,h*.86,.08],0);
  for(const yy of [.27,.54])box(parent,m.wood,[x,y+h*yy,z+.12],[w,.06,.08],0);
}

/** Merge architectural parts by material; preserve trees and moving props. */
function bake(root:T.Group,stoneMaterials:T.Material[]=[]) {
  root.updateMatrixWorld(true);
  const batches=new Map<string,{material:T.Material;shadow:boolean;parts:T.BufferGeometry[]}>(); const old=new Set<T.BufferGeometry>();
  root.traverse(obj=>{if(obj instanceof T.Mesh && !Array.isArray(obj.material)) {
    const geometry=obj.geometry.clone().applyMatrix4(obj.matrixWorld);
    if(stoneMaterials.includes(obj.material)) {
      const pos=geometry.getAttribute('position'),normal=geometry.getAttribute('normal'),uv=geometry.getAttribute('uv');
      for(let i=0;i<pos.count;i++) {
        const nx=Math.abs(normal.getX(i)),ny=Math.abs(normal.getY(i)),nz=Math.abs(normal.getZ(i));
        uv.setXY(i,(nx>nz?pos.getZ(i):pos.getX(i))/3.2,(ny>Math.max(nx,nz)?pos.getZ(i):pos.getY(i))/3.2);
      }
    }
    // RoundedBox and extruded shapes can have differing vertex attributes.
    geometry.deleteAttribute('uv1');geometry.deleteAttribute('tangent');
    const nonindexed=geometry.index?geometry.toNonIndexed():geometry;
    const shadow=obj.castShadow&&!obj.material.userData.noShadow,key=obj.material.uuid+String(shadow);
    const batch=batches.get(key)??{material:obj.material,shadow,parts:[] as T.BufferGeometry[]};batch.parts.push(nonindexed);batches.set(key,batch);old.add(obj.geometry);
  }});
  root.clear();
  for(const {material,shadow,parts} of batches.values()) {const merged=mergeGeometries(parts,false);if(merged){const combined=mesh(root,merged,material);combined.castShadow=shadow;}parts.forEach(p=>p.dispose());}
  old.forEach(g=>g.dispose());
}

export function buildArchitecture(scene:T.Scene,m:Materials,mobile=false) {
  const building=new T.Group();building.name='one-tower-and-chamber';scene.add(building);
  // A real hole through the same facade. It remains open in both directions.
  const facade=new T.Shape();facade.moveTo(-6,0);facade.lineTo(6,0);facade.lineTo(6,28);facade.lineTo(-6,28);facade.closePath();
  const hole=arch(3,5,19.4);facade.holes.push(new T.Path(hole.getPoints(32)));
  mesh(building,new T.ExtrudeGeometry(facade,{depth:.8,bevelEnabled:false}),m.stone,[0,0,5.7]);
  box(building,m.stone,[0,14,-6.1],[12,28,.9]);
  for(const sign of [-1,1]) {
    box(building,m.stone,[sign*5.65,14,-.2],[.85,28,12.5]);
    for(const z of [-4,2.5]) {
      box(building,m.darkStone,[sign*6.1,10,z],[1.25,20,1.5],.04);
      box(building,m.trim,[sign*6.1,20,z],[1.5,.35,1.8]);
    }
  }
  for(const y of [2,7,12,17.7,26.2,28]) {
    box(building,m.trim,[0,y,6.45],[12.6,.25,.7]);
    for(const sign of [-1,1])box(building,m.trim,[sign*6,y,-.1],[.6,.25,13.2]);
  }
  archFrame(building,m,0,19.4,6.65,3,5,.4);
  // Window shutters open to either side of the actual passage.
  for(const sign of [-1,1]) {
    const shutter=box(building,m.wood,[sign*2.0,21.1,6.8],[.8,3.2,.12]);shutter.rotation.y=sign*.35;
    for(const y of [6.4,12.5,20.2])windowBay(building,m,sign*3.8,y,6.57,1.25,2.8);
  }
  // Corner turrets, corbels and slate spires give a legible architectural silhouette.
  for(const x of [-5.5,5.5])for(const z of [-5.6,5.6]) {
    cylinder(building,m.stone,[x,15,z],.9,1.25,30,12);
    for(const y of [3,17.8,27.4,29.5])cylinder(building,m.trim,[x,y,z],1.15,1.18,.3,12);
    mesh(building,new T.ConeGeometry(1.6,5.4,32),m.slate,[x,32.2,z]);
    cylinder(building,m.brass,[x,35.1,z],.045,.07,.6,8);
  }
  mesh(building,new T.ConeGeometry(7.1,8,4),m.slate,[0,32,-.2],[0,Math.PI/4,0]);
  cylinder(building,m.brass,[0,36.2,-.2],.055,.09,1.3,8);
  for(let i=0;i<12;i++) {
    const x=-5.5+i;
    box(building,m.trim,[x,28.5,6.45],[.6,1,.75]);
    box(building,m.darkStone,[x,27.5,6.2],[.35,.7,.6]);
  }
  // Layered cornice, dentils and roof ribs catch restrained grazing light.
  for(const y of [26.6,26.8,27.05]) {
    box(building,m.trim,[0,y,6.65],[12.6,.1,.5],.01);
    for(const sign of [-1,1])box(building,m.trim,[sign*6.2,y,0],[.5,.1,12.7],.01);
  }
  for(const x of [-3.8,3.8]) {
    const dormer=new T.Group();dormer.position.set(x*.65,28.3,3.2);building.add(dormer);
    box(dormer,m.stone,[0,.7,0],[1.1,1.7,.9],.04);windowBay(dormer,m,0,.2,.5,.5,1.15);
    mesh(dormer,new T.ConeGeometry(.93,1.5,4),m.slate,[0,2.15,0],[0,Math.PI/4,0]);
  }
  // Interior is built at its real upper-storey height inside the exterior shell.
  box(building,m.wood,[0,17.85,-.2],[11.4,.3,11.6]).castShadow=false;
  box(building,m.darkStone,[0,27.2,-.2],[11.4,.35,11.6]);
  for(let i=0;i<12;i++)box(building,m.wood,[-5.1+i*.9,18.02,-.2],[.88,.06,11.6],.006).castShadow=false;
  for(const sign of [-1,1]) {
    box(building,m.wood,[sign*5.13,18.8,-.3],[.22,1.5,11]);
    for(const z of [-4.7,3.4]) {
      cylinder(building,m.trim,[sign*5.05,22.1,z],.21,.3,8);
      for(const y of [18.15,19.1,25.8])cylinder(building,m.brass,[sign*5.05,y,z],.34,.34,.12);
    }
    // Deep velvet curtains attached to the entrance's two sides.
    for(let i=0;i<8;i++) {
      const curtain=cylinder(building,m.green,[sign*(2.05+i*.1),22.1,5.5],.105,.13,6.2,8);curtain.scale.z=.65;
    }
    // Sconces correspond to actual warm point lights below.
    for(const z of [-4,2.7]) {
      box(building,m.brass,[sign*4.8,22,z],[.1,.7,.3]);
      cylinder(building,m.linen,[sign*4.65,22.5,z],.14,.2,.5,32);
      ring(building,m.brass,[sign*4.65,22.25,z],.2,.008);
      ring(building,m.brass,[sign*4.65,22.75,z],.14,.006);
      cylinder(building,m.brass,[sign*4.65,22.04,z],.025,.035,.36,12);
      cylinder(building,m.brass,[sign*4.65,21.84,z],.13,.15,.06,24);
    }
  }
  // Back-wall paired arches and a recessed door.
  for(const x of [-2.7,2.7])archFrame(building,m,x,18.3,-5.5,2.2,6.2,.24);
  box(building,m.wood,[0,20.1,-5.52],[1.7,4.1,.18]);archFrame(building,m,0,18.05,-5.35,1.8,4.5,.24);
  for(const x of [-.7,.7])box(building,m.brass,[x,20,-5.38],[.02,3.5,.08],0);
  // One original circular table, physically grounded on a carved pedestal.
  cylinder(building,m.wood,[0,18.48,-1.4],.53,.8,.95,32);
  cylinder(building,m.brass,[0,18.14,-1.4],.9,.94,.08,48);
  cylinder(building,m.wood,[0,18.93,-1.4],2.48,2.32,.24,96);
  cylinder(building,m.felt,[0,19.065,-1.4],2.28,2.28,.045,96);
  ring(building,m.brass,[0,19.09,-1.4],2.35,.025);ring(building,m.brass,[0,18.9,-1.4],2.46,.018);
  ring(building,m.brass,[0,19.091,-1.4],1.92,.004);
  addLibraryProps(building,m,mobile);
  bake(building,[m.stone,m.trim,m.darkStone,m.slate]);
  // Authored ivy clusters follow the exposed corners and descend from ledges.
  const ivyShape=new T.Shape();ivyShape.moveTo(0,-.12);ivyShape.bezierCurveTo(-.28,.02,-.15,.25,0,.13);ivyShape.bezierCurveTo(.15,.25,.28,.02,0,-.12);
  const ivyMaterial=new T.MeshStandardMaterial({color:0x233e27,roughness:1,side:T.DoubleSide});
  const ivy=new T.InstancedMesh(new T.ShapeGeometry(ivyShape,4),ivyMaterial,1100);
  const ivyRig=new T.Object3D(),ivyRandom=seeded(512);
  for(let i=0;i<1100;i++) {
    const side=i%2?1:-1,y=4+ivyRandom()*24;
    const x=side*(4.8+Math.sin(y*.5)*.5)+(ivyRandom()-.5)*.8;
    ivyRig.position.set(x,y,6.65+ivyRandom()*.1);ivyRig.rotation.set((ivyRandom()-.5)*.8,(ivyRandom()-.5)*.6,ivyRandom()*Math.PI*2);ivyRig.scale.setScalar(.7+ivyRandom()*.75);ivyRig.updateMatrix();ivy.setMatrixAt(i,ivyRig.matrix);
    ivy.setColorAt(i,new T.Color().setHSL(.26+ivyRandom()*.08,.28,.09+ivyRandom()*.07));
  }
  ivy.name='weathered-corner-ivy';scene.add(ivy);
  const cards:T.Group[]=[];const faceMaterials:T.MeshStandardMaterial[]=[];const back=cardBackTexture();
  const backMaterial=new T.MeshStandardMaterial({map:back,roughness:.68,metalness:0});
  const shape=new T.Shape();
  const w=.58,h=.84,r=.034;shape.moveTo(-w/2+r,-h/2);shape.lineTo(w/2-r,-h/2);shape.quadraticCurveTo(w/2,-h/2,w/2,-h/2+r);shape.lineTo(w/2,h/2-r);shape.quadraticCurveTo(w/2,h/2,w/2-r,h/2);shape.lineTo(-w/2+r,h/2);shape.quadraticCurveTo(-w/2,h/2,-w/2,h/2-r);shape.lineTo(-w/2,-h/2+r);shape.quadraticCurveTo(-w/2,-h/2,-w/2+r,-h/2);
  const surface=new T.ShapeGeometry(shape,8);const uv=surface.getAttribute('uv');const positions=surface.getAttribute('position');for(let i=0;i<uv.count;i++)uv.setXY(i,positions.getX(i)/w+.5,positions.getY(i)/h+.5);
  for(let i=0;i<4;i++) {
    const card=new T.Group();card.name=`original-card-slot-${i}`;
    mesh(card,new T.ExtrudeGeometry(shape,{depth:.009,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.002,bevelThickness:.002}),m.ivory,[0,0,-.0045]);
    mesh(card,surface,backMaterial,[0,0,.007]);
    const face=new T.MeshStandardMaterial({map:faceTexture(['9','3','7','K'][i],['♣','♦','♠','♥'][i]),roughness:.65});
    mesh(card,surface,face,[0,0,-.007],[0,Math.PI,0]);faceMaterials.push(face);
    scene.add(card);cards.push(card);
  }
  return {building,cards,backMaterial,faceMaterials};
}
