import CoqueApp from "../CoqueApp";
import "../parent/parent.css";
import "../concours/concours.css";

const LIENS = [
  { href: "/candidat", nom: "Mon concours" },
  { href: "/concours", nom: "Tous les concours" },
];

export default function CandidatLayout({ children }: { children: React.ReactNode }) {
  return <CoqueApp liens={LIENS} accueil="/candidat">{children}</CoqueApp>;
}
