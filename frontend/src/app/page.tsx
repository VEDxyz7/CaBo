import type { Metadata } from 'next';
import {InitialFrame} from '@/components/landing/cinematic/initial-frame';
import { CinematicLanding } from '@/components/landing/cinematic/cinematic-landing';

export const metadata: Metadata = {
  title: 'CABO — A game of memory',
  description: 'Enter the world of CABO, a game of memory, mystery and misdirection. Play free local matches against bots, with four cards and only two known.',
};

export default function Home() { return <>
  <link rel="preload" as="image" href="/cinematic/environment/opening-desktop-v3.webp" media="(min-width:1001px) and (max-aspect-ratio:1699/1000)" fetchPriority="high"/>
  <link rel="preload" as="image" href="/cinematic/environment/opening-laptop-v3.webp" media="(min-width:1001px) and (min-aspect-ratio:17/10)" fetchPriority="high"/>
  <link rel="preload" as="image" href="/cinematic/environment/opening-tablet-v3.webp" media="(min-width:701px) and (max-width:1000px)" fetchPriority="high"/>
  <link rel="preload" as="image" href="/cinematic/environment/opening-mobile-v3.webp" media="(max-width:700px)" fetchPriority="high"/>
  <InitialFrame/><CinematicLanding/>
</>; }
