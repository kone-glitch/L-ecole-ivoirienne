import Link from "next/link";
import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import MarqueEcole from "../MarqueEcole";
import "../auth.css";

export default function PaiementLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth-page pay-shell">
      <header className="auth-header">
        <Link href="/" className="auth-brand" aria-label="Accueil — L’École Ivoirienne">
          <MarqueEcole />
          <span>L’École Ivoirienne</span>
        </Link>
        <span className="pay-secure">
          <Lock size={15} strokeWidth={2.4} aria-hidden="true" />
          Paiement sécurisé
        </span>
      </header>
      {children}
    </div>
  );
}
