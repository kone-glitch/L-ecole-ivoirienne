import "./globals.css";

import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
import { Bricolage_Grotesque, Atkinson_Hyperlegible } from "next/font/google";
import AvisWidget from "./AvisWidget";
import WhatsAppBouton from "./WhatsAppBouton";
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

export const metadata: Metadata = {
  title: "École Ivoirienne : réussis ton BEPC et ton BAC",
  description:
    "Cours, exercices, annales corrigées et tuteur IA alignés sur le programme ivoirien.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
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
    <html lang="fr" data-theme={config.activeTheme} className={`${titres.variable} ${corps.variable}`} style={style}>
      <body className="min-h-screen bg-papier text-encre antialiased">
        {children}
        <AvisWidget />
        <WhatsAppBouton />
      </body>
    </html>
  );
}



