import "./globals.css";
import type { ReactNode } from "react";
import type { Metadata } from "next";
import { SITE_DESCRIPTION, SITE_TITLE, SITE_URL } from "@/lib/site";
import { DM_Sans } from "next/font/google";
import { nunito } from "./components/nunito";

// DM Sans is the type of the recap's night pages and of what has no type of its own (`font-sans` on <body>). A page of the timeline sets
// <html> and <body> in the fonts of the system instead (globals.css, the rule for `html:has(.tl-type), body:has(.tl-type)`), so Safari
// fetches no DM Sans there. The timeline sets its own (`.tl-type`), so DM Sans is not preloaded for it: a page whose text needs DM Sans
// fetches it then, and shows its Latin letters in the fallback font until it has come. Nunito is the font of the numbers, of the timeline
// and of the recap alike; the variable on <html> is theirs.
const dmSans = DM_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700", "900"], variable: "--font-dm-sans", display: "swap", preload: false });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  alternates: { canonical: SITE_URL },
  openGraph: { type: "website", locale: "zh_TW", title: SITE_TITLE, description: SITE_DESCRIPTION, url: SITE_URL, images: ["/icon.png"] },
  twitter: { card: "summary", title: SITE_TITLE, description: SITE_DESCRIPTION, images: ["/icon.png"] },
};

const noFlashScript = `(function(){try{var t=localStorage.getItem('theme');var d=window.matchMedia('(prefers-color-scheme:dark)').matches;if(t==='dark'||(!t&&d))document.documentElement.classList.add('dark')}catch(e){}})()`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-Hant" className={`${dmSans.variable} ${nunito.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: noFlashScript }} />
      </head>
      <body className="font-sans">{children}</body>
    </html>
  );
}
