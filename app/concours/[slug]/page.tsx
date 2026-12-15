import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { listerConcours } from "@/lib/concours";
import { dateFr, NIVEAUX, STATUTS, statutReel } from "@/lib/concours/regles";
import Cadre from "../Cadre";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ slug: string }> };

const trouver = async (slug: string) => {
  const liste = await listerConcours();
  if (!liste) throw new Error("Catalogue indisponible.");
  return liste.find((c) => c.slug === slug);
};

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const c = await trouver((await params).slug);
  if (!c) return { title: "Concours introuvable | L’École Ivoirienne" };
  const title = `${c.nom} | Informations et préparation`;
  const description = `${c.nom} en Côte d’Ivoire : informations affichées avec leur source officielle, tuteur dédié et organisation de ta préparation avec L’École Ivoirienne.`;
  const url = `/concours/${c.slug}`;
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url, siteName: "L’École Ivoirienne", locale: "fr_CI", type: "website", images: ["/logo-ecole.png"] } };
}

export default async function Page({ params }: Params) {
  const c = await trouver((await params).slug);
  if (!c) notFound();
  const adresse = new URL(`/concours/${c.slug}`, process.env.SITE_URL || "https://l-ecole-ivoirienne.vercel.app").href;
  const details = [["Diplômes requis", c.diplomes], ["Conditions d’admission", c.conditions], ["Épreuves", c.epreuves], ["Documents nécessaires", c.documents]] as const;

  return (
    <Cadre>
      <div>
        <h1>{c.nom}</h1>
        {c.organisme && <p className="concours-aide">{c.organisme}</p>}
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href={`/inscription-candidat?concours=${c.slug}`} className="btn btn-primaire">Préparer ce concours</Link>
        <a className="btn btn-verre" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${c.nom} : informations et préparation ${adresse}`)}`}>Partager sur WhatsApp</a>
        <a className="btn btn-verre" target="_blank" rel="noopener noreferrer" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(adresse)}`}>Partager sur Facebook</a>
      </div>

      <section className="concours-carte">
        <h2>Sessions et dates officielles</h2>
        {c.sessions.length === 0 ? (
          <p className="concours-aide">{STATUTS.a_confirmer}. Nous n’affichons une date ou des frais qu’après vérification sur la source officielle.</p>
        ) : c.sessions.map((s) => {
          const statut = statutReel(s);
          return (
            <div key={s.id} className="grid gap-1">
              <strong>{s.libelle}</strong>
              <span className={`concours-statut ${statut === "ouvert" ? "is-ouvert" : ""}`}>{STATUTS[statut]}</span>
              {s.debut && <p>Début des inscriptions : {dateFr(s.debut)}</p>}
              {s.fin && <p>Date limite : {dateFr(s.fin)}</p>}
              {s.frais_xof !== null && <p>Frais officiels : {s.frais_xof.toLocaleString("fr-FR")} FCFA</p>}
              {s.source_url && s.verifie_le && <p className="concours-aide"><a href={s.source_url} target="_blank" rel="noopener noreferrer" className="underline">Source officielle</a>, vérifiée le {dateFr(s.verifie_le)}</p>}
            </div>
          );
        })}
      </section>

      <div className="concours-grille">
        {c.niveau && <section className="concours-carte"><h2>Niveau demandé</h2><p>{NIVEAUX[c.niveau]}</p></section>}
        {details.filter(([, t]) => t).map(([titre, t]) => <section key={titre} className="concours-carte"><h2>{titre}</h2><p className="concours-texte">{t}</p></section>)}
        {c.specialites.length > 0 && <section className="concours-carte"><h2>Spécialités</h2><ul className="concours-liste">{c.specialites.map((s) => <li key={s.id}>{s.nom}</li>)}</ul></section>}
        {c.programme_url && <section className="concours-carte"><h2>Programme officiel</h2><a href={c.programme_url} target="_blank" rel="noopener noreferrer" className="underline">Consulter le programme</a></section>}
      </div>
      {c.source_url && c.verifie_le && <p className="concours-aide">Informations : <a href={c.source_url} target="_blank" rel="noopener noreferrer" className="underline">source officielle</a>, vérifiées le {dateFr(c.verifie_le)}.</p>}

      <section className="concours-carte concours-tuteur" style={{ "--tuteur": c.agent.color } as CSSProperties}>
        <h2>Ton tuteur : {c.agent.name}</h2>
        <p>{c.agent.role_title}. Cette intelligence artificielle t’est attribuée automatiquement dès que tu choisis ce concours.</p>
        <p className="concours-aide">
          Disponible aujourd’hui : ton espace candidat, ton entretien de départ et ton planning. Les cours, exercices et
          conversations avec {c.agent.name} ne sont pas encore ouverts.
        </p>
      </section>
    </Cadre>
  );
}
