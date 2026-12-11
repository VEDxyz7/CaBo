import Link from 'next/link';
import {WalletControl} from './wallet-control';
import {BrandMark} from '../ui/brand-mark';
export function SiteHeader({compact=false,wallet=false}:{compact?:boolean;wallet?:boolean}){
 return <header className={`site-header ${compact?'compact-header':''}`}><Link className="brand" href="/" aria-label="CABO home"><BrandMark/><span className="brand-type">CABO</span></Link><nav aria-label="Main navigation"><Link href="/play">Play CABO</Link><Link href="/how-to-play">How to play</Link><Link href="/live">On-chain status</Link></nav>{wallet&&<WalletControl/>}</header>;
}
