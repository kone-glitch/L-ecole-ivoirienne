import type { Metadata } from "next";
import Link from "next/link";
import { listerConcours } from "@/lib/concours";
import { NIVEAUX, STATUTS, statutConcours } from "@/lib/concours/regles";
import Cadre from "./Cadre";

export const dynamic = "force-dynamic";
const description =
  "CAFOP, INFAS, ENA, ENS, police, gendarmerie, fonction publique : consulte les informations avec leur source officielle et prépare ton concours en Côte d’Ivoire.";
export const metadata: Metadata = {
  title: "Concours en Côte d’Ivoire | L’École Ivoirienne",
  description,
  alternates: { canonical: "/concours" },
  openGraph: { title: "Concours en Côte d’Ivoire", description, url: "/concours", siteName: "L’École Ivoirienne", locale: "fr_CI", type: "website", images: ["/logo-ecole.png"] },
};

const simplifier = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; statut?: string; niveau?: string }> }) {
  const { q, statut, niveau } = await searchParams;
  const recherche = simplifier(String(q ?? "").slice(0, 80).trim());
  const tous = await listerConcours();
  const liste = (tous ?? [])
    .map((c) => ({ ...c, statut: statutConcours(c.sessions) }))
    .filter((c) => !recherche || simplifier(`${c.nom} ${c.organisme ?? ""}`).includes(recherche))
    .filter((c) => !statut || c.statut === statut)
    .filter((c) => !niveau || c.niveau === niveau);

  return (
    <Cadre>
      <div>
        <h1>Prépare ton concours en Côte d’Ivoire</h1>
        <p className="concours-aide">Choisis ton concours : ton tuteur et ton espace de préparation sont ouverts automatiquement.</p>
      </div>
      <form className="concours-filtres">
        <label className="text-sm font-bold">Rechercher<input name="q" defaultValue={q} maxLength={80} placeholder="Exemple : CAFOP" className="concours-champ" /></label>
        <label className="text-sm font-bold">Statut officiel
          <select name="statut" defaultValue={statut ?? ""} className="concours-champ">
            <option value="">Tous</option>
            {Object.entries(STATUTS).map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}
          </select>
        </label>
        <label className="text-sm font-bold">Niveau demandé
          <select name="niveau" defaultValue={niveau ?? ""} className="concours-champ">
            <option value="">Tous</option>
            {Object.entries(NIVEAUX).map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}
          </select>
        </label>
        <button className="btn btn-primaire">Filtrer</button>
      </form>
      {tous === null ? (
        <p role="alert" className="concours-avis">Le catalogue est momentanément indisponible. Réessaie dans un instant.</p>
      ) : liste.length === 0 ? (
        <p className="concours-aide">Aucun concours ne correspond à ta recherche. <Link href="/concours" className="underline">Tout afficher</Link></p>
      ) : (
        <div className="concours-grille">
          {liste.map((c) => (
            <article key={c.id} className="concours-carte">
              <h2>{c.nom}</h2>
              {c.organisme && <p className="concours-aide">{c.organisme}</p>}
              <span className={`concours-statut ${c.statut === "ouvert" ? "is-ouvert" : ""}`}>{STATUTS[c.statut]}</span>
              {c.niveau && <p className="concours-aide">Niveau demandé : {NIVEAUX[c.niveau]}</p>}
              <Link href={`/concours/${c.slug}`} className="btn btn-verre">Voir ce concours<span className="sr-only"> : {c.nom}</span></Link>
            </article>
          ))}
        </div>
      )}
    </Cadre>
  );
}
