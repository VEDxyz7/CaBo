import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildArchitecture } from './geometry';
import { buildLandscape } from './landscape';
import { CARD_BACK_ART,cardFaceArt } from '@/lib/card-art';
import { canvasTexture, makeMaterials, projectRockMaterial, seeded } from './materials';
import { CAMERA_KEYS, CHAPTERS, CARD_BOUNDS, cardSupportHeight, cardPose, chapterIndex, clamp01, ease, overheadFov } from './world-spec';

export type WorldMetrics = {
  progress:number; renderedProgress:number; chapter:string; camera:number[];
  fov:number; calls:number; triangles:number; textures:number; geometries:number;
  dpr:number; frameMs:number; p95FrameMs:number; p95RafMs:number; renderSamples:number; quality:string; readyGroups:number; cardClearance:number;
  tableBounds?:{left:number;right:number;top:number;bottom:number;centerX:number;centerY:number};
};
export type WorldOptions = {
  canvas:HTMLCanvasElement; host:HTMLElement; reduced:boolean;
  onReady:()=>void; onFailure:(reason:string)=>void; onLoad:(groups:number)=>void;
};

export function createWorld(options:WorldOptions) {
  const {canvas,host}=options;
  const mobile=window.innerWidth<700;
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.25;renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,mobile?1.25:1.75));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;
  const scene=new T.Scene();scene.background=new T.Color('#20332f');const fog=new T.FogExp2('#23352f',.006);scene.fog=fog;
  const camera=new T.PerspectiveCamera(39,1,.025,650);
  const materials=makeMaterials();const rockProjection=projectRockMaterial(materials.rock);if(mobile){materials.glass.transmission=0;materials.glass.transparent=true;materials.glass.opacity=.27;}
  const environmentRoom=new RoomEnvironment();const pmrem=new T.PMREMGenerator(renderer);
  const envTarget=pmrem.fromScene(environmentRoom,.055);scene.environment=envTarget.texture;scene.environmentIntensity=.36;
  environmentRoom.dispose();pmrem.dispose();
  const {cards,backMaterial,faceMaterials}=buildArchitecture(scene,materials,mobile);const glassMeshes:T.Mesh[]=[];scene.traverse(o=>{if(o instanceof T.Mesh&&o.material===materials.glass)glassMeshes.push(o);});const landscape=buildLandscape(scene,materials,mobile);
  options.onLoad(1);

  const hemisphere=new T.HemisphereLight('#bed7ce','#171d15',.8);scene.add(hemisphere);
  const key=new T.DirectionalLight('#c6d7de',1.8);key.position.set(-35,60,-45);key.castShadow=true;key.shadow.mapSize.set(mobile?1024:2048,mobile?1024:2048);Object.assign(key.shadow.camera,{left:-60,right:60,top:60,bottom:-60,near:1,far:150});key.shadow.bias=-.0002;key.shadow.normalBias=.025;key.shadow.autoUpdate=false;key.shadow.needsUpdate=true;scene.add(key);
  const moonFill=new T.DirectionalLight('#c6d4d3',.65);moonFill.position.set(15,25,35);scene.add(moonFill);
  const lamp=new T.PointLight('#ffd49b',6.5,5,2);lamp.position.set(1.63,19.92,-2.59);scene.add(lamp);
  const thresholdLight=new T.PointLight('#f6bd78',16,7,2);thresholdLight.position.set(0,21.8,5.1);scene.add(thresholdLight);
  for(const x of [-4.65,4.65])for(const z of [-4,2.7]) {const light=new T.PointLight('#ffd4a0',5,5,2);light.position.set(x,22.5,z);scene.add(light);}
  const tableLight=new T.SpotLight('#ffe8c6',28,12,.78,.65,1.6);tableLight.position.set(-1.5,24,1.9);tableLight.target.position.set(0,19,-1.4);
  tableLight.castShadow=true;tableLight.shadow.mapSize.set(mobile?1024:2048,mobile?1024:2048);
  tableLight.shadow.bias=-.0003;tableLight.shadow.normalBias=.003;tableLight.shadow.camera.near=.5;tableLight.shadow.camera.far=13;tableLight.shadow.autoUpdate=false;
  scene.add(tableLight,tableLight.target);

  const random=seeded(981);const particleCount=mobile?90:250;const pointPositions=new Float32Array(particleCount*3);
  for(let i=0;i<particleCount;i++){pointPositions[i*3]=(random()-.5)*10;pointPositions[i*3+1]=18+random()*8;pointPositions[i*3+2]=(random()-.5)*10;}
  const dustGeometry=new T.BufferGeometry();dustGeometry.setAttribute('position',new T.BufferAttribute(pointPositions,3));
  const dustMaterial=new T.PointsMaterial({color:'#cfb477',size:.012,transparent:true,opacity:.35,depthWrite:false});
  const dust=new T.Points(dustGeometry,dustMaterial);dust.name='suspended-chamber-dust';scene.add(dust);
  const loader=new T.TextureLoader();let disposed=false,readyGroups=1,visualReady=false;
  const pendingTextures=new Set<T.Texture>(),ownedTextures=new Set<T.Texture>();
  const skyMaterial=new T.MeshBasicMaterial({color:0xc0c9c4,fog:false,side:T.BackSide});
  // Only the photographed sky hemisphere is sampled. Photographed terrestrial
  // ground must not masquerade as a second, floating horizon through the window.
  skyMaterial.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#ifdef USE_MAP
    diffuseColor*=texture2D(map,vec2(vMapUv.x,.1+.9*vMapUv.y));
    #endif`);};
  const sky=new T.Mesh(new T.SphereGeometry(480,64,32),skyMaterial);sky.rotation.y=1.2;sky.name='continuous-360-degree-distant-sky';scene.add(sky);
  const moonMaterial=new T.MeshStandardMaterial({color:0xa9b9b4,roughness:1,emissive:0x9ba9a7,emissiveIntensity:.4,fog:false,bumpScale:.045});
  const moon=new T.Mesh(new T.SphereGeometry(6.5,64,32),moonMaterial);moon.name='fixed-world-lro-moon';moon.position.set(-65,83,-240);moon.rotation.y=2.2;scene.add(moon);
  const moonHaze=canvasTexture(128,128,ctx=>{const g=ctx.createRadialGradient(64,64,18,64,64,64);g.addColorStop(0,'rgba(190,208,208,.18)');g.addColorStop(.4,'rgba(190,208,208,.08)');g.addColorStop(1,'rgba(190,208,208,0)');ctx.fillStyle=g;ctx.fillRect(0,0,128,128);});ownedTextures.add(moonHaze);
  const scattering=new T.Sprite(new T.SpriteMaterial({map:moonHaze,color:0xb9c9c8,transparent:true,opacity:.22,depthWrite:false,toneMapped:false}));scattering.position.copy(moon.position);scattering.scale.set(33,33,1);scene.add(scattering);
  const requestTexture=(url:string,apply:(texture:T.Texture)=>void,data=false)=>new Promise<void>(resolve=>{
    const requested=loader.load(url,texture=>{pendingTextures.delete(requested);if(disposed){texture.dispose();resolve();return;}ownedTextures.add(texture);texture.colorSpace=data?T.NoColorSpace:T.SRGBColorSpace;apply(texture);readyGroups++;options.onLoad(readyGroups);invalidate();resolve();},undefined,()=>{pendingTextures.delete(requested);readyGroups++;options.onLoad(readyGroups);resolve();});pendingTextures.add(requested);
  });
  const tile=(t:T.Texture)=>{t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;return t;};
  const resources=[
    requestTexture(`/cinematic/environment/cloud-sky-v3${mobile?'-mobile':''}.webp`,t=>{skyMaterial.map=t;skyMaterial.needsUpdate=true;}),
    requestTexture(CARD_BACK_ART,t=>{backMaterial.map?.dispose();backMaterial.map=t;backMaterial.needsUpdate=true;}),
    requestTexture('/cinematic/textures/leather-height.png',t=>{backMaterial.bumpMap=t;backMaterial.bumpScale=.0015;backMaterial.needsUpdate=true;},true),
    requestTexture('/cinematic/textures/weathered-limestone.webp',t=>{tile(t);for(const m of [materials.stone,materials.trim,materials.darkStone]){m.map=t;m.needsUpdate=true;}}),
    requestTexture('/cinematic/textures/stone-normal-v2.webp',t=>{tile(t);for(const m of [materials.stone,materials.trim,materials.darkStone]){m.bumpMap=null;m.normalMap=t;m.normalScale.set(.42,.42);m.needsUpdate=true;}},true),
    requestTexture('/cinematic/textures/walnut-v2.webp',t=>{tile(t);t.repeat.set(1,1);materials.wood.map=t;materials.wood.needsUpdate=true;landscape.barkMat.map=t;landscape.barkMat.needsUpdate=true;}),
    requestTexture('/cinematic/textures/walnut-normal-v2.webp',t=>{tile(t);materials.wood.normalMap=t;materials.wood.normalScale.set(.28,.28);materials.wood.needsUpdate=true;},true),
    requestTexture('/cinematic/textures/emerald-baize-v2.webp',t=>{tile(t);t.repeat.set(2,2);materials.felt.map=t;materials.felt.bumpMap=null;materials.felt.needsUpdate=true;}),
    requestTexture('/cinematic/textures/baize-normal-v2.webp',t=>{tile(t);t.repeat.set(2,2);materials.felt.normalMap=t;materials.felt.normalScale.set(.19,.19);materials.felt.needsUpdate=true;},true),
    requestTexture('/cinematic/textures/schist-v2.webp',t=>{tile(t);materials.rock.map=t;materials.rock.needsUpdate=true;}),
    requestTexture('/cinematic/textures/schist-normal-v2.webp',t=>{tile(t);materials.rock.bumpMap=null;materials.rock.normalMap=t;materials.rock.normalScale.set(.8,.8);materials.rock.needsUpdate=true;},true),
    requestTexture('/cinematic/textures/fir-branch-v2.webp',t=>{landscape.needle.map?.dispose();landscape.needle.map=t;landscape.needle.needsUpdate=true;}),
    requestTexture(`/cinematic/textures/fir-tree-v3${mobile?'-mobile':''}.webp`,t=>{landscape.farNeedle.map?.dispose();landscape.farNeedle.map=t;landscape.farNeedle.needsUpdate=true;}),
    requestTexture('/cinematic/textures/forest-floor-v3.webp',t=>{tile(t);rockProjection.soil.value=t;}),
    requestTexture('/cinematic/textures/moon-albedo-v3.webp',t=>{moonMaterial.map=t;moonMaterial.emissiveMap=t;moonMaterial.needsUpdate=true;}),
    requestTexture('/cinematic/textures/moon-height-v3.webp',t=>{moonMaterial.bumpMap=t;moonMaterial.needsUpdate=true;},true),
    ...[{rank:'9',suit:'clubs' as const},{rank:'3',suit:'diamonds' as const},{rank:'7',suit:'spades' as const},{rank:'K',suit:'hearts' as const}].map((id,i)=>requestTexture(cardFaceArt(id),t=>{faceMaterials[i].map?.dispose();faceMaterials[i].map=t;faceMaterials[i].needsUpdate=true;})),
  ];
  // Keep replaced procedural resources for one teardown, including shared fallback maps.
  const fallbackTextures=new Set<T.Texture>();for(const material of Object.values(materials))for(const value of Object.values(material))if(value instanceof T.Texture)fallbackTextures.add(value);

  let exact=0,smooth=0,reduced=options.reduced,frame=0,lastTime=performance.now(),lastWidth=0,lastHeight=0;
  let positions:T.CatmullRomCurve3,targets:T.CatmullRomCurve3;
  let keys=CAMERA_KEYS.map(k=>({...k,p:[...k.p] as number[],t:[...k.t] as number[]}));
  const p=new T.Vector3(),t=new T.Vector3();
  const frameTimes:number[]=[],rafTimes:number[]=[];let totalSamples=0,previousMoving=false,contextLost=false;
  const metrics:WorldMetrics={progress:0,renderedProgress:0,chapter:'tower',camera:[],fov:39,calls:0,triangles:0,textures:0,geometries:0,dpr:renderer.getPixelRatio(),frameMs:0,p95FrameMs:0,p95RafMs:0,renderSamples:0,quality:mobile?'mobile':'desktop',readyGroups:1,cardClearance:0};
  const debug=process.env.NODE_ENV==='development'||new URLSearchParams(location.search).has('cinematic-debug');
  function measure() {
    const width=window.innerWidth,height=window.innerHeight;
    if(width===lastWidth&&height===lastHeight)return;
    const restoreProgress=lastWidth>0&&(width!==lastWidth||!mobile);
    // Height-only changes resize the buffer without reauthoring stable svh anchors.
    if(width!==lastWidth) {
      const tall=width/height<1;
      keys=CAMERA_KEYS.map(k=>{const c=tall&&k.mobile?k.mobile:k;return {...k,p:[...c.p],t:[...c.t],fov:c.fov};});
      positions=new T.CatmullRomCurve3(keys.map(k=>new T.Vector3().fromArray(k.p)),false,'centripetal');
      targets=new T.CatmullRomCurve3(keys.map(k=>new T.Vector3().fromArray(k.t)),false,'centripetal');
    }
    lastWidth=width;lastHeight=height;camera.aspect=width/height;renderer.setSize(width,height,true);camera.updateProjectionMatrix();
    if(restoreProgress)window.scrollTo({top:host.offsetTop+exact*Math.max(1,host.offsetHeight-height),behavior:'instant'});
    readScroll();invalidate();
  }
  function readScroll() {
    const max=Math.max(1,host.offsetHeight-window.innerHeight);exact=clamp01((window.scrollY-host.offsetTop)/max);
    metrics.progress=exact;
    host.style.setProperty('--journey-progress',String(exact));
    host.style.setProperty('--foreground-opacity',String(1-ease(0,.16,exact)));
    host.style.setProperty('--foreground-shift',`${ease(0,.16,exact)*64}px`);
    const idx=chapterIndex(exact);host.dataset.chapter=CHAPTERS[idx].id;
    host.querySelectorAll<HTMLElement>('[data-chapter-copy]').forEach((el,i)=>{
      const center=CHAPTERS[i].at;const prev=i?CHAPTERS[i-1].at:0;const next=i<6?CHAPTERS[i+1].at:1;
      let opacity=1;
      if(exact<center)opacity=i===0?1:ease((prev+center)/2,center-.018,exact);
      else opacity=i===6?1:1-ease(center+.018,(center+next)/2,exact);
      if(reduced)opacity=i===idx?1:0;
      el.style.setProperty('--copy-opacity',String(opacity));el.style.setProperty('--copy-shift',`${(1-opacity)*12}px`);
      // Retain the complete ordered story for screen readers. Only invisible
      // duplicate actions leave the tab/pointer order.
      el.querySelectorAll<HTMLElement>('a,button').forEach(link=>{link.inert=i!==6&&opacity<.1;link.style.pointerEvents=opacity<.95?'none':'auto';});
    });
    host.querySelectorAll<HTMLElement>('[data-chapter-link]').forEach((el,i)=>{if(i===idx)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current');});
    invalidate();
  }
  function applyState(progress:number) {
    let i=keys.findIndex((k,index)=>index<keys.length-1&&progress>=k.at&&progress<keys[index+1].at);if(i<0)i=keys.length-2;
    const a=keys[i],b=keys[i+1];const f=clamp01((progress-a.at)/(b.at-a.at));
    const u=(i+f)/(keys.length-1);positions.getPoint(u,p);targets.getPoint(u,t);
    camera.position.copy(p);camera.lookAt(t);camera.fov=T.MathUtils.lerp(a.fov,b.fov,f);
    camera.fov=T.MathUtils.lerp(camera.fov,overheadFov(camera.aspect),ease(.88,1,progress));
    const portrait=window.innerWidth/window.innerHeight<1;
    camera.filmOffset=portrait?0:-3.4*ease(.40,.48,progress)*(1-ease(.86,.96,progress));
    if(portrait){const shift=.06*(1-ease(.18,.26,progress))+.14*ease(.42,.47,progress)*(1-ease(.70,.75,progress));camera.setViewOffset(lastWidth,lastHeight,0,lastHeight*shift,lastWidth,lastHeight);}else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    metrics.cardClearance=Infinity;cards.forEach((card,index)=>{const pose=cardPose(index,progress);card.position.set(...pose.p);card.rotation.set(...pose.rotation);metrics.cardClearance=Math.min(metrics.cardClearance,pose.p[1]-cardSupportHeight(pose.rotation)-CARD_BOUNDS.tableY);});
    landscape.root.visible=progress<.44;landscape.shadowCasters.forEach(mesh=>{mesh.castShadow=progress<.26;});glassMeshes.forEach(mesh=>{mesh.visible=progress>.295;});
    const inside=ease(.26,.34,progress);fog.density=.0032;
    hemisphere.intensity=.55;key.intensity=1.8;moonFill.intensity=.65;
    scene.environmentIntensity=T.MathUtils.lerp(.25,.30,inside);renderer.toneMappingExposure=T.MathUtils.lerp(1.04,1.13,inside);
    dustMaterial.opacity=.32*inside;dust.rotation.y=progress*.3;
    tableLight.shadow.needsUpdate=progress>.295;renderer.shadowMap.needsUpdate=true;
    metrics.renderedProgress=progress;metrics.chapter=CHAPTERS[chapterIndex(progress)].id;metrics.camera=camera.position.toArray();metrics.fov=camera.fov;
    if(progress>.96){camera.updateMatrixWorld();const c=new T.Vector3(0,19.09,-1.4).project(camera),ring=Array.from({length:64},(_,n)=>{const angle=n/64*Math.PI*2;return new T.Vector3(Math.cos(angle)*2.5,19.09,-1.4+Math.sin(angle)*2.5).project(camera);});metrics.tableBounds={left:(Math.min(...ring.map(v=>v.x))+1)/2,right:(Math.max(...ring.map(v=>v.x))+1)/2,top:(1-Math.max(...ring.map(v=>v.y)))/2,bottom:(1-Math.min(...ring.map(v=>v.y)))/2,centerX:(c.x+1)/2,centerY:(1-c.y)/2};}
  }
  function render(now:number) {
    frame=0;if(disposed||contextLost||document.hidden)return;
    if(previousMoving&&totalSamples>5){rafTimes.push(now-lastTime);if(rafTimes.length>240)rafTimes.shift();metrics.p95RafMs=[...rafTimes].sort((a,b)=>a-b)[Math.floor(rafTimes.length*.95)];}
    const dt=Math.min((now-lastTime)/1000,1/30);lastTime=now;
    const target=reduced?CHAPTERS[chapterIndex(exact)].at:exact;
    smooth=reduced?target:T.MathUtils.lerp(smooth,target,1-Math.exp(-8*dt));
    if(Math.abs(smooth-target)<.00001)smooth=target;
    previousMoving=Math.abs(smooth-target)>.00001;
    applyState(smooth);
    const start=performance.now();renderer.render(scene,camera);const cost=performance.now()-start;
    if(totalSamples++>5){frameTimes.push(cost);if(frameTimes.length>240)frameTimes.shift();}
    metrics.frameMs=cost;metrics.calls=renderer.info.render.calls;metrics.triangles=renderer.info.render.triangles;
    metrics.textures=renderer.info.memory.textures;metrics.geometries=renderer.info.memory.geometries;metrics.dpr=renderer.getPixelRatio();metrics.renderSamples=totalSamples;metrics.readyGroups=readyGroups;
    if(frameTimes.length>0)metrics.p95FrameMs=[...frameTimes].sort((a,b)=>a-b)[Math.floor(frameTimes.length*.95)];
    // Sustained render CPU misses lower pixels first; never remove the tower.
    if(frameTimes.length>=120&&(metrics.p95FrameMs>28||metrics.p95RafMs>32)&&renderer.getPixelRatio()>1){renderer.setPixelRatio(Math.max(1,renderer.getPixelRatio()-.25));frameTimes.length=0;rafTimes.length=0;metrics.quality='adaptive';}
    if(debug){host.dataset.metrics=JSON.stringify(metrics);canvas.dataset.calls=String(metrics.calls);canvas.dataset.triangles=String(metrics.triangles);}
    if(Math.abs(smooth-target)>.00001)invalidate();
  }
  function invalidate() {if(visualReady&&!disposed&&!contextLost&&!frame&&!document.hidden)frame=requestAnimationFrame(render);}
  function visibility() {if(document.hidden){cancelAnimationFrame(frame);frame=0;}else {lastTime=performance.now();invalidate();}}
  function lost(event:Event) {event.preventDefault();contextLost=true;cancelAnimationFrame(frame);frame=0;options.onFailure('The 3D view paused. The story and play links are still available.');}
  window.addEventListener('scroll',readScroll,{passive:true});window.addEventListener('resize',measure,{passive:true});window.addEventListener('pageshow',restore);window.addEventListener('hashchange',readScroll);
  document.addEventListener('visibilitychange',visibility);canvas.addEventListener('webglcontextlost',lost);
  const resizeObserver=new ResizeObserver(readScroll);resizeObserver.observe(host);
  measure();smooth=reduced?CHAPTERS[chapterIndex(exact)].at:exact;applyState(smooth);
  function restore(){readScroll();smooth=reduced?CHAPTERS[chapterIndex(exact)].at:exact;invalidate();}
  function saveFrame(){
    if(!visualReady||disposed||contextLost)return;
    try{applyState(reduced?CHAPTERS[chapterIndex(exact)].at:exact);renderer.render(scene,camera);sessionStorage.setItem('cabo-cinematic-frame-v3',JSON.stringify({frame:canvas.toDataURL('image/jpeg',.78),width:innerWidth,height:innerHeight,scroll:scrollY,path:location.pathname,progress:exact}));}catch{/* Snapshot failure never blocks navigation. */}
  }
  window.addEventListener('pagehide',saveFrame);
  if(debug){const budget:{name:string;triangles:number;shadow:boolean}[]=[];scene.traverse(o=>{if(o instanceof T.Mesh)budget.push({name:o.name||((o.material as T.MeshStandardMaterial).color?.getHexString()??'mesh'),triangles:(o.geometry.index?.count??o.geometry.getAttribute('position').count)/3*(o instanceof T.InstancedMesh?o.count:1),shadow:o.castShadow});});host.dataset.budget=JSON.stringify(budget.sort((a,b)=>b.triangles-a.triangles).slice(0,15));}
  Promise.allSettled([...resources,document.fonts?.ready]).then(async()=>{
    if(disposed)return;
    try{
      measure();readScroll();
      // Warm exterior, glass transmission and both card orientations before reveal.
      for(const at of [0,.36,.51,.81]){applyState(at);await renderer.compileAsync(scene,camera);if(disposed)return;renderer.render(scene,camera);}
      await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
      if(disposed)return;readScroll();smooth=reduced?CHAPTERS[chapterIndex(exact)].at:exact;applyState(smooth);renderer.render(scene,camera);
      visualReady=true;performance.mark('cabo-world-ready');options.onReady();invalidate();
    }catch{options.onFailure('The 3D view is unavailable. You can still read the story and play.');}
  });
  document.fonts?.ready.then(()=>{if(!disposed){measure();restore();}});
  return {
    seek(progress:number){window.scrollTo({top:host.offsetTop+clamp01(progress)*Math.max(1,host.offsetHeight-innerHeight),behavior:'instant'});readScroll();smooth=reduced?CHAPTERS[chapterIndex(exact)].at:exact;applyState(smooth);invalidate();},
    setReduced(value:boolean){reduced=value;readScroll();invalidate();},
    dispose(){
      saveFrame();disposed=true;cancelAnimationFrame(frame);window.removeEventListener('pagehide',saveFrame);resizeObserver.disconnect();
      window.removeEventListener('scroll',readScroll);window.removeEventListener('resize',measure);window.removeEventListener('pageshow',restore);window.removeEventListener('hashchange',readScroll);document.removeEventListener('visibilitychange',visibility);canvas.removeEventListener('webglcontextlost',lost);
      const geometries=new Set<T.BufferGeometry>(),mats=new Set<T.Material>(),textures=new Set<T.Texture>();
      scene.traverse(obj=>{if(obj instanceof T.Mesh||obj instanceof T.Points||obj instanceof T.Line){geometries.add(obj.geometry);for(const mat of Array.isArray(obj.material)?obj.material:[obj.material])mats.add(mat);}else if(obj instanceof T.Sprite)mats.add(obj.material);});
      for(const material of mats){for(const value of Object.values(material))if(value instanceof T.Texture)textures.add(value);material.dispose();}
      Object.values(materials).forEach(m=>m.dispose());geometries.forEach(g=>g.dispose());textures.forEach(t=>t.dispose());ownedTextures.forEach(t=>t.dispose());pendingTextures.forEach(t=>t.dispose());fallbackTextures.forEach(t=>t.dispose());envTarget.dispose();renderer.dispose();renderer.forceContextLoss();
    },
  };
}
