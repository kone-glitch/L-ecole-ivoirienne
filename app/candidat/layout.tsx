import CoqueApp from "../CoqueApp";
import "../parent/parent.css";
import "../concours/concours.css";

const LIENS = [
  { href: "/candidat", nom: "Mon concours" },
  { href: "/candidat/abonnements", nom: "Mes abonnements" },
  { href: "/candidat/parrainage", nom: "Inviter et gagner" },
  { href: "/concours", nom: "Tous les concours" },
];

export default function CandidatLayout({ children }: { children: React.ReactNode }) {
  return <CoqueApp liens={LIENS} accueil="/candidat">{children}</CoqueApp>;
}
