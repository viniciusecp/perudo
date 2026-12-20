import type { Metadata, Viewport } from "next";
import { DM_Serif_Display, Inter } from "next/font/google";
import { ServiceWorker } from "@/components/ServiceWorker";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
const serif = DM_Serif_Display({ subsets: ["latin"], weight: "400", display: "swap", variable: "--font-serif" });

export const metadata: Metadata = {
  title: "Perudo",
  description: "Seu copo de Perudo no celular: chacoalhe, espie seus dados e tampe.",
  appleWebApp: { capable: true, title: "Perudo", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#88AAC3",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${inter.variable} ${serif.variable}`}>
      <body>
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
