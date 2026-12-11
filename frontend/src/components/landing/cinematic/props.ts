import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {canvasTexture,seeded,type Materials} from './materials';

type V=readonly[number,number,number];
function add(parent:T.Object3D,g:T.BufferGeometry,m:T.Material,p:V=[0,0,0],r:V=[0,0,0]){const mesh=new T.Mesh(g,m);mesh.position.set(...p);mesh.rotation.set(...r);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
function box(parent:T.Object3D,m:T.Material,p:V,s:V,b=.012){return add(parent,b?new RoundedBoxGeometry(...s,1,b):new T.BoxGeometry(...s),m,p);}
function rod(parent:T.Object3D,m:T.Material,p:V,r:number,h:number){return add(parent,new T.CylinderGeometry(r,r*1.08,h,12),m,p);}
function lathedMesh(parent:T.Object3D,m:T.Material,p:V,profile:number[][],segments:number,detail:number){const curve=new T.SplineCurve(profile.map(([r,y])=>new T.Vector2(r,y)));return add(parent,new T.LatheGeometry(curve.getPoints(Math.round(Math.min(36,profile.length*3)*detail)),segments),m,p);}
function hoop(parent:T.Object3D,m:T.Material,p:V,r:number,t=.006){return add(parent,new T.TorusGeometry(r,t,6,64),m,p,[-Math.PI/2,0,0]);}

function bindingTexture(index:number){return canvasTexture(128,512,ctx=>{
 const tones=['#253a2c','#3e2d24','#2b2921','#3d2421','#22352f','#564936'];ctx.fillStyle=tones[index%tones.length];ctx.fillRect(0,0,128,512);const random=seeded(index+83);
 for(let i=0;i<8000;i++){ctx.fillStyle=`rgba(166,139,87,${random()*.09})`;ctx.fillRect(random()*128,random()*512,1,2);}
 ctx.strokeStyle='#a88b52';ctx.lineWidth=1;for(const y of [28,52,455,479]){ctx.beginPath();ctx.moveTo(12,y);ctx.lineTo(116,y);ctx.stroke();}
 ctx.strokeStyle='#aa8b515c';ctx.strokeRect(20,100,88,282);ctx.textAlign='center';ctx.fillStyle='#b5985f';ctx.font='14px Georgia';
 const titles=[['NATURAL','HISTORY'],['THE','ATLAS'],['ESSAYS'],['FIELD','NOTES'],['BOTANICA'],['ARCHIVE']];titles[index%6].forEach((word,i)=>ctx.fillText(word,64,180+i*26));
 ctx.font='42px Georgia';ctx.fillText(['❧','◇','C','✤','❦','◆'][index%6],64,305);
});}

/** Bound covers, page blocks, turned brass and curved glass: all real, shared-material geometry. */
export function addLibraryProps(root:T.Group,m:Materials,mobile=false){
 function lathe(parent:T.Object3D,m:T.Material,p:V,profile:number[][],segments=48){return lathedMesh(parent,m,p,profile,Math.max(8,Math.round(segments*(mobile?.65:1))),mobile?.7:1);}
 const bindings=Array.from({length:6},(_,i)=>new T.MeshStandardMaterial({map:bindingTexture(i),roughness:.74,bumpMap:m.book.map,bumpScale:.0015}));
 bindings.forEach(m=>{m.userData.noShadow=true;});m.pages.userData.noShadow=true;m.glass.userData.noShadow=true;
 const random=seeded(974);
 function book(parent:T.Object3D,p:V,width:number,height:number,depth:number,variant:number,tilt=0){
  const group=new T.Group();group.position.set(...p);group.rotation.x=tilt;parent.add(group);
  box(group,m.pages,[0,height/2,0],[depth*.89,height-.035,width-.025],0);
  for(const sign of [-1,1])box(group,variant%2?m.book:m.green,[0,height/2,sign*width/2],[depth,height,.014],0);
  const spine=box(group,bindings[variant%6],[depth/2+.006,height/2,0],[.025,height,width],mobile?0:.008);
  // Spine plane maps vertically along its own physical width, not across the page block.
  const face=new T.PlaneGeometry(width,height);add(group,face,bindings[variant%6],[depth/2+.021,height/2,0],[0,Math.PI/2,0]);
  spine.material=variant%2?m.book:m.green;
  for(const y of [.12,.21,.78,.9])box(group,m.book,[depth/2+.016,height*y,0],[.02,.012,width*.96],0);
  // Books retain receiving shadows; tiny repeated spines do not need a second
  // full draw in the moving card's shadow map.
  group.traverse(object=>{if(object instanceof T.Mesh)object.castShadow=false;});
 }
 for(const sign of [-1,1])for(const z of [-3.2,.1]){
  const shelf=new T.Group();shelf.position.set(sign*4.98,18.12,z);shelf.rotation.y=sign===1?Math.PI:0;root.add(shelf);
  box(shelf,m.wood,[.1,2.9,0],[.55,5.8,2.7]);
  for(const zz of [-1.39,1.39]){box(shelf,m.wood,[.35,2.88,zz],[.28,5.85,.14]);for(const y of [.08,5.68])box(shelf,m.brass,[.51,y,zz],[.02,.025,.16],.003);}
  for(const y of [0,5.8])box(shelf,m.wood,[.36,y,0],[.85,.17,3],.025);
  for(let row=0;row<5;row++){
   const y=.27+row*1.06;box(shelf,m.wood,[.41,y-.06,0],[.78,.1,2.76],.015);
   let zz=-1.23;let i=0;
   while(zz<1.15){const width=(mobile?.14:.09)+random()*.105,height=.62+random()*.3,depth=.3+random()*.09;
    if(random()<.1){zz+=.16;continue;}book(shelf,[.41,y,zz+width/2],width,height,depth,(i+row+Math.round(z*2)+12)%6,(random()-.5)*.10);zz+=width+.012+random()*.025;i++;
   }
  }
 }
 // Turned timber and upholstered cushions with piping and brass nail heads.
 for(const angle of [.15,Math.PI*.75,Math.PI*1.35]){
  const c=new T.Group();c.position.set(Math.cos(angle)*3.1,18,-1.4+Math.sin(angle)*3.1);c.rotation.y=-angle+Math.PI/2;root.add(c);
  box(c,m.wood,[0,.53,0],[1.02,.14,1.02],.04);box(c,m.green,[0,.64,.015],[.93,.15,.91],.045);
  for(const x of [-.43,.43])for(const z of [-.38,.38])lathe(c,m.wood,[x,0,z],[[.035,0],[.045,.06],[.035,.16],[.048,.3],[.055,.5]],12);
  const back=new T.Shape();back.moveTo(-.5,.63);back.lineTo(-.5,1.32);back.bezierCurveTo(-.5,1.68,.5,1.68,.5,1.32);back.lineTo(.5,.63);back.closePath();
  add(c,new T.ExtrudeGeometry(back,{depth:.085,bevelEnabled:true,bevelSegments:3,bevelSize:.025,bevelThickness:.025,steps:1}),m.wood,[0,0,-.5]);
  box(c,m.green,[0,1.1,-.385],[.83,.75,.1],.075);
  for(const x of [-.36,0,.36])for(const y of [.8,1.3])add(c,new T.SphereGeometry(.013,8,6),m.brass,[x,y,-.323]);
  for(const x of [-.48,.48]){box(c,m.wood,[x,.92,0],[.07,.065,.75],.02);rod(c,m.wood,[x,.73,.29],.025,.36);}
 }
 // Walnut table base with turned fluting and a restrained brass foot.
 for(let i=0;i<20;i++){const a=i/20*Math.PI*2;rod(root,m.wood,[Math.cos(a)*.49,18.5,-1.4+Math.sin(a)*.49],.025,.7);}
 // A shaded task lamp: rolled shade, ivory lining, turned stem, finial.
 const lp:[number,number,number]=[1.63,19.09,-2.59];
 lathe(root,m.brass,lp,[[0,0],[.26,0],[.29,.025],[.28,.055],[.20,.073],[.11,.08],[.07,.14],[.035,.18],[.029,.68],[.065,.72],[.055,.77],[.026,.82]],48);
 const shade=lathe(root,m.brass,[lp[0],lp[1]+.82,lp[2]],[[.43,0],[.43,.018],[.42,.04],[.34,.08],[.19,.20],[.12,.24],[.10,.27]],64);shade.receiveShadow=false;
 const lining=new T.MeshStandardMaterial({color:'#e7d3a8',roughness:.6,emissive:'#f6b95f',emissiveIntensity:.32,side:T.BackSide});
 lathe(root,lining,[lp[0],lp[1]+.82,lp[2]],[[.424,.018],[.41,.04],[.33,.08],[.18,.20],[.115,.24]],48);
 hoop(root,m.brass,[lp[0],lp[1]+.835,lp[2]],.43,.008);rod(root,m.brass,[lp[0],lp[1]+1.14,lp[2]],.018,.09);
 add(root,new T.SphereGeometry(.036,16,10),m.brass,[lp[0],lp[1]+1.2,lp[2]]);
 add(root,new T.SphereGeometry(.046,16,10),m.amber,[lp[0],lp[1]+.85,lp[2]]);
 // One continuous hourglass. Clear curved glass, fine sand contained inside it.
 const hx=-1.6,hz=-2.24,hy=19.09,hh=.82;
 for(const y of [hy,hy+hh]){
  lathe(root,m.brass,[hx,y,hz],[[0,0],[.255,0],[.274,.012],[.274,.028],[.25,.044],[.21,.055],[0,.055]],48);
  hoop(root,m.brass,[hx,y+.034,hz],.26,.005);
 }
 for(let i=0;i<4;i++){
  const a=i/4*Math.PI*2+Math.PI/4,x=hx+Math.cos(a)*.23,z=hz+Math.sin(a)*.23;
  lathe(root,m.brass,[x,hy+.05,z],[[.018,0],[.023,.035],[.014,.08],[.011,.29],[.017,.36],[.011,.43],[.014,.65],[.023,.69],[.018,.72]],16);
 }
 const glass=new T.Group();glass.name='hourglass-curved-borosilicate';root.add(glass);
 lathe(glass,m.glass,[hx,hy+.055,hz],[[.10,0],[.16,.015],[.184,.07],[.176,.16],[.13,.245],[.054,.322],[.017,.355],[.017,.365],[.054,.398],[.13,.475],[.176,.56],[.184,.65],[.16,.705],[.1,.72]],64);
 // A low sand pile, upper bowl's recessed meniscus, and a hairline stream.
 lathe(root,m.sand,[hx,hy+.072,hz],[[0,0],[.13,0],[.157,.018],[.144,.035],[.10,.062],[.058,.115],[0,.155]],48);
 lathe(root,m.sand,[hx,hy+.41,hz],[[0,0],[.025,.035],[.062,.08],[.125,.15],[.15,.19],[.13,.195],[0,.19]],48);
 rod(root,m.sand,[hx,hy+.30,hz],.0015,.28);
 // Books on the table retain visible page edges and individual covers.
 for(let i=0;i<3;i++){
  const b=new T.Group();b.position.set(1.42,19.11+i*.084,.0);b.rotation.y=-.12+i*.1;root.add(b);
  box(b,m.pages,[0,.032,0],[.52,.05,.72],.003);for(const y of [0,.068])box(b,i===1?m.green:m.book,[0,y,0],[.57,.012,.77],.006);
 }
 return bindings;
}
