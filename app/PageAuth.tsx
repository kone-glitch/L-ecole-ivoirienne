import Link from "next/link";
import type { ReactNode } from "react";
import { BookOpen, LineChart, MessageCircleQuestion } from "lucide-react";
import { bibliothequeOuverte } from "@/lib/bibliotheque-publique";
import MarqueEcole from "./MarqueEcole";
import LiensLegaux from "./LiensLegaux";
import "./auth.css";
import "./legal.css";

const ATOUTS = [
  { icone: MessageCircleQuestion, texte: "Un tuteur pour travailler les questions de cours" },
  { icone: BookOpen, texte: "Des explications adaptées à ta classe" },
  { icone: LineChart, texte: "Un espace de suivi pour les parents" },
];

const ATOUTS_BIBLIOTHEQUE = ATOUTS.map((a) =>
  a.icone === BookOpen ? { ...a, texte: "Cours et annales classés par niveau" } : a,
);

export default async function PageAuth({
  titre,
  intro,
  pied,
  surtitre = "BEPC · BAC · Programmes ivoiriens",
  atouts,
  children,
}: {
  titre: string;
  intro: string;
  pied?: ReactNode;
  surtitre?: string;
  atouts?: typeof ATOUTS;
  children: ReactNode;
}) {
  const points = atouts ?? ((await bibliothequeOuverte()) ? ATOUTS_BIBLIOTHEQUE : ATOUTS);
  return (
    <div className="auth-page">
      <header className="auth-header">
        <Link href="/" className="auth-brand" aria-label="Accueil — L’École Ivoirienne">
          <MarqueEcole />
          <span>L’École Ivoirienne</span>
        </Link>
        <Link href="/" className="auth-back">Retour à l’accueil</Link>
      </header>

      <main className="auth-main">
        <section className="auth-intro">
          <p className="auth-eyebrow">{surtitre}</p>
          <h1>{titre}</h1>
          <p className="auth-lead">{intro}</p>
          <ul className="auth-points">
            {points.map(({ icone: Icone, texte }) => (
              <li key={texte}>
                <span aria-hidden="true"><Icone size={18} strokeWidth={2.2} /></span>
                {texte}
              </li>
            ))}
          </ul>
        </section>

        <div className="auth-card">
          {children}
          {pied ? <div className="auth-foot">{pied}</div> : null}
        </div>
      </main>
      <nav className="legal-liens" aria-label="Pages légales"><LiensLegaux /></nav>
    </div>
  );
}
