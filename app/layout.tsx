import "./globals.css";
import "./mobile-system.css";

import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
import { Bricolage_Grotesque, Atkinson_Hyperlegible, Inter } from "next/font/google";
import AvisWidget from "./AvisWidget";
import BarreRetour from "./BarreRetour";
import WhatsAppBouton from "./WhatsAppBouton";
import ServiceWorkerRegistration from "./ServiceWorkerRegistration";
import { getSiteConfig } from "@/lib/site-config";
import "./avis.css";

const titres = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-titres",
  display: "swap",
});
const corps = Atkinson_Hyperlegible({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-corps",
  display: "swap",
});

const interLEI = Inter({ subsets: ["latin"], variable: "--font-lei-inter", display: "swap", preload: false });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || "https://ecoleivoirienne.online"),
  title: "L’École Ivoirienne : tuteur et préparation aux examens",
  description:
    "L’École Ivoirienne accompagne les élèves ivoiriens avec un tuteur par intelligence artificielle qui explique les leçons pas à pas et prépare au BEPC et au BAC.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0B4F3A",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const config = await getSiteConfig();
  const style = config.secondaryColorOverride
    ? ({ "--brand-secondary": config.secondaryColorOverride } as CSSProperties)
    : undefined;

  return (
    <html lang="fr" data-theme={config.activeTheme} className={`${titres.variable} ${corps.variable} ${interLEI.variable}`} style={style}>
      <body className="min-h-screen bg-papier text-encre antialiased">
        <BarreRetour />
        {children}
        <ServiceWorkerRegistration />
        <div className="aide-bas">
          <WhatsAppBouton />
          <AvisWidget />
        </div>
      </body>
    </html>
  );
}
