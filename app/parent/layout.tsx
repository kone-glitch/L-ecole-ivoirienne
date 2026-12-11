import CoqueApp from "../CoqueApp";

const LIENS = [
  { href: "/parent", nom: "Mes enfants" },
  { href: "/parent/offres", nom: "Offres" },
  { href: "/parent/historique", nom: "Historique" },
];

export default function ParentLayout({ children }: { children: React.ReactNode }) {
  return (
    <CoqueApp liens={LIENS} accueil="/parent">
      {children}
    </CoqueApp>
  );
}
