import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { ArrowRight, BellRing, Lock } from "lucide-react";
import { NOMS_OFFRES } from "@/lib/abonnements-affichage";
import { listerConcours, type Concours } from "@/lib/concours";
import { dateFr, NIVEAUX, nomPrepa, STATUTS, statutReel } from "@/lib/concours/regles";
import { createAdminClient } from "@/lib/supabase/admin";
import Cadre from "../Cadre";
import IconeDomaine from "../IconeDomaine";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ slug: string }> };

const trouver = async (slug: string) => {
  const liste = await listerConcours();
  if (!liste) throw new Error("Catalogue indisponible.");
  return liste.find((c) => c.slug === slug);
};

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const c = await trouver((await params).slug);
  if (!c) return { title: "Préparation introuvable | L’École Ivoirienne" };
  const title = `${nomPrepa(c)} en Côte d’Ivoire | L’École Ivoirienne`;
  const description = `${nomPrepa(c)} avec L’École Ivoirienne, plateforme indépendante de formation : préparation et informations affichées avec leur source officielle.`;
  const url = `/concours/${c.slug}`;
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url, siteName: "L’École Ivoirienne", locale: "fr_CI", type: "website", images: ["/logo-ecole.png"] } };
}

const fcfa = (n: number) => `${n.toLocaleString("fr-FR")} FCFA`;

// Contenu de la formation : lu seulement pour une préparation ouverte.
async function Formation({ c }: { c: Concours }) {
  const admin = createAdminClient();
  const [matieres, limites, config, tarifs] = await Promise.all([
    admin.from("concours_matieres").select("subject_id, subjects(name)").eq("concours_id", c.id),
    admin.from("tier_limits").select("tier, ai_questions_per_day"),
    admin.from("special_config").select("vente_ouverte").eq("singleton", true).maybeSingle(),
    admin.from("special_tarifs").select("concours_id, subject_id, prix_xof").eq("parcours", "concours"),
  ]);
  const noms = [...new Map((matieres.data ?? []).map((m) => [m.subject_id as number, (m.subjects as unknown as { name: string } | null)?.name ?? ""]))];
  const prix = (id: number) => {
    const p = (tarifs.data ?? []).filter((t) => (t.concours_id === null || t.concours_id === c.id) && (t.subject_id === null || t.subject_id === id)).map((t) => t.prix_xof as number);
    return p.length ? Math.min(...p) : null;
  };
  const enVente = Boolean(config.data?.vente_ouverte);
  return (
    <>
      {c.objectifs && <section className="concours-carte"><h2>Objectifs de la préparation</h2><p className="concours-texte">{c.objectifs}</p></section>}
      <div className="concours-grille">
        <section className="concours-carte"><h2>Matières enseignées</h2><ul className="concours-liste">{noms.map(([id, nom]) => <li key={id}>{nom}</li>)}</ul></section>
        {c.epreuves && <section className="concours-carte"><h2>Épreuves préparées</h2><p className="concours-texte">{c.epreuves}</p></section>}
        <section className="concours-carte"><h2>Ce que tu trouves ici</h2>
          <ul className="concours-liste"><li>Des cours validés pour chaque matière</li><li>Un tuteur spécialisé, attribué automatiquement</li><li>Un entretien de départ et ton planning</li></ul>
        </section>
      </div>
      <section className="concours-carte">
        <h2>Modules</h2>
        <div className="concours-grille">
          {Object.entries(NOMS_OFFRES).map(([id, nom]) => {
            const n = limites.data?.find((l) => l.tier === id)?.ai_questions_per_day;
            return (
              <div key={id} className="grid content-start gap-1"><strong>{nom}</strong>
                {id === "gratuit"
                  ? <p className="concours-aide">Compris avec ton compte{n ? ` : ${n} échanges par jour avec ton tuteur` : ""}.</p>
                  : <p className="concours-aide">Pas encore proposé pour les concours.</p>}
              </div>
            );
          })}
        </div>
      </section>
      <section className="concours-carte">
        <h2>Abonnements spéciaux par matière</h2>
        {!enVente ? <p className="concours-aide">Les abonnements par matière ne sont pas encore en vente.</p> : (
          <ul className="concours-liste">{noms.map(([id, nom]) => { const p = prix(id); return <li key={id}>{nom} : {p === null ? "tarif à venir" : `à partir de ${fcfa(p)}`}</li>; })}</ul>
        )}
      </section>
      <section className="concours-carte concours-tuteur" style={{ "--tuteur": c.agent.color } as CSSProperties}>
        <h2>Ton tuteur : {c.agent.name}</h2>
        <p>{c.agent.role_title}. Cette intelligence artificielle t’est attribuée automatiquement avec cette préparation.</p>
      </section>
    </>
  );
}

