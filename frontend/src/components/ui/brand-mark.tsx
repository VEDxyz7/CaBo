export function BrandMark({ className = "" }: { className?: string }) {
  return <svg className={`brand-emblem ${className}`} viewBox="0 0 44 44" fill="none" aria-hidden="true"><path d="M22 2 42 22 22 42 2 22 22 2Z" stroke="currentColor" strokeWidth="1"/><path d="M22 7 37 22 22 37 7 22 22 7Z" stroke="currentColor" strokeOpacity=".35" strokeWidth=".6"/><path d="M27 16a8 8 0 1 0 0 12" stroke="currentColor" strokeWidth="1.5"/><path d="M28 16v4m0 4v4" stroke="currentColor" strokeWidth=".6"/></svg>;
}
