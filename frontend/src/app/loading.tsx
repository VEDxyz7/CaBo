import { BrandMark } from "@/components/ui/brand-mark";
export default function Loading() { return <main className="not-found" aria-busy="true"><span className="brand"><BrandMark/>CABO<span className="brand-period">.</span></span><span className="spinner" aria-hidden="true"/><p role="status">Loading…</p></main>; }
