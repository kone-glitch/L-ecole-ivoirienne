import CoqueApp from "../CoqueApp";
import "./parent.css";
import "../parrainage/parrainage.css";

const LIENS = [
  { href: "/parent", nom: "Mes enfants" },
  { href: "/parent/messages", nom: "Messages" },
  { href: "/parent/devoirs", nom: "Devoirs" },
  { href: "/parent/resultats", nom: "Carnet de notes" },
  { href: "/parent/offres", nom: "Offres" },
  { href: "/parent/examens", nom: "Grands examens" },
  { href: "/parent/historique", nom: "Historique" },
  { href: "/parent/parrainage", nom: "Inviter et gagner" },
  { href: "/parent/parametres", nom: "Paramètres" },
];

export default function ParentLayout({ children }: { children: React.ReactNode }) {
  return (
    <CoqueApp liens={LIENS} accueil="/parent">
      {children}
    </CoqueApp>
  );
}
