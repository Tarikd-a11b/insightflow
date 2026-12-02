import type { Metadata } from "next";
import localFont from "next/font/local";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

// Fontlar repoda (src/app/fonts, OFL lisanslı): derleme Google Fonts'a erişemezse düşüyordu ve ziyaretçinin
// tarayıcısı üçüncü taraf bir sunucuya istek atmıyor. Değişken fontlar yalnız kullanılan ağırlık aralığına ve
// Türkçe dahil Latin karakterlere indirgendi.
const display = localFont({
  src: "./fonts/SpaceGrotesk-wght.woff2",
  variable: "--font-display",
  weight: "500 700",
  display: "swap",
});

const sans = localFont({
  src: "./fonts/PlusJakartaSans-wght.woff2",
  variable: "--font-body",
  weight: "400 700",
  display: "swap",
});

const mono = localFont({
  src: "./fonts/JetBrainsMono-wght.woff2",
  variable: "--font-data",
  weight: "400 600",
  display: "swap",
});

export const metadata: Metadata = {
  title: "InsightFlow — Ask your data, keep it on your device",
  description:
    "Drop your data into the browser and ask in plain language. Runs at local OLAP speed with DuckDB; your file never leaves your device.",
};

const themeScript = `(function(){try{var t=localStorage.getItem("theme");if(!t)t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";if(t==="dark")document.documentElement.classList.add("dark");if(localStorage.getItem("lang")==="tr")document.documentElement.lang="tr"}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${display.variable} ${sans.variable} ${mono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="h-full bg-background text-foreground font-sans">
        <TooltipProvider>{children}</TooltipProvider>
      </body>
    </html>
  );
}
