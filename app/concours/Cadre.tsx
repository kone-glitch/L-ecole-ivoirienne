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
          <Link href="/concours">Préparations</Link>
          <Link href="/connexion?retour=/candidat">Connexion</Link>
        </nav>
      </header>
      <main className="grid gap-5">{children}</main>
      <p className="prepa-mention">L’École Ivoirienne est une plateforme indépendante de formation et de préparation aux concours.</p>
    </div>
  );
}
