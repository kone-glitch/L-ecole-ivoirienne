import CoqueApp from "../CoqueApp";
import "./parent.css";

const LIENS = [
  { href: "/parent", nom: "Mes enfants" },
  { href: "/parent/offres", nom: "Offres" },
  { href: "/parent/historique", nom: "Historique" },
  { href: "/parent/parametres", nom: "Paramètres" },
];

export default function ParentLayout({ children }: { children: React.ReactNode }) {
  return (
    <CoqueApp liens={LIENS} accueil="/parent">
      {children}
    </CoqueApp>
  );
}
