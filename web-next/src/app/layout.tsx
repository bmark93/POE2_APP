import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Cinzel, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import "./components.css";

const cinzel = Cinzel({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Path of Exile 2 — Hybrid RAG, Build Planner & Price Checker",
  description:
    "PoE 2 Wiki + Cargo Hybrid RAG, Interactive Build Guides & Live Price Checker",
};

const themeInitScript = `(function(){try{var params=new URLSearchParams(window.location.search);var urlTheme=params.get("theme");var storedTheme=null;try{storedTheme=window.localStorage.getItem("poe2_theme");}catch(e){}var theme=(urlTheme==="dark"||urlTheme==="light")?urlTheme:(storedTheme==="dark"||storedTheme==="light")?storedTheme:"dark";document.documentElement.setAttribute("data-theme",theme);}catch(e){document.documentElement.setAttribute("data-theme","dark");}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${cinzel.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}