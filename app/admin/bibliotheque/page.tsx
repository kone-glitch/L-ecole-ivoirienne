import { requireAdminPermission } from "@/lib/admin-access";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import Link from "next/link";
import ChoixClasseMatiere from "../ChoixClasseMatiere";
import { ajouterContenu, basculerPublication, supprimerContenu } from "../actions";
import { couvertureBibliotheque } from "@/lib/couverture-bibliotheque";
import { titreLecon } from "@/lib/lecons";

const mo = (octets: number) => (octets / 1048576).toFixed(1);

// La limite de réponse de l’API ne doit pas faire apparaître une matière comme vide.
async function toutesLesPages<T>(charger: (debut: number, fin: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const lignes: T[] = [];
  for (let debut = 0; ; debut += 1000) {
    const { data, error } = await charger(debut, debut + 999);
    if (error) return { data: null, error };
    lignes.push(...(data ?? []));
    if (!data || data.length < 1000) return { data: lignes, error: null };
  }
}

type Lien = { level_id: number; subject_id: number };
type Contenu = {
  id: string; level_id: number; subject_id: number | null; title: string; type: string; exam_year: number | null; access_tier: string;
  published: boolean; file_path: string | null; file_size: number | null; lecon_no: number | null; cle_lecon: string | null;
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; ok?: string; classe?: string; matiere?: string }>;
}) {
  const params = await searchParams;
  const { erreur, ok } = params;
  const numero = (v?: string) => (/^[1-9]\d{0,5}$/.test(v ?? "") ? Number(v) : null);
  const [classe, matiere] = [numero(params.classe), numero(params.matiere)];
  const acces = await requireAdminPermission("content:manage");
  const peutAlimenterTuteur = acces.isPrincipal || hasAdminPermission(acces.permissions, "knowledge:manage");
  const supabase = createAdminClient();

  const { data: niveaux } = await supabase
    .from("levels")
    .select("id, name, code")
    .order("position")
    .order("name");
  const { data: matieres } = await supabase.from("subjects").select("id, name, slug").order("name");
  const { data: liens, error: erreurLiens } = await toutesLesPages<Lien>((debut, fin) => supabase.from("level_subjects")
    .select("level_id, subject_id").order("level_id").order("subject_id").range(debut, fin));
  const { data: contenus, error: erreurContenus } = await toutesLesPages<Contenu>((debut, fin) => supabase
    .from("resources")
    .select("id, title, type, exam_year, access_tier, published, level_id, subject_id, file_path, file_size, lecon_no, cle_lecon")
    .order("created_at", { ascending: false }).order("id", { ascending: false }).range(debut, fin));

  // Les leçons numérotées se gèrent dans leur propre écran.
  const documents = (contenus ?? []).filter((c) => !c.cle_lecon);
  const affiches = documents.filter((c) => (!classe || c.level_id === classe) && (!matiere || c.subject_id === matiere));
  const totalFichiers = (contenus ?? []).reduce((somme, c) => somme + (c.file_size ?? 0), 0);
  const { data: tailleBase } = await supabase.rpc("admin_db_size");

  const nomNiveau = (id: number) => niveaux?.find((n) => n.id === id)?.name ?? "";
  const nomMatiere = (id: number | null) => matieres?.find((m) => m.id === id)?.name ?? "";

  // Carte de couverture : contenus publiés par niveau et par matière
  const couverture = couvertureBibliotheque(liens ?? [], contenus ?? []);
  const matieresCarte = matieres ?? [];
  const casesApplicables = (niveaux ?? []).flatMap((n) => matieresCarte.filter((m) => couverture.applicable(n.id, m.id)).map((m) => couverture.compter(n.id, m.id)));
  const casesTotal = casesApplicables.length;
  const casesCouvertes = casesApplicables.filter((nb) => nb > 0).length;

  return (
    <main className="dashboard-motion flex flex-col gap-6">
      <header className="flex flex-col gap-3 border-b border-reglure/70 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-vert-ci">
            Administration · bibliothèque
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold leading-tight">
            Contenus de la bibliothèque
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            Ajoute et organise les cours, exercices et annales de tes élèves.
          </p>
        </div>
        <span className="puce puce-gris shrink-0">{documents.length} contenus</span>
      </header>

      <div className="verre-orange grid gap-2 p-4 text-sm text-slate-700 sm:grid-cols-2">
        <p className="font-semibold sm:col-span-2">Espace utilisé (plan gratuit)</p>
        <p>
          Base de données : {mo(Number(tailleBase ?? 0))} Mo sur 500 Mo · Fichiers PDF :{" "}
          {mo(totalFichiers)} Mo sur 1024 Mo
        </p>
      </div>

      {erreur && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50/90 p-4 text-red-800">
          {erreur}
        </p>
      )}
      {ok && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50/90 p-4 text-emerald-800">
          {ok}
        </p>
      )}

      <section className="verre-fort p-5 sm:p-6" aria-labelledby="couverture-titre">
        <div className="couv-entete">
          <div>
            <h2 id="couverture-titre" className="font-display text-xl font-bold">Carte de couverture</h2>
            <p className="mt-1 text-sm text-slate-600">
              Contenus publiés par classe et par matière. Les cases rouges sont à produire en priorité.
            </p>
          </div>
          <span className="puce puce-gris">
            {erreurLiens || erreurContenus ? "Indisponible" : `${casesCouvertes} / ${casesTotal} cases couvertes`}
          </span>
        </div>
        {erreurLiens || erreurContenus ? <p role="alert">La couverture n’a pas pu être chargée. Rechargez la page.</p> : <div className="couv-wrap">
          <table className="couv-table">
            <thead>
              <tr>
                <th scope="col">Classe</th>
                {matieresCarte.map((m) => (
                  <th key={m.id} scope="col"><span>{m.name}</span></th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(niveaux ?? []).map((n) => (
                <tr key={n.id}>
                  <th scope="row">{n.name}</th>
                  {matieresCarte.map((m) => {
                    if (!couverture.applicable(n.id, m.id)) return <td key={m.id} title="Hors programme de la classe" aria-label="Hors programme de la classe">—</td>;
                    const nb = couverture.compter(n.id, m.id);
                    return (
                      <td key={m.id} className={nb === 0 ? "is-vide" : nb < 3 ? "is-peu" : "is-ok"} title={`${n.name} · ${m.name} : ${nb} contenu${nb > 1 ? "s" : ""}`}>
                        {nb}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>}
        <p className="couv-legende">
          — hors programme · <span className="is-vide">0</span> rien · <span className="is-peu">1–2</span> à compléter · <span className="is-ok">3+</span> correct
        </p>
      </section>

      <section className="verre-fort p-5 sm:p-6">
        <h2 className="font-display text-xl font-bold">Ajouter un contenu</h2>
        <p className="mt-1 text-sm text-slate-600">
          Renseigne les informations du cours ou du document.
        </p>

        <form action={ajouterContenu} className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="admin-field sm:col-span-2">
            <span>Titre du contenu <span className="admin-required">Obligatoire</span></span>
            <input
              name="title"
              placeholder="Exemple : Annale BEPC 2023 — Mathématiques"
              required
              className="w-full"
            />
          </label>

          <label className="admin-field">
            <span>Numéro de leçon <span className="admin-field-optional">Facultatif</span></span>
            <input name="lecon_no" type="number" min={1} max={200} step={1} placeholder="Exemple : 1" className="w-full" />
          </label>

          <label className="admin-field">
            <span>Type de contenu</span>
            <select name="type" defaultValue="cours" className="w-full">
              <option value="cours">Cours</option>
              <option value="exercice">Exercice</option>
              <option value="annale">Annale</option>
              <option value="corrige">Corrigé</option>
              <option value="examen_blanc">Examen blanc</option>
              <option value="fiche">Fiche</option>
              <option value="programme">Programme officiel</option>
            </select>
          </label>

          <ChoixClasseMatiere
            niveaux={niveaux ?? []}
            matieres={matieres ?? []}
            liens={liens ?? []}
            vides={["Choisir une classe", "Sans matière"]}
            etiquette="admin-field"
            select="w-full"
          />

          <label className="admin-field">
            <span>Année de l’examen</span>
            <input
              name="exam_year"
              type="number"
              placeholder="Exemple : 2023"
              className="w-full"
            />
          </label>

          <label className="admin-field">
            <span>Accès</span>
            <select name="access_tier" defaultValue="standard" className="w-full">
              <option value="gratuit">Gratuit</option>
              <option value="standard">Standard</option>
              <option value="premium">Premium</option>
            </select>
          </label>

          <label className="admin-field">
            <span>Auteur <span className="admin-field-optional">Facultatif</span></span>
            <input
              name="source"
              placeholder="L’École Ivoirienne"
              className="w-full"
            />
            <span className="admin-field-hint">Laissé vide : « L’École Ivoirienne ».</span>
          </label>

          <label className="admin-field sm:col-span-2">
            <span>Texte du cours <span className="admin-field-optional">Facultatif</span></span>
            <textarea
              name="body"
              rows={8}
              placeholder="Tu peux ajouter le texte ici. Les titres commencent par # ou ## et les paragraphes sont séparés par une ligne vide."
              className="w-full"
            />
          </label>

          <div className="admin-field sm:col-span-2">
            <label htmlFor="resource-file">
              Fichier PDF <span className="admin-field-optional">Facultatif · 4 Mo maximum</span>
            </label>
            <input
              id="resource-file"
              name="file"
              type="file"
              accept="application/pdf"
              className="w-full"
            />
            <span className="admin-field-hint">Seuls les fichiers PDF sont acceptés.</span>
          </div>

          {peutAlimenterTuteur && (
            <label className="couv-case sm:col-span-2">
              <input type="checkbox" name="pour_tuteur" />
              <span>
                <strong>Utiliser aussi pour le tuteur</strong>
                <small>Le texte du cours sert aussi au tuteur IA pour répondre aux élèves : une seule saisie. Il faut coller le texte ci-dessus.</small>
              </span>
            </label>
          )}

          <div className="admin-form-actions sm:col-span-2">
            <button type="reset" className="btn btn-verre">
              Effacer le formulaire
            </button>
            <button className="btn btn-primaire">
              Ajouter le contenu
            </button>
          </div>
        </form>
      </section>

      <section className="verre-fort p-5 sm:p-6">
        <header className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-vert-ci">
              Bibliothèque
            </p>
            <h2 className="mt-1 font-display text-xl font-bold">Contenus</h2>
          </div>
          <span className="puce puce-gris">{affiches.length}</span>
        </header>
        <form className="mb-4 grid items-end gap-3 sm:grid-cols-3">
          <ChoixClasseMatiere key={`${classe}-${matiere}`} niveaux={niveaux ?? []} matieres={matieres ?? []} liens={liens ?? []} champs={["classe", "matiere"]}
            vides={["Toutes les classes", "Toutes les matières"]} niveauRequis={false} niveauInitial={classe ?? undefined} matiereInitiale={matiere}
            etiquette="text-sm" select="mt-1 w-full rounded border p-2" />
          <button className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">Filtrer</button>
        </form>

        {erreurContenus ? <p role="alert">Les contenus n’ont pas pu être chargés. Rechargez la page.</p> : affiches.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {affiches.map((c) => (
              <li
                key={c.id}
                className="verre flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-display font-bold text-encre">{titreLecon(c.lecon_no, c.title)}</p>
                  <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
                    {c.type} · {nomNiveau(c.level_id)}
                    {c.subject_id ? ` · ${nomMatiere(c.subject_id)}` : ""}
                    {c.exam_year ? ` · ${c.exam_year}` : ""} · {c.access_tier}
                    {c.file_path ? ` · PDF ${mo(c.file_size ?? 0)} Mo` : " · sans fichier"}
                  </p>
                </div>

                <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                  <Link href={`/admin/document/${c.id}`} className="btn btn-verre flex-1 sm:flex-none">Lire</Link>
                  <Link href={`/admin/document/${c.id}#modifier`} className="btn btn-verre flex-1 sm:flex-none">Modifier</Link>
                  <form action={basculerPublication} className="flex-1 sm:flex-none">
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="publie" value={String(c.published)} />
                    <button className={`btn w-full sm:w-auto ${c.published ? "btn-primaire" : "btn-verre"}`}>
                      {c.published ? "Publié" : "Masqué"}
                    </button>
                  </form>

                  <form action={supprimerContenu} className="flex-1 sm:flex-none">
                    <input type="hidden" name="id" value={c.id} />
                    <button className="btn w-full border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 sm:w-auto">
                      Supprimer
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white/50 p-6 text-center text-slate-600">
            {classe || matiere ? "Aucun contenu pour ce choix." : "Aucun contenu pour l’instant."}
          </p>
        )}
      </section>
    </main>
  );
}