export default async function Page({ params }: Params) {
  const c = await trouver((await params).slug);
  if (!c) notFound();
  const nom = nomPrepa(c);
  const adresse = new URL(`/concours/${c.slug}`, process.env.SITE_URL || "https://l-ecole-ivoirienne.vercel.app").href;
  const details = ([["Diplômes requis", c.diplomes], ["Conditions d’admission", c.conditions], ["Épreuves", c.disponible ? null : c.epreuves], ["Documents nécessaires", c.documents]] as const).filter(([, t]) => t);

  return (
    <Cadre>
      <div className="prepa-entete">
        <p className="prepa-surtitre"><IconeDomaine nom={c.categorie?.icone ?? "general"} taille={16} /> {c.categorie?.nom ?? "Préparation"}</p>
        <h1>{nom}</h1>
        {c.disponible
          ? <p>Forme-toi avec L’École Ivoirienne pour te présenter au concours dans les meilleures conditions.</p>
          : <p>Cette préparation n’est pas encore ouverte. Elle le sera quand ses cours, son programme et son tuteur spécialisé seront vérifiés.</p>}
      </div>
      <div className="flex flex-wrap gap-3">
        {c.disponible ? (
          <Link href={`/inscription-candidat?concours=${c.slug}`} className="prepa-bouton is-ouvert">Commencer ma préparation <ArrowRight size={16} aria-hidden="true" /></Link>
        ) : (
          <>
            <button type="button" disabled className="prepa-bouton"><Lock size={15} aria-hidden="true" /> Non disponible</button>
            <Link href={`/inscription-candidat?concours=${c.slug}`} className="btn btn-verre"><BellRing size={16} aria-hidden="true" /> Être averti de l’ouverture</Link>
          </>
        )}
      </div>

      {c.disponible && <Formation c={c} />}

      <section className="concours-carte">
        <h2>Le concours officiel</h2>
        <p><strong>{c.nom}</strong>{c.organisme && <><br /><span className="concours-aide">{c.organisme}</span></>}</p>
        {c.niveau && <p>Niveau demandé : {NIVEAUX[c.niveau]}</p>}
        {c.sessions.length === 0 ? (
          <p className="concours-aide">{STATUTS.a_confirmer}. Une date ou des frais ne sont affichés qu’après vérification sur la source officielle.</p>
        ) : c.sessions.map((s) => {
          const statut = statutReel(s);
          return (
            <div key={s.id} className="grid gap-1">
              <strong>{s.libelle}</strong>
              <span className={`concours-statut ${statut === "ouvert" ? "is-ouvert" : ""}`}>{STATUTS[statut]}</span>
              {s.debut && <p>Début : {dateFr(s.debut)}</p>}
              {s.fin && <p>Date limite : {dateFr(s.fin)}</p>}
              {s.frais_xof !== null && <p>Droit d’inscription officiel : {fcfa(s.frais_xof)}</p>}
              {s.source_url && s.verifie_le && <p className="concours-aide"><a href={s.source_url} target="_blank" rel="noopener noreferrer" className="underline">Source officielle</a>, vérifiée le {dateFr(s.verifie_le)}</p>}
            </div>
          );
        })}
        {details.map(([titre, t]) => <div key={titre}><h3 className="font-bold">{titre}</h3><p className="concours-texte">{t}</p></div>)}
        {c.specialites.length > 0 && <div><h3 className="font-bold">Spécialités</h3><ul className="concours-liste">{c.specialites.map((s) => <li key={s.id}>{s.nom}</li>)}</ul></div>}
        {c.programme_url && <a href={c.programme_url} target="_blank" rel="noopener noreferrer" className="underline">Programme officiel</a>}
        {c.source_url && c.verifie_le
          ? <p className="concours-aide">Informations : <a href={c.source_url} target="_blank" rel="noopener noreferrer" className="underline">source officielle</a>, vérifiées le {dateFr(c.verifie_le)}.</p>
          : <p className="concours-aide">Nous n’avons pas encore vérifié de source officielle pour ce concours.</p>}
        <p className="concours-aide"><strong>Les inscriptions officielles aux concours s’effectuent auprès des organismes compétents.</strong></p>
      </section>

      <p className="flex flex-wrap gap-4 text-sm">
        <Link href="/concours" className="underline">Toutes les préparations</Link>
        <a className="underline" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${nom} ${adresse}`)}`}>Partager sur WhatsApp</a>
        <a className="underline" target="_blank" rel="noopener noreferrer" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(adresse)}`}>Partager sur Facebook</a>
      </p>
    </Cadre>
  );
}
