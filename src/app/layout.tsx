import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans-loaded", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono-loaded", display: "swap" });

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Free X Audit for Crypto Founders | EarlyEdge",
  description:
    "Get a blunt, evidence-backed audit of your X account versus a competitor, with a score, what's hurting you, and 14-day quick wins.",
  openGraph: {
    title: "Free X Audit for Crypto Founders | EarlyEdge",
    description: "Score your X account against a competitor in 60 seconds.",
    siteName: "EarlyEdge",
    type: "website",
  },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen bg-ink text-neutral-50">{children}</body>
    </html>
  );
}
