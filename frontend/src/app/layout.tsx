import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "CABO — Keep your cards close",
  description:
    "CABO is a multiplayer memory and strategy card game in development, designed for confidential gameplay with Zama FHE. Follow the frontend preview.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
