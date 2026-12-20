import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil } from "lucide-react";
import { requireAdminPermission } from "@/lib/admin-access";
import { nomLeconClassee } from "@/lib/lecons";
import { blocLeconPC, nomMatierePC, positionsAfficheesPC } from "@/lib/blocs-physique-chimie";
import { lireOrdreLecons } from "@/lib/lire-ordre-lecons";
import { CONTENU_LECON_MAX } from "@/lib/ia/cours-clair";
import { createAdminClient } from "@/lib/supabase/admin";
import { modifierDocument } from "./actions";
import Contenu from "@/app/eleve/tuteur/Contenu";
import "../../lecons/lecons.css";

export const dynamic = "force-dynamic";

const OFFRES = { gratuit: "Gratuit", standard: "Standard", premium: "Premium" };
const nom = (lien: unknown) => ([lien].flat()[0] as { name?: string } | undefined)?.name;

/** Lire un cours, un exercice ou un document comme l'élève, puis le corriger. */
export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erreur?: string; ok?: string }>;
}) {
  await requireAdminPermission("content:manage");
  const [{ id }, { erreur, ok }] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const admin = createAdminClient();
  const { data: d, error } = await admin.from("resources")
    .select("id, title, type, access_tier, published, body, file_path, lecon_no, cle_lecon, level_id, subject_id, levels(name), subjects(name)")
    .eq("id", id).maybeSingle();
  if (error) throw new Error("Lecture du document impossible.");
  if (!d) notFound();
  const { data: parcours, error: erreurParcours } = d.type === "cours"
    ? await admin.from("parcours_lecons").select("seance_1,seance_2,seance_3,quiz_id").eq("ressource_id", d.id).maybeSingle()
    : { data: null, error: null };
  if (erreurParcours) throw new Error("Lecture des séances impossible.");
  const lecon = d.lecon_no && d.subject_id;
  const positions = d.lecon_no && d.level_id && d.subject_id
    ? (await lireOrdreLecons(d.level_id, d.subject_id)).positions[d.subject_id] ?? {} : {};

  const bloc = blocLeconPC(d.level_id, d.subject_id, positions, d.lecon_no);
  const affichage = positionsAfficheesPC(d.level_id, d.subject_id, positions, d.lecon_no);
  const matiereVisible = nomMatierePC(nom(d.subjects) ?? "", d.level_id, d.subject_id, positions, d.lecon_no);

  return (
    <main className="tdb">
      <Link href={lecon ? `/admin/lecons?classe=${d.level_id}&matiere=${d.subject_id}${bloc ? "&bloc=" + bloc : ""}#lecon-${d.lecon_no}` : "/admin/bibliotheque"} className="lecons-retour">
        <ArrowLeft size={16} aria-hidden="true" /> {lecon ? "Toutes les leçons de cette matière" : "Bibliothèque"}
      </Link>
      <header className="tdb-entete">
        <div>
          <h2>{nomLeconClassee(affichage, d.lecon_no, d.title)}</h2>
          <p>
            {[nom(d.levels), matiereVisible, d.type === "exercice" ? "Exercices" : null, `Offre ${OFFRES[d.access_tier as keyof typeof OFFRES] ?? d.access_tier}`, d.published ? "Publié" : "Verrouillé"].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {parcours?.quiz_id ? <Link href={"/admin/quiz/"+parcours.quiz_id+"/lire"} className="lecons-bouton is-discret">Lire le quiz final</Link> : null}
          <a href="#modifier" className="lecons-bouton"><Pencil size={16} aria-hidden="true" /> Modifier</a>
        </div>
      </header>
      {erreur && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {ok && <p role="status" className="rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}

      <article className="tdb-panneau">
        {parcours ? [parcours.seance_1, parcours.seance_2, parcours.seance_3].map((texte, i) => (
          <section key={i} className="min-w-0 overflow-x-auto py-4" aria-label={`Séance ${i + 1}`}>
            <h3>Séance {i + 1}</h3>
            <Contenu texte={texte} />
          </section>
        )) : d.body ? <Contenu texte={d.body} /> : null}
        {d.file_path ? <a href={`/telecharger?id=${d.id}&format=pdf`} className="lecons-bouton is-discret">Ouvrir le fichier PDF</a> : null}
        {!parcours && !d.body && !d.file_path ? <p>Ce document est vide.</p> : null}
      </article>

      <section id="modifier" className="tdb-panneau lecon">
        <h3>Modifier</h3>
        <p className="lecons-compte">
          {parcours ? "Ce formulaire modifie les informations de la fiche, pas le texte des trois séances." : d.published ? "Ce contenu est publié : les élèves voient la correction tout de suite." : "Ce contenu est verrouillé : il le reste après la correction."}
        </p>
        <form action={modifierDocument} className="document-formulaire">
          <input type="hidden" name="id" value={d.id} />
          <label>Titre<input name="title" defaultValue={d.title} required minLength={3} maxLength={200} /></label>
          <label>
            Offre
            <select name="access_tier" defaultValue={d.access_tier}>
              {Object.entries(OFFRES).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
            </select>
          </label>
          <label>
            {parcours ? "Résumé de la fiche (les séances sont séparées)" : "Texte"}
            <textarea name="body" rows={22} defaultValue={d.body ?? ""} required={!d.file_path} maxLength={d.cle_lecon ? CONTENU_LECON_MAX : 100000} />
          </label>
          <button className="lecons-bouton">Enregistrer</button>
        </form>
      </section>
    </main>
  );
}
