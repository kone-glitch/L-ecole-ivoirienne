import Link from "next/link";
import type { ReactNode } from "react";
import MarqueEcole from "../MarqueEcole";
import "../auth.css";
import "./concours.css";

export default function Cadre({ children }: { children: ReactNode }) {
  return (
    <div className="concours concours-public">
      <header className="concours-tete">
        <Link href="/" className="auth-brand" aria-label="Accueil, L’École Ivoirienne"><MarqueEcole /><span>L’École Ivoirienne</span></Link>
        <nav className="flex gap-4 text-sm font-bold" aria-label="Navigation">
          <Link href="/concours">Concours</Link>
          <Link href="/connexion?retour=/candidat">Connexion</Link>
        </nav>
      </header>
      <main className="grid gap-5">{children}</main>
      <p className="concours-avis">
        S’inscrire sur L’École Ivoirienne n’est pas une inscription officielle au concours. L’inscription officielle se fait
        uniquement auprès de l’organisme qui l’organise.
      </p>
    </div>
  );
}
