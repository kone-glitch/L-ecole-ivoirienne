import Link from "next/link";

const ONGLETS = [
  { id: "cours", nom: "Cours", href: "/eleve/bibliotheque" },
  { id: "annales", nom: "Annales", href: "/eleve/bibliotheque?type=annale" },
  { id: "quiz", nom: "Quiz et sujets", href: "/eleve/bibliotheque?vue=quiz" },
  { id: "telechargements", nom: "Mes téléchargements", href: "/eleve/telechargements" },
] as const;

export default function OngletsBibliotheque({ actif }: { actif: (typeof ONGLETS)[number]["id"] }) {
  return (
    <nav className="student-library-tabs" aria-label="Bibliothèque">
      {ONGLETS.map((o) => (
        <Link key={o.id} href={o.href} aria-current={o.id === actif ? "page" : undefined}>{o.nom}</Link>
      ))}
    </nav>
  );
}
