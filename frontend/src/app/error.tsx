"use client";
import { BrandMark } from "@/components/ui/brand-mark";
import Link from "next/link";
export default function ErrorPage({ reset }: { reset: () => void }) { return <main className="not-found"><span className="brand"><BrandMark/>CABO<span className="brand-period">.</span></span><h1>Unable to load this page</h1><p>Please try again.</p><button className="button primary" onClick={reset}>Try loading again</button><Link className="text-link" href="/">Return home</Link></main>; }
