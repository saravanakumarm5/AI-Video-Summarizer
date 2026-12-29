import type { Metadata } from "next";
import {
  Inter,
  Noto_Sans_Devanagari,
  Noto_Sans_Tamil,
} from "next/font/google";
import type { ReactNode } from "react";

import { ThemeProvider } from "@/components/ThemeProvider";

import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const notoTamil = Noto_Sans_Tamil({
  subsets: ["tamil", "latin"],
  variable: "--font-noto-tamil",
  display: "swap",
});

const notoDevanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari", "latin"],
  variable: "--font-noto-devanagari",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "VidGist — Understand any video in minutes",
    template: "%s · VidGist",
  },
  description:
    "Turn a YouTube link or pasted transcript into a timestamped summary, a 10-question quiz and a transcript-grounded chat in English, Tamil or Hindi.",
  applicationName: "VidGist",
  keywords: [
    "YouTube summary",
    "video summarizer",
    "AI quiz generator",
    "transcript chat",
    "Tamil summary",
    "Hindi summary",
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${notoTamil.variable} ${notoDevanagari.variable} h-full`}
    >
      <body className="min-h-full antialiased">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
