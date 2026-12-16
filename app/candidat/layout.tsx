import CoqueApp from "../CoqueApp";
import "../parent/parent.css";
import "../concours/concours.css";
import "../parrainage/parrainage.css";

const LIENS = [
  { href: "/candidat", nom: "Ma préparation" },
  { href: "/candidat/messages", nom: "Messages" },
  { href: "/candidat/abonnements", nom: "Mes abonnements" },
  { href: "/candidat/parrainage", nom: "Inviter et gagner" },
  { href: "/concours", nom: "Toutes les préparations" },
];

export default function CandidatLayout({ children }: { children: React.ReactNode }) {
  return <CoqueApp liens={LIENS} accueil="/candidat">{children}</CoqueApp>;
}
