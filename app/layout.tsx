import type { Metadata, Viewport } from "next";
import { Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import "@/frontend/styles.css";

const sans = localFont({ src: "../frontend/fonts/satoshi.woff2", variable: "--font-satoshi", weight: "300 900" });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

/** Runs before first paint so the page never flashes the wrong theme. */
const themeScript = `(function(){var t;try{t=localStorage.getItem("cv.theme")}catch(e){}document.documentElement.dataset.theme=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light"})()`;

export const metadata: Metadata = {
  title: "ContraVault Estimate",
  description: "Ask anything about the 1527 Lincoln priced BOM and estimate, by chat or by call.",
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0e1013" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
