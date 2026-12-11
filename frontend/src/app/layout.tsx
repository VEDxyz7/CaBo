import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import "./globals.css";
import "./polish.css";
import "./tabletop.css";
import "./final-pass.css";
import { WalletSession } from "@/components/layout/wallet-control";

const montserrat = localFont({ src: "./fonts/montserrat-latin.woff2", variable: "--font-montserrat", weight: "300 600", style: "normal", display: "swap", preload: true, fallback: ["Arial"] });

export const metadata: Metadata = {
  title: "CABO — Keep your cards close",
  description:
    "Play complete free-to-play CABO matches against bots. A local game of memory, timing and a little mystery, with future confidential play designed for Zama FHE on Sepolia.",
  other: { "page-type": "software", "site-kind": "gaming" },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" data-type="software" data-scroll-behavior="smooth" className={montserrat.variable}>
      <body className={montserrat.className}><WalletSession>{children}</WalletSession></body>
    </html>
  );
}
