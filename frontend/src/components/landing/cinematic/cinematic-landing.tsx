"use client";

import Link from 'next/link';
import {useEffect,useRef,useState,type CSSProperties,type MouseEvent} from 'react';
import {BrandMark} from '@/components/ui/brand-mark';
import {CHAPTERS} from './world-spec';
import type {createWorld} from './world';
import './cinematic.css';

export function CinematicLanding(){
 const host=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null);
 const runtime=useRef<ReturnType<typeof createWorld>|null>(null);
 const [mode,setMode]=useState<'loading'|'world'|'fallback'>('loading');
 const [groups,setGroups]=useState(0),[message,setMessage]=useState('');
 useEffect(()=>{
  let cancelled=false;
  const preference=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const reduced=preference?.matches??false;
  const change=()=>runtime.current?.setReduced(preference?.matches??false);
  const fallback=(reason:string)=>{if(cancelled)return;setMessage(reason);setMode('fallback');host.current?.querySelectorAll<HTMLElement>('[inert]').forEach(el=>{el.inert=false;});};
  if(new URLSearchParams(location.search).has('cinematic-fallback')||!('WebGL2RenderingContext'in window))queueMicrotask(()=>fallback('The 3D view is unavailable. You can still read the story and play.'));
  else import('./world').then(({createWorld})=>{
   if(cancelled||!canvas.current||!host.current)return;
   try{runtime.current=createWorld({canvas:canvas.current,host:host.current,reduced,onReady:()=>{if(!cancelled)setMode('world');},onFailure:fallback,onLoad:count=>{if(!cancelled)setGroups(count);}});}catch{fallback('The 3D view is unavailable. You can still read the story and play.');}
  }).catch(()=>fallback('The 3D view could not load. You can still read the story and play.'));
  preference?.addEventListener('change',change);
  return()=>{cancelled=true;preference?.removeEventListener('change',change);runtime.current?.dispose();runtime.current=null;};
 },[]);
 const focusFinal=()=>{runtime.current?.seek(1);};
 const skip=(event:MouseEvent<HTMLAnchorElement>)=>{if(runtime.current){event.preventDefault();runtime.current.seek(1);host.current?.querySelector<HTMLAnchorElement>('.cine-chapter-reveal a')?.focus({preventScroll:true});}};
 return <div className="cinematic-experience" ref={host} data-mode={mode}>
  <noscript><style>{`
   .cinematic-experience,.cine-story{min-height:0!important}
   .cinematic-experience .cine-chapter{position:relative!important;inset:auto!important;visibility:visible!important;opacity:1!important;pointer-events:auto!important;transform:none!important;min-height:35svh!important;padding:64px var(--cine-gutter)!important;align-items:center!important;justify-content:flex-start!important}
   .cinematic-experience .cine-chapter-tower{min-height:70svh!important;padding-top:140px!important}
   .cinematic-experience .cine-copy{text-align:left!important}
   .cinematic-experience .cine-actions{justify-content:flex-start!important}
   .cine-anchor,.cine-loading,.cine-foreground,.cine-world{display:none!important}
   .cinematic-experience .cine-wordmark{position:static!important;font-size:min(22vw,220px)!important;width:100%!important;margin-top:48px!important}
   .cinematic-experience .cine-chapter-reveal h2,.cinematic-experience .cine-actions{position:static!important;width:auto!important;margin-top:32px!important}
   .cine-chapter-window h2{position:static!important;width:auto!important;height:auto!important;clip-path:none!important;overflow:visible!important}
  `}</style></noscript>
  <a href="#reveal" className="cine-skip" onClick={skip}>Skip to final invitation</a>
  <div className="cine-world" aria-hidden="true"><div className="cine-poster"/><canvas ref={canvas}/><div className="cine-edge-shade"/></div>
  <header className="cine-nav"><Link href="/" className="cine-brand" aria-label="CABO home"><BrandMark/><span>CABO</span></Link></header>
  <div className="cine-foreground" aria-hidden="true"/>
  {mode==='loading'&&<div className="cine-loading" role="status" aria-label={`Loading the world, ${groups} resources ready`}><span className="cine-loading-track"><i style={{transform:`scaleX(${Math.min(1,groups/21)})`}}/></span><span>Loading</span></div>}
  {mode==='fallback'&&message&&<p className="cine-fallback-message" role="status">{message}</p>}
  <main id="main-content" className="cine-story" tabIndex={-1}>
   {CHAPTERS.map(chapter=><div key={chapter.id} className="cine-anchor" id={chapter.id} style={{'--anchor':chapter.at}as CSSProperties}/>)}
   {CHAPTERS.map((chapter,index)=><section key={chapter.id} aria-labelledby={`cine-title-${chapter.id}`} className={`cine-chapter cine-chapter-${chapter.id}`} data-chapter-copy={chapter.id} onFocus={index===6?focusFinal:undefined}><div className="cine-copy">
    {index===0?<><p className="cine-hero-line">A game of memory<br/>and misdirection</p><h1 className="cine-wordmark" id={`cine-title-${chapter.id}`} aria-label="CABO">{[...'CABO'].map(letter=><span key={letter} aria-hidden="true">{letter}</span>)}</h1></>
    :index===6?<><h2 id={`cine-title-${chapter.id}`}>{chapter.title}</h2><nav className="cine-actions" aria-label="Final invitation"><Link href="/play" className="cine-play">Play CABO</Link><Link href="/how-to-play" className="cine-learn">How to play</Link></nav></>
    :<h2 id={`cine-title-${chapter.id}`}>{chapter.title.split('\n').map((line,i)=><span key={line}>{line}{i<chapter.title.split('\n').length-1&&<br/>}</span>)}</h2>}
   </div></section>)}
  </main>
 </div>;
}
