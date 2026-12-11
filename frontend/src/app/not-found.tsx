import { BrandMark } from "@/components/ui/brand-mark";
import Link from "next/link";
export default function NotFound() { return <main className="not-found"><span className="brand"><BrandMark/>CABO<span className="brand-period">.</span></span><h1>Page not found</h1><p>Check the address or return to CABO.</p><Link className="button primary" href="/">Back to CABO</Link></main>; }
