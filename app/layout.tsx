import type { Metadata } from "next";
import { Noto_Sans, Bricolage_Grotesque, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
});

const notoSans = Noto_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-noto-sans",
});

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-bricolage",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-jetbrains",
});

export const metadata: Metadata = {
  title: "DocuMax",
  description: "Self-hosted document management with AI-assisted triage",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${notoSans.variable} ${bricolage.variable} ${jetbrains.variable} ${inter.variable}`}
    >
      <head>
        <script
          // restore persisted device preferences before first paint
          dangerouslySetInnerHTML={{
            __html:
              "try{var d=document.documentElement,t=localStorage.getItem('documax-theme');if(t)d.dataset.theme=t;var f=localStorage.getItem('documax-font');if(f)d.dataset.font=f;var s=localStorage.getItem('documax-font-size');if(s)d.style.setProperty('--font-size-base',s+'px')}catch(e){}",
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
