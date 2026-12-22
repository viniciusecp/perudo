import type { Metadata, Viewport } from "next";
import { DM_Serif_Display, Inter } from "next/font/google";
import { ServiceWorker } from "@/components/ServiceWorker";
import { RESUME_SCRIPT } from "@/lib/savedGame";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
const serif = DM_Serif_Display({ subsets: ["latin"], weight: "400", display: "swap", variable: "--font-serif" });

const TITLE = "Perudo";
const DESCRIPTION = "Seu copo de Perudo no celular: chacoalhe, espie seus dados e tampe.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, siteName: TITLE, locale: "pt_BR", type: "website" },
  twitter: { card: "summary_large_image" },
  appleWebApp: { capable: true, title: "Perudo", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#0F1714",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${inter.variable} ${serif.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: RESUME_SCRIPT }} />
      </head>
      <body>
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
