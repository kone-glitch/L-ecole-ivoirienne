import { Plus, School } from "lucide-react";
import BoutonConfirme from "@/app/BoutonConfirme";
import { requirePrincipalAdmin } from "@/lib/admin-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { ajouterMatiere, ajouterSerie, ouvrirClasse, reglerMatieres } from "./actions";
import "../intelligence/intelligence.css";

export const dynamic = "force-dynamic";

type Classe = {
  id: number;
  code: string;
  name: string;
  exam: string;
  is_open: boolean;
  matieres: number[];
  eleves: number;
  fiches: number;
  ressources: number;
};

const BOUTON = "self-start rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700";

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; ok?: string }> }) {
  await requirePrincipalAdmin();
  const { erreur, ok } = await searchParams;
  const admin = createAdminClient();
  const [vue, listeMatieres] = await Promise.all([
    admin.rpc("admin_levels_overview"),
    admin.from("subjects").select("id, slug, name").order("name"),
  ]);
  const classes = (vue.data ?? []) as Classe[];
  const matieres = listeMatieres.data ?? [];

  const carte = (c: Classe) => (
    <article key={c.id} className="tdb-carte">
      <h4 className="lei-nom">{c.name}</h4>
      <p className="lei-etats">
        <span className={`lei-etat ${c.is_open ? "is-actif" : ""}`}>{c.is_open ? "Ouverte" : "Fermée"}</span>
        {c.exam !== "AUCUN" && <span className="lei-etat">{c.exam}</span>}
      </p>
      <p className="tdb-carte-aide">
        {c.eleves} élève(s) · {c.matieres.length} matière(s) · {c.ressources} cours publié(s) · {c.fiches} fiche(s) du tuteur
      </p>
      <p className="tdb-carte-aide">Code pour Clair : {c.code}</p>
      <form action={ouvrirClasse} className="mt-3">
        <input type="hidden" name="id" value={c.id} />
        <input type="hidden" name="ouvrir" value={c.is_open ? "non" : "oui"} />
        <BoutonConfirme
          message={
            c.is_open
              ? `Fermer ${c.name} ? Plus aucune nouvelle inscription. Les élèves déjà inscrits gardent leur accès.`
              : `Ouvrir ${c.name} ? Elle apparaîtra à l’inscription, avec ${c.ressources} cours publié(s) et ${c.fiches} fiche(s) du tuteur.`
          }
          className={c.is_open ? "rounded-lg border border-red-700 px-4 py-2 text-sm font-semibold text-red-700" : BOUTON}
        >
          {c.is_open ? "Fermer" : "Ouvrir"}<span className="sr-only"> {c.name}</span>
        </BoutonConfirme>
      </form>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold">Matières de la classe</summary>
        <form action={reglerMatieres} className="mt-2 flex flex-col gap-2" key={c.matieres.join("-")}>
          <input type="hidden" name="id" value={c.id} />
          {matieres.map((m) => (
            <label key={m.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="matiere" value={m.id} defaultChecked={c.matieres.includes(m.id)} /> {m.name}
            </label>
          ))}
          <button className={BOUTON}>Enregistrer<span className="sr-only"> les matières de {c.name}</span></button>
        </form>
      </details>
    </article>
  );

  return (
    <div className="tdb">
      <div className="tdb-entete">
        <div>
          <p className="admin-eyebrow">CONTENUS</p>
          <h2>Classes et matières</h2>
          <p>Choisis les classes proposées à l’inscription et les matières de chaque série.</p>
        </div>
      </div>
      {erreur && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">{erreur}</p>}
      {ok && <p role="status" className="rounded bg-emerald-50 p-3 text-emerald-700">{ok}</p>}

      {vue.error || listeMatieres.error ? (
        <p className="tdb-vide">La gestion des classes n’est pas encore installée dans la base ou ne répond pas.</p>
      ) : (
        <>
          <div className="tdb-deux">
            <form action={ajouterSerie} className="tdb-panneau">
              <h3><School size={18} aria-hidden="true" /> Ajouter une série</h3>
              <label className="text-sm">
                Classe
                <select name="annee" required defaultValue="" className="mt-1 w-full rounded border p-2">
                  <option value="" disabled>Choisir</option>
                  <option value="4EME">Quatrième</option>
                  <option value="3EME">Troisième</option>
                  <option value="2NDE">Seconde</option>
                  <option value="1ERE">Première</option>
                  <option value="TLE">Terminale</option>
                </select>
              </label>
              <label className="text-sm">
                Série
                <input name="serie" required maxLength={6} placeholder="Exemple : D" className="mt-1 w-full rounded border p-2" />
              </label>
              <button className={BOUTON}>Ajouter la série</button>
            </form>
            <form action={ajouterMatiere} className="tdb-panneau">
              <h3><Plus size={18} aria-hidden="true" /> Ajouter une matière</h3>
              <label className="text-sm">
                Nom de la matière
                <input name="nom" required minLength={2} maxLength={60} placeholder="Exemple : Allemand" className="mt-1 w-full rounded border p-2" />
              </label>
              <p className="tdb-vide">Déjà présentes, avec leur code pour Clair : {matieres.map((m) => `${m.name} (${m.slug})`).join(", ")}.</p>
              <button className={BOUTON}>Ajouter la matière</button>
            </form>
          </div>

          <h3 className="tdb-section">Ouvertes aux inscriptions</h3>
          <div className="lei-agents">{classes.filter((c) => c.is_open).map(carte)}</div>
          <h3 className="tdb-section">Fermées</h3>
          <div className="lei-agents">{classes.filter((c) => !c.is_open).map(carte)}</div>
        </>
      )}
    </div>
  );
}
