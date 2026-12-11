/** Cinematic illustration only. No practice-engine or web3 authority. */
export type Vec3 = readonly [number, number, number];
export const ANCHORS = {
  tower: [0, 0, 0], window: [0, 21.7, 6.5], chamber: [0, 18, 0],
  table: [0, 19.04, -1.4], exchangeLeft: [-.4, 19.09, -.9],
  exchangeRight: [.4, 19.09, -1.9], final: [0, 25.8, -1.399],
} satisfies Record<string, Vec3>;

export const CHAPTERS = [
  { id: 'tower', name: 'The tower', at: 0, title: 'CABO', line: 'A game of memory, mystery and misdirection', detail: 'Four cards to start. The lowest final total wins.' },
  { id: 'window', name: 'The window', at: .19, title: 'Follow the light', line: 'There is a seat inside', detail: 'Scroll through the illuminated window into the tower.' },
  { id: 'chamber', name: 'The chamber', at: .36, title: 'Some things\nremain hidden', line: '', detail: 'A private glimpse. A table full of possibilities.' },
  { id: 'deal', name: 'The deal', at: .51, title: 'Four cards\nTwo known\nTwo hidden', line: '', detail: 'Only your bottom two cards are revealed at the start.' },
  { id: 'exchange', name: 'The exchange', at: .65, title: 'One move\nchanges everything', line: '', detail: 'A blind swap moves the cards. Your memory stays with you.' },
  { id: 'misdirection', name: 'The misdirection', at: .81, title: 'Remember\nDeduce\nMisdirect', line: '', detail: 'What you know is only part of the game.' },
  { id: 'reveal', name: 'The final reveal', at: 1, title: 'Master the unknown', line: 'CABO', detail: 'Play free against bots. No wallet required.' },
] as const;

export type CameraKey = { at: number; p: Vec3; t: Vec3; fov: number; mobile?: { p: Vec3; t: Vec3; fov: number } };
/** Extra collinear window keys protect the aperture. Every key is one world. */
export const CAMERA_KEYS: readonly CameraKey[] = [
  { at: 0, p: [25,25,67], t: [-7,15,0], fov: 39, mobile: { p: [27,29,85], t: [0,16,0], fov: 45 } },
  { at: .10, p: [16,27,45], t: [-2,20,0], fov: 40, mobile: { p:[17,29,62],t:[0,19,0],fov:48 } },
  { at: .19, p: [3.2,23,17], t: [0,21.7,5.7], fov: 47, mobile: {p:[2,23,21],t:[0,21.7,5.7],fov:54} },
  { at: .26, p: [0,21.7,9], t: [0,21.6,0], fov: 54 },
  { at: .30, p: [0,21.7,5.2], t: [0,21,-1.4], fov: 58 },
  { at: .36, p: [3.4,21.4,-4.2], t: [0,20.5,1.3], fov: 57, mobile: {p:[3.5,22,-3.5],t:[0,20.5,1],fov:66} },
  { at: .43, p: [3.1,20.6,1.8], t: [0,19.1,-1.4], fov: 48 },
  { at: .51, p: [1.35,20.65,.6], t: [-.05,19.16,-1.4], fov: 43, mobile:{p:[1.5,22,2],t:[0,19.15,-1.4],fov:60} },
  { at: .58, p: [.15,20.6,.9], t: [0,19.16,-1.4], fov: 43 },
  { at: .65, p: [-1.5,20.1,.55], t: [0,19.32,-1.4], fov: 45, mobile:{p:[-1.5,22,2],t:[0,19.25,-1.4],fov:60} },
  { at: .72, p: [-2.7,21.0,1.4], t: [0,20,-1.4], fov: 49 },
  { at: .81, p: [-3.1,23.6,-.2], t: [0,20.6,-1.4], fov: 54, mobile:{p:[-3.5,24.7,.4],t:[0,20.5,-1.4],fov:66} },
  { at: .90, p: [-1.7,25.5,-2.2], t: [0,19.7,-1.4], fov: 49 },
  { at: 1, p: [0,26.5,-1.399], t: [0,19,-1.4], fov: 45, mobile:{p:[0,26.7,-1.399],t:[0,19,-1.4],fov:78} },
];
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const ease = (a: number, b: number, x: number) => { const t = clamp01((x-a)/(b-a)); return t*t*(3-2*t); };
/** Keep the original table whole and centered, with deliberate margins at any aspect. */
export function overheadFov(aspect:number,distance=7.41,radius=2.5){
  const visibleFraction=Math.min(.64,.84*aspect);
  return 2*Math.atan(radius/(distance*visibleFraction))*180/Math.PI;
}
export function chapterIndex(progress: number) {
  let current = 0;
  CHAPTERS.forEach((chapter,index) => { if(progress >= (index ? (CHAPTERS[index-1].at + chapter.at)/2 : 0)) current=index; });
  return current;
}

export type CardPose = { p: Vec3; rotation: Vec3 };
export const CARD_BOUNDS = { width: .584, height: .844, thickness: .018, tableY: 19.0875, clearance: .006 } as const;
/** Vertical support of the rounded card's conservative box under XYZ Euler rotation. */
export function cardSupportHeight([rx,ry,rz]: Vec3) {
  const sx=Math.sin(rx),cx=Math.cos(rx),sy=Math.sin(ry),cy=Math.cos(ry),sz=Math.sin(rz),cz=Math.cos(rz);
  return Math.abs(cx*sz+sx*sy*cz)*CARD_BOUNDS.width/2
    +Math.abs(cx*cz-sx*sy*sz)*CARD_BOUNDS.height/2
    +Math.abs(sx*cy)*CARD_BOUNDS.thickness/2;
}
/** Pure sampling makes forward, reverse, jumps and reloads identical. */
export function cardPose(index: number, progress: number): CardPose {
  const x = index%2 ? .38 : -.38;
  const z = -1.4 + (index<2 ? -.53 : .53);
  const peek = index>=2 ? ease(.45,.51,progress)*(1-ease(.565,.60,progress)) : 0;
  const swap = ease(.60,.69,progress);
  let px = x, pz = z, py = 19.103;
  if(index===0 || index===3) {
    const sign = index===0 ? 1 : -1;
    px += sign * .76 * swap;
    pz += sign * 1.06 * swap;
    px += sign * Math.sin(swap*Math.PI)*.12;
    py += Math.sin(swap*Math.PI)*(index===0?.60:.25);
  }
  const rise = ease(.71,.79,progress);
  const settle = ease(.87,.98,progress);
  const helix = rise*(1-settle);
  const angle = index*Math.PI*.5 + ease(.71,.9,progress)*Math.PI*1.45;
  px = px*(1-helix) + Math.cos(angle)*1.1*helix;
  pz = pz*(1-helix) + (-1.4+Math.sin(angle)*1.1)*helix;
  py += helix*(1.0+index*.39);
  const rotation:Vec3=[-Math.PI*.5 + Math.PI*peek + helix*(.4+index*.35), helix*(angle*.5), helix*Math.sin(angle)*.35];
  py=Math.max(py,CARD_BOUNDS.tableY+cardSupportHeight(rotation)+CARD_BOUNDS.clearance);
  return {p:[px,py,pz],rotation};
}
