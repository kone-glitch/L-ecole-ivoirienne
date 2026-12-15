import { quizPublies } from "@/lib/quiz-publies";
import CoqueApp from "../CoqueApp";
import "./eleve.css";
import "../parrainage/parrainage.css";

const LIENS = [
  { href: "/eleve/bibliotheque", nom: "Bibliothèque" },
  { href: "/eleve/historique", nom: "Historique" },
  { href: "/candidat", nom: "Préparer un concours" },
  { href: "/eleve/offres", nom: "Mon abonnement" },
  { href: "/eleve/parrainage", nom: "Inviter et gagner" },
  { href: "/eleve/parametres", nom: "Paramètres" },
];

export default async function EleveLayout({ children }: { children: React.ReactNode }) {
  // Le menu n'annonce les quiz que s'il y en a.
  const liens = (await quizPublies())
    ? [LIENS[0], { href: "/eleve/quiz", nom: "Quiz" }, ...LIENS.slice(1)]
    : LIENS;
  return (
    <CoqueApp liens={liens} accueil="/eleve" variant="eleve">
      {children}
    </CoqueApp>
  );
}
