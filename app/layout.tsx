import "./globals.css";

import type { Metadata } from "next";
import { Bricolage_Grotesque, Atkinson_Hyperlegible } from "next/font/google";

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

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr" className={`${titres.variable} ${corps.variable}`}>
      <body className="min-h-screen bg-papier text-encre antialiased">{children}</body>
    </html>
  );
}


