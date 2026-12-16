import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import MarqueEcole from "./MarqueEcole";
import LiensLegaux from "./LiensLegaux";
import { DATE_TEXTES, LEGAL_PUBLIE, LEGAL_VISIBLE } from "@/lib/legal";
import "./auth.css";
import "./legal.css";

export default function PageLegale({ titre, intro, children }: { titre: string; intro: string; children: ReactNode }) {
  if (!LEGAL_VISIBLE) notFound();
  return (
    <div className="auth-page">
      <header className="auth-header">
        <Link href="/" className="auth-brand" aria-label="Accueil — L’École Ivoirienne">
          <MarqueEcole />
          <span>L’École Ivoirienne</span>
        </Link>
      </header>
      <main className="legal">
        {LEGAL_PUBLIE ? null : (
          <p role="note" className="legal-brouillon">Brouillon à relire. Cette page n’est pas visible sur le site public.</p>
        )}
        <h1>{titre}</h1>
        <p className="legal-intro">{intro}</p>
        {children}
        <p className="legal-date">Texte en vigueur au {DATE_TEXTES}.</p>
      </main>
      <nav className="legal-liens" aria-label="Pages légales"><LiensLegaux /></nav>
    </div>
  );
}
