import { describe, expect, it } from 'vitest';
import { CatmullRomCurve3, Euler, PerspectiveCamera, Vector3 } from 'three';
import { CAMERA_KEYS, CHAPTERS, CARD_BOUNDS, cardPose, chapterIndex, overheadFov } from '@/components/landing/cinematic/world-spec';

describe('the continuous cinematic world',()=>{
  it('keeps the complete final table centered and inside the frame across display shapes',()=>{
    for(const aspect of [320/844,390/844,768/1024,820/1180,1024/768,1440/900,2560/1080]){
      const camera=new PerspectiveCamera(overheadFov(aspect),aspect,.025,650);
      camera.position.set(0,26.5,-1.399);camera.lookAt(0,19,-1.4);camera.updateMatrixWorld();
      const center=new Vector3(0,19.09,-1.4).project(camera);
      expect(Math.abs(center.x)).toBeLessThan(.001);expect(Math.abs(center.y)).toBeLessThan(.001);
      for(let i=0;i<360;i++){
        const angle=i*Math.PI/180,edge=new Vector3(Math.cos(angle)*2.5,19.09,-1.4+Math.sin(angle)*2.5).project(camera);
        expect(Math.abs(edge.x)).toBeLessThanOrEqual(.841);expect(Math.abs(edge.y)).toBeLessThanOrEqual(.641);
      }
    }
  });
  it('keeps the camera inside the physical entrance aperture through the wall',()=>{
    const curve=new CatmullRomCurve3(CAMERA_KEYS.map(k=>new Vector3(...k.p)),false,'centripetal');
    let samples=0;
    for(let i=0;i<=2000;i++) {
      const p=curve.getPoint(i/2000);
      if(p.z>=5.7&&p.z<=6.6) {
        expect(Math.abs(p.x)).toBeLessThan(1.4);expect(p.y).toBeGreaterThan(19.5);expect(p.y).toBeLessThan(22.8);samples++;
      }
    }
    expect(samples).toBeGreaterThan(0);
  });
  it('reveals only bottom-two illustrations and keeps four stable slots',()=>{
    for(let i=0;i<4;i++) {
      expect(cardPose(i,0).rotation[0]).toBe(-Math.PI/2);
      expect(cardPose(i,.53).rotation[0]).toBe(i>=2?Math.PI/2:-Math.PI/2);
      expect(cardPose(i,1).p[1]).toBe(19.103);
    }
    expect(new Set(Array.from({length:4},(_,i)=>cardPose(i,1).p.join(','))).size).toBe(4);
  });
  it('keeps all eight card bounds above the felt at every intermediate forward and reverse pose',()=>{
    const {width,height,thickness,tableY,clearance}=CARD_BOUNDS;
    for(let step=0;step<=1000;step++)for(let card=0;card<4;card++){
      const pose=cardPose(card,step/1000),rotation=new Euler(...pose.rotation);
      for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){
        const corner=new Vector3(x*width/2,y*height/2,z*thickness/2).applyEuler(rotation);
        expect(corner.y+pose.p[1]-tableY).toBeGreaterThanOrEqual(clearance-1e-10);
      }
    }
  });
  it('separates the two exchange trajectories vertically when their footprints cross',()=>{
    for(let step=610;step<690;step++){
      const a=cardPose(0,step/1000),b=cardPose(3,step/1000);
      if(Math.abs(a.p[0]-b.p[0])<CARD_BOUNDS.width&&Math.abs(a.p[2]-b.p[2])<CARD_BOUNDS.height){
        expect(Math.abs(a.p[1]-b.p[1])).toBeGreaterThan(CARD_BOUNDS.thickness+.04);
      }
    }
  });
  it('reproduces every sample after arbitrary reverse jumps and settles the spiral',()=>{
    const progress=[0,.1,.2,.35,.5,.65,.8,.9,1];
    const forward=progress.map(p=>Array.from({length:4},(_,i)=>cardPose(i,p)));
    [...progress].reverse().forEach(p=>expect(Array.from({length:4},(_,i)=>cardPose(i,p))).toEqual(forward[progress.indexOf(p)]));
    expect(Math.max(...Array.from({length:4},(_,i)=>cardPose(i,.82).p[1]))).toBeGreaterThan(21);
    expect(CHAPTERS).toHaveLength(7);expect(chapterIndex(0)).toBe(0);expect(chapterIndex(1)).toBe(6);
  });
});
