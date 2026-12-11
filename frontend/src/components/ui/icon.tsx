import type { CSSProperties } from "react";
export type IconName = "lock" | "eye" | "users" | "clock" | "check" | "close" | "shuffle" | "layers" | "spark" | "settings" | "wallet" | "refresh" | "info" | "sound" | "help" | "copy";
const paths: Record<IconName, React.ReactNode> = {
  lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4M12 14v3"/></>,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>,
  users: <><circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 5"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  check: <path d="m5 12 4 4L19 6"/>, close: <path d="m6 6 12 12M6 18 18 6"/>,
  shuffle: <><path d="M3 6h3c6 0 6 12 12 12h3M3 18h3c2 0 3-1 4-3m4-6c1-2 2-3 4-3h3M18 3l3 3-3 3m0 6 3 3-3 3"/></>,
  layers: <><rect x="7" y="3" width="13" height="17" rx="2"/><path d="M4 6v14a3 3 0 0 0 3 3"/></>,
  spark: <><path d="m12 3 2.6 6.4L21 12l-6.4 2.6L12 21l-2.6-6.4L3 12l6.4-2.6L12 3Z"/></>,
  settings: <><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/></>,
  wallet: <><path d="M20 8V5a2 2 0 0 0-2-2H5a3 3 0 0 0 0 6h15v12H5a3 3 0 0 1-3-3V6"/><path d="M20 12h-5v5h5"/></>,
  refresh: <><path d="M20 7v5h-5M4 17v-5h5M19 7a8 8 0 0 0-14-1m0 11a8 8 0 0 0 14 1"/></>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v1"/></>,
  help: <><circle cx="12" cy="12" r="9"/><path d="M9 8a3 3 0 0 1 6 1c0 2-3 2-3 5M12 17v1"/></>,
  sound: <><path d="M3 9h4l5-5v16l-5-5H3V9ZM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></>,
  copy: <><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/></>,
};
export function Icon({ name, size = 18, className, style }: { name: IconName; size?: number; className?: string; style?: CSSProperties }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className} style={style}>{paths[name]}</svg>;
}
