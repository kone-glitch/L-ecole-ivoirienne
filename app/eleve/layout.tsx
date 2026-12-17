import CoqueApp from "../CoqueApp";
import "./eleve.css";
import "../parrainage/parrainage.css";

const LIENS = [
  { href: "/eleve/bibliotheque", nom: "Bibliothèque" },
  { href: "/eleve/historique", nom: "Historique" },
  { href: "/candidat", nom: "Préparer un concours" },
  { href: "/eleve/offres", nom: "Mon abonnement" },
  { href: "/eleve/parrainage", nom: "Inviter et gagner" },
  { href: "/eleve?outil=code-famille", nom: "Code famille" },
  { href: "/eleve/parametres", nom: "Paramètres" },
];

export default function EleveLayout({ children }: { children: React.ReactNode }) {
  return (
    <CoqueApp liens={LIENS} accueil="/eleve" variant="eleve">
      {children}
    </CoqueApp>
  );
}

