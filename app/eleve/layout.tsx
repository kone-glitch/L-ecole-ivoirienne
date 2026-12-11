import CoqueApp from "../CoqueApp";

const LIENS = [
  { href: "/eleve", nom: "Accueil" },
  { href: "/eleve/tuteur", nom: "Tuteur" },
  { href: "/eleve/historique", nom: "Mes conversations" },
  { href: "/eleve/offres", nom: "Mon abonnement" },
];

export default function EleveLayout({ children }: { children: React.ReactNode }) {
  return (
    <CoqueApp liens={LIENS} accueil="/eleve">
      {children}
    </CoqueApp>
  );
}
